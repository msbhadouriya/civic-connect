import { Router } from "express";
import type { Logger } from "pino";
import { rateLimit } from "express-rate-limit";
import { authenticate } from "../auth/authenticate.ts";
import type { AuthDependencies } from "../auth/authenticate.ts";
import { authenticatedContext } from "../auth/policies.ts";
import type { AuthIdentity } from "../auth/types.ts";
import type { Config } from "../config/env.ts";
import { ApiError, sendError } from "../middleware/errors.ts";
import type { ApiSuccess } from "../types/api.ts";

export function authRoutes(config: Config, logger: Logger, dependencies?: AuthDependencies) {
  const router = Router();
  router.get("/me", rateLimit({
    windowMs: config.AUTH_RATE_LIMIT_WINDOW_MS,
    limit: config.AUTH_RATE_LIMIT_MAX_REQUESTS,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    identifier: "auth",
    validate: { xForwardedForHeader: false },
    handler: (_req, res) => sendError(res, new ApiError(429, "RATE_LIMIT_EXCEEDED", "Too many requests.")),
  }), authenticate(config, logger, dependencies), (req, res) => {
    const { user } = authenticatedContext(req);
    const body: ApiSuccess<{ user: AuthIdentity }> = { success: true, data: { user }, requestId: res.locals.requestId };
    res.json(body);
  });
  return router;
}
