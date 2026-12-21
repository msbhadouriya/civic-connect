import { Router } from "express";
import type { Request, RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import type { Logger } from "pino";
import { z } from "zod";
import { authenticate } from "../auth/authenticate.ts";
import type { AuthDependencies } from "../auth/authenticate.ts";
import { authenticatedContext, requireCitizenMutation, requireCitizenRead } from "../auth/policies.ts";
import { uuid } from "../auth/token.ts";
import type { Config } from "../config/env.ts";
import { ApiError, sendError } from "../middleware/errors.ts";

const empty = z.strictObject({});
const paging = {
  limit: z.string().regex(/^[1-9]\d{0,2}$/).transform(Number).pipe(z.number().max(100)).prefault("20"),
  offset: z.string().regex(/^(0|[1-9]\d{0,3})$/).transform(Number).pipe(z.number().max(5000)).prefault("0"),
};
const page = z.strictObject(paging);
const notificationPage = z.strictObject({ ...paging, unreadOnly: z.enum(["true", "false"]).optional() });
const feedback = z.strictObject({
  rating: z.number().int().min(1).max(5),
  comments: z.string().trim().max(2000).optional(),
  resolutionConfirmed: z.boolean().default(false),
});
const reopen = z.strictObject({ reason: z.string().trim().min(5).max(1000) });

function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new ApiError(400, "VALIDATION_ERROR", "Invalid request.");
  return parsed.data;
}

function result<T>(response: { data: T; error: { code: string } | null }, signal: AbortSignal): T {
  const code = response.error?.code;
  if (signal.aborted || code === "57014") throw new ApiError(503, "QUERY_TIMEOUT", "The request timed out.");
  switch (code) {
    case "CG404": throw new ApiError(404, "NOT_FOUND", "Resource not found.");
    case "CF409":
    case "23505": throw new ApiError(409, "CONFLICT", "The request conflicts with the current state.");
    case "42501": throw new ApiError(403, "FORBIDDEN", "Access is denied.");
    case "22023": throw new ApiError(400, "VALIDATION_ERROR", "Invalid request.");
    case "PGRST301":
    case "PGRST303": throw new ApiError(401, "INVALID_ACCESS_TOKEN", "The access token is invalid.");
  }
  if (response.error) throw new ApiError(503, "DATA_UNAVAILABLE", "The service is temporarily unavailable.");
  return response.data;
}

function found<T>(value: T): NonNullable<T> {
  if (value === null || value === undefined) throw new ApiError(404, "NOT_FOUND", "Resource not found.");
  return value;
}

