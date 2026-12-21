import { Router } from "express";
import type { Request } from "express";
import { rateLimit } from "express-rate-limit";
import type { Logger } from "pino";
import { z } from "zod";
import { authenticate } from "../auth/authenticate.ts";
import type { AuthDependencies } from "../auth/authenticate.ts";
import { authenticatedContext, requireCitizenMutation, requireCitizenRead } from "../auth/policies.ts";
import { uuid } from "../auth/token.ts";
import type { Config } from "../config/env.ts";
import { ApiError, sendError } from "../middleware/errors.ts";

const point = z.strictObject({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) });
const distanceInput = z.strictObject({ origin: point, destination: point });
const decimal = z.string().max(32).regex(/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/).transform(Number);
const nearbyInput = z.strictObject({
  latitude: decimal.pipe(point.shape.latitude), longitude: decimal.pipe(point.shape.longitude),
  radiusMeters: decimal.pipe(z.number().gt(0).max(10000)).prefault("2000"),
  limit: z.string().regex(/^[1-9]\d{0,2}$/).transform(Number).pipe(z.number().max(100)).prefault("50"),
});
const noQuery = z.strictObject({});
const eligible = z.enum(["submitted","pending","in_progress","reopened"]);
const nearbyRow = z.object({
  complaint_id: uuid, category_id: uuid, status: eligible, summary: z.string().min(1),
  approximate_latitude: point.shape.latitude, approximate_longitude: point.shape.longitude,
});

function input<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new ApiError(400, "VALIDATION_ERROR", "Invalid geospatial request.");
  return parsed.data;
}

function unavailable() {
  return new ApiError(503, "GEOSPATIAL_UNAVAILABLE", "Geospatial service is temporarily unavailable.");
}

function result<T>(response: { data: T | null; error: { code: string } | null }, deadline: AbortSignal): T {
  if (deadline.aborted || response.error?.code === "57014") {
    throw new ApiError(503,"GEOSPATIAL_QUERY_TIMEOUT","The geospatial query timed out.");
  }
  switch (response.error?.code) {
    case "CG404": throw new ApiError(404,"COMPLAINT_NOT_FOUND","Complaint not found.");
    case "42501": throw new ApiError(403,"FORBIDDEN","Access is denied.");
    case "22023": throw new ApiError(400,"VALIDATION_ERROR","Invalid geospatial request.");
    case "PGRST301":
    case "PGRST303": throw new ApiError(401,"INVALID_ACCESS_TOKEN","The access token is invalid.");
  }
  if (response.error || response.data === null) throw unavailable();
  return response.data;
}

export function geospatialRoutes(config: Config, logger: Logger, auth?: AuthDependencies) {
  const router = Router();
  const verify = authenticate(config, logger, auth);
  const deadline = () => AbortSignal.timeout(config.REQUEST_TIMEOUT_MS);
  const limiter = rateLimit({
    windowMs: 60_000, limit: 30, standardHeaders: "draft-8", legacyHeaders: false, identifier: "geospatial",
    keyGenerator: (req: Request) => authenticatedContext(req).user.id,
    handler: (_req,res) => sendError(res,new ApiError(429,"RATE_LIMIT_EXCEEDED","Too many geospatial requests.")),
  });

  router.get("/geospatial/nearby", verify, requireCitizenRead, limiter, async (req,res) => {
    const q = input(nearbyInput,req.query);
    const timer = deadline();
    const { client } = authenticatedContext(req);
    const response = result(await client.rpc("civic_public_nearby_issues", {
      p_latitude: q.latitude, p_longitude: q.longitude, p_radius_metres: q.radiusMeters, p_limit: q.limit,
    }).abortSignal(timer).retry(false),timer);
    const parsed = z.array(nearbyRow).max(q.limit).safeParse(response);
    if (!parsed.success) throw unavailable();
    const items = parsed.data.map(row => ({
      id: row.complaint_id, categoryId: row.category_id, title: row.summary, status: row.status,
      location: { latitude: row.approximate_latitude, longitude: row.approximate_longitude, precision: "approximate" },
    }));
    res.json({ success: true, data: { radiusMeters: q.radiusMeters, count: items.length, items }, requestId: res.locals.requestId });
  });

  router.post("/geospatial/distance", verify, requireCitizenRead, limiter, async (req,res) => {
    input(noQuery,req.query);
    const { origin,destination } = input(distanceInput,req.body);
    const timer = deadline();
    const { client } = authenticatedContext(req);
    const distanceMeters = result(await client.rpc("civic_geo_distance", {
      origin_lat: origin.latitude, origin_lng: origin.longitude,
      destination_lat: destination.latitude, destination_lng: destination.longitude,
    }).abortSignal(timer).retry(false),timer);
    if (!Number.isFinite(distanceMeters) || distanceMeters < 0) throw unavailable();
    res.json({ success: true, data: { distanceMeters, distanceType: "geographic", coordinateSystem: "WGS84" },
      requestId: res.locals.requestId });
  });

  router.get("/complaints/:id/duplicate-candidates", verify, requireCitizenMutation, limiter, async (req,res) => {
    input(noQuery,req.query);
    const complaintId = input(uuid,req.params.id);
    const timer = deadline();
    const { client } = authenticatedContext(req);
    const rows = result(await client.rpc("civic_geo_public_candidates", { case_id: complaintId })
      .abortSignal(timer).retry(false),timer);
    const assessment = rows[0]?.assessment;
    if (!assessment || rows.length>20) throw unavailable();
    let candidates: { publicComplaintId: string; categoryId: string; proximityBand: string }[] = [];
    if (assessment === "POTENTIAL_MATCHES") {
      const parsed = z.array(z.object({ assessment: z.literal("POTENTIAL_MATCHES"), public_id: uuid, category_id: uuid })).safeParse(rows);
      if (!parsed.success) throw unavailable();
      candidates = parsed.data.map(row => ({ publicComplaintId: row.public_id, categoryId: row.category_id, proximityBand: "nearby" }));
    } else if ((assessment !== "UNAVAILABLE" && assessment !== "NO_PUBLIC_MATCHES_FOUND") ||
        rows.length !== 1 || rows[0].public_id !== null || rows[0].category_id !== null) throw unavailable();
    res.json({ success: true, data: { complaintId, assessment, candidates, automaticDecision: false },
      requestId: res.locals.requestId });
  });

  router.get("/complaints/:id/jurisdiction", verify, requireCitizenRead, limiter, async (req,res) => {
    input(noQuery,req.query);
    const complaintId = input(uuid,req.params.id);
    const timer = deadline();
    const { client } = authenticatedContext(req);
    const rows = result(await client.rpc("civic_geo_complaint_jurisdiction", { case_id: complaintId })
      .abortSignal(timer).retry(false),timer);
    const parsed = z.tuple([z.discriminatedUnion("result",[
      z.object({ result: z.literal("MATCHED"), jurisdiction_id: uuid, jurisdiction_name: z.string().min(1) }),
      z.object({ result: z.enum(["AMBIGUOUS","NOT_FOUND","UNAVAILABLE"]), jurisdiction_id: z.null(), jurisdiction_name: z.null() }),
    ])]).safeParse(rows);
    if (!parsed.success) throw unavailable();
    const [match] = parsed.data;
    const jurisdiction = match.result === "MATCHED" ? { id: match.jurisdiction_id, name: match.jurisdiction_name } : null;
    res.json({ success: true, data: { complaintId, result: match.result, jurisdiction, departmentAssigned: false },
      requestId: res.locals.requestId });
  });
  return router;
}
