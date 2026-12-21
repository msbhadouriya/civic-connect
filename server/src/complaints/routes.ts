import { Router } from "express";
import type { Request, RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import type { Logger } from "pino";
import type { Config } from "../config/env.ts";
import { authenticate } from "../auth/authenticate.ts";
import type { AuthDependencies } from "../auth/authenticate.ts";
import { authenticatedContext, requireCitizenMutation, requireCitizenRead } from "../auth/policies.ts";
import { ApiError, sendError } from "../middleware/errors.ts";
import type { ApiSuccess } from "../types/api.ts";
import { complaintId, complaintListing, complaintSubmission } from "./validation.ts";
import { listComplaints, readCategories, readComplaint, submitComplaint } from "./repository.ts";

const noStore: RequestHandler = (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
};

function respond<T>(requestId: string, data: T): ApiSuccess<T> {
  return { success: true, data, requestId };
}

export function complaintRoutes(config: Config, logger: Logger, dependencies?: AuthDependencies) {
  const router = Router();
  const verify = authenticate(config, logger, dependencies);
  const signal = () => AbortSignal.timeout(config.REQUEST_TIMEOUT_MS);
  const creationLimit = rateLimit({
    windowMs: config.COMPLAINT_RATE_LIMIT_WINDOW_MS,
    limit: config.COMPLAINT_RATE_LIMIT_MAX_REQUESTS,
    keyGenerator: (req: Request) => authenticatedContext(req).user.id,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    identifier: "complaint-create",
    skipSuccessfulRequests: true,
    handler: (_req, res) => sendError(res, new ApiError(429, "RATE_LIMIT_EXCEEDED", "Too many submission attempts.")),
  });

  router.post("/complaints", noStore, verify, requireCitizenMutation, creationLimit, async (req, res) => {
    const input = complaintSubmission(req);
    const result = await submitComplaint(authenticatedContext(req).client, input, signal());
    if (res.destroyed) return;
    res.location(`${config.API_PREFIX}/complaints/${result.id}`);
    logger.info({ requestId: res.locals.requestId, replayed: result.replayed }, "complaint submission");
    res.status(result.replayed ? 200 : 201).json(respond(res.locals.requestId, result));
  });

  router.get("/complaints", noStore, verify, requireCitizenRead, async (req, res) => {
    const result = await listComplaints(authenticatedContext(req).client, complaintListing(req.query), signal());
    if (!res.destroyed) res.json(respond(res.locals.requestId, result));
  });

  router.get("/complaints/:id", noStore, verify, requireCitizenRead, async (req, res) => {
    const result = await readComplaint(authenticatedContext(req).client, complaintId(req.params.id), signal());
    if (!res.destroyed) res.json(respond(res.locals.requestId, result));
  });

  router.get("/complaint-categories", noStore, verify, requireCitizenRead, async (_req, res) => {
    const result = await readCategories(authenticatedContext(_req).client, signal());
    if (!res.destroyed) res.json(respond(res.locals.requestId, result));
  });

  return router;
}