export function citizenServiceRoutes(config: Config, logger: Logger, auth?: AuthDependencies) {
  const router = Router();
  const verify = authenticate(config, logger, auth);
  const noStore: RequestHandler = (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  };
  const limit = rateLimit({
    windowMs: 60_000, limit: 60, standardHeaders: "draft-8", legacyHeaders: false, identifier: "citizen-services",
    keyGenerator: (req: Request) => authenticatedContext(req).user.id,
    handler: (_req, res) => sendError(res, new ApiError(429, "RATE_LIMIT_EXCEEDED", "Too many requests.")),
  });
  const reads = [noStore, verify, requireCitizenRead, limit];
  const writes = [noStore, verify, requireCitizenMutation, limit];
  const emptyBody = (req: Request) => parse(empty, req.body ?? {});
  const context = (req: Request) => ({
    client: authenticatedContext(req).client,
    signal: AbortSignal.timeout(config.REQUEST_TIMEOUT_MS),
  });
  const owner = async (req: Request, id: string, signal: AbortSignal) => {
    const { client } = authenticatedContext(req);
    return found(result(await client.from("complaints").select("id,complaint_number,status,submitted_at,resolved_at,updated_at")
      .eq("id", id).abortSignal(signal).retry(false).maybeSingle(), signal));
  };
  const history = async (req: Request, id: string, signal: AbortSignal, offset: number, size: number, ascending = true) => {
    const { client } = authenticatedContext(req);
    const rows = result(await client.from("complaint_status_history").select("id,previous_status,new_status,created_at")
      .eq("complaint_id", id).order("created_at", { ascending }).order("id", { ascending }).range(offset, offset + size - 1)
      .abortSignal(signal).retry(false), signal) ?? [];
    return rows.map(row => ({
      id: row.id, previousStatus: row.previous_status, status: row.new_status, createdAt: row.created_at,
    }));
  };

  router.get("/complaints/:id/tracking", ...reads, async (req, res) => {
    parse(empty, req.query);
    const id = parse(uuid, req.params.id);
    const { client, signal } = context(req);
    const complaint = await owner(req, id, signal);
    const [routingResponse, timeline] = await Promise.all([
      client.rpc("civic_complaint_routing", { case_id: id }).abortSignal(signal).retry(false),
      history(req, id, signal, 0, 5, false),
    ]);
    const routing = result(routingResponse, signal)?.[0];
    if (!routing) throw new ApiError(503, "DATA_UNAVAILABLE", "Tracking is temporarily unavailable.");
    res.json({ success: true, data: {
      complaintId: id, complaintNumber: complaint.complaint_number, status: complaint.status,
      submittedAt: complaint.submitted_at, resolvedAt: complaint.resolved_at, updatedAt: complaint.updated_at,
      routingState: routing.state,
      routingReason: routing.reason,
      department: routing.department_id ? { id: routing.department_id, name: routing.department_name } : null,
      recentStatusChanges: timeline.reverse(),
      externalSubmission: false,
    }, requestId: res.locals.requestId });
  });

  router.get("/complaints/:id/status-history", ...reads, async (req, res) => {
    const id = parse(uuid, req.params.id);
    const { limit: size, offset } = parse(page, req.query);
    const { signal } = context(req);
    await owner(req, id, signal);
    const items = await history(req, id, signal, offset, size);
    res.json({ success: true, data: { complaintId: id, items, count: items.length, limit: size, offset }, requestId: res.locals.requestId });
  });

  router.get("/notifications", ...reads, async (req, res) => {
    const { limit: size, offset, unreadOnly } = parse(notificationPage, req.query);
    const { client, signal } = context(req);
    let query = client.from("notifications").select("id,complaint_id,notification_type,title,message,is_read,read_at,created_at");
    if (unreadOnly === "true") query = query.eq("is_read", false);
    const rows = result(await query.order("created_at", { ascending: false }).order("id", { ascending: false })
      .range(offset, offset + size - 1).abortSignal(signal).retry(false), signal) ?? [];
    const items = rows.map(row => ({
      id: row.id, complaintId: row.complaint_id, type: row.notification_type, title: row.title,
      message: row.message, isRead: row.is_read, readAt: row.read_at, createdAt: row.created_at,
    }));
    res.json({ success: true, data: { items, count: items.length, limit: size, offset }, requestId: res.locals.requestId });
  });

  router.get("/notifications/unread-count", ...reads, async (req, res) => {
    parse(empty, req.query);
    const { client, signal } = context(req);
    const response = await client.from("notifications").select("id", { count: "exact", head: true })
      .eq("is_read", false).abortSignal(signal).retry(false);
    result(response, signal);
    if (response.count === null) throw new ApiError(503, "DATA_UNAVAILABLE", "Unread count is unavailable.");
    res.json({ success: true, data: { unreadCount: response.count }, requestId: res.locals.requestId });
  });

  const markRead = (single: boolean): RequestHandler => async (req, res) => {
    parse(empty, req.query);
    emptyBody(req);
    const { client, signal } = context(req);
    const id = single ? parse(uuid, req.params.id) : undefined;
    if (id) found(result(await client.from("notifications").select("id").eq("id", id)
      .abortSignal(signal).retry(false).maybeSingle(), signal));
    const affectedCount = result(await client.rpc("civic_mark_notifications_read", id ? { p_notification_id: id } : {})
      .abortSignal(signal).retry(false), signal);
    res.json({ success: true, data: { affectedCount }, requestId: res.locals.requestId });
  };
  router.patch("/notifications/read-all", ...writes, markRead(false));
  router.patch("/notifications/:id/read", ...writes, markRead(true));

  router.get("/complaints/:id/feedback", ...reads, async (req, res) => {
    const id = parse(uuid, req.params.id);
    const { limit: size, offset } = parse(page, req.query);
    const { client, signal } = context(req);
    await owner(req, id, signal);
    const rows = result(await client.from("feedback").select("id,rating,comments,resolution_confirmed,reopen_requested,created_at,updated_at")
      .eq("complaint_id", id).order("created_at", { ascending: false }).order("id", { ascending: false })
      .range(offset, offset + size - 1).abortSignal(signal).retry(false), signal) ?? [];
    const items = rows.map(row => ({
      id: row.id, rating: row.rating, comments: row.comments, resolutionConfirmed: row.resolution_confirmed,
      reopenRequested: row.reopen_requested, createdAt: row.created_at, updatedAt: row.updated_at,
    }));
    res.json({ success: true, data: { complaintId: id, items, count: items.length, limit: size, offset }, requestId: res.locals.requestId });
  });

  router.post("/complaints/:id/feedback", ...writes, async (req, res) => {
    parse(empty, req.query);
    const id = parse(uuid, req.params.id);
    const input = parse(feedback, req.body);
    const { client, signal } = context(req);
    await owner(req, id, signal);
    const feedbackId = result(await client.rpc("civic_submit_feedback_once", {
      p_complaint_id: id, p_rating: input.rating, p_comments: input.comments, p_resolution_confirmed: input.resolutionConfirmed,
    }).abortSignal(signal).retry(false), signal);
    res.json({ success: true, data: { complaintId: id, feedbackId }, requestId: res.locals.requestId });
  });

  const support = (supported?: boolean): RequestHandler => async (req, res) => {
    parse(empty, req.query);
    if (supported !== undefined) emptyBody(req);
    const id = parse(uuid, req.params.id);
    const { client, signal } = context(req);
    const row = result(await client.rpc("civic_citizen_support", { case_id: id, supported })
      .abortSignal(signal).retry(false), signal)?.[0];
    if (!row) throw new ApiError(503, "DATA_UNAVAILABLE", "Support is temporarily unavailable.");
    res.json({ success: true, data: {
      complaintId: id, supportCount: row.support_count, supported: row.viewer_supports,
    }, requestId: res.locals.requestId });
  };
  router.get("/complaints/:id/support", ...reads, support());
  router.post("/complaints/:id/support", ...writes, support(true));
  router.delete("/complaints/:id/support", ...writes, support(false));

  router.post("/complaints/:id/reopen", ...writes, async (req, res) => {
    parse(empty, req.query);
    const id = parse(uuid, req.params.id);
    const { reason } = parse(reopen, req.body);
    const keys = req.headersDistinct["idempotency-key"];
    const operation = parse(uuid, keys?.length === 1 ? keys[0] : undefined);
    const { client, signal } = context(req);
    const feedbackId = result(await client.rpc("civic_reopen_once", { case_id: id, reason, operation })
      .abortSignal(signal).retry(false), signal);
    res.json({ success: true, data: { complaintId: id, feedbackId, status: "reopened" }, requestId: res.locals.requestId });
  });
  return router;
}
