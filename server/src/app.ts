import express from "express";
import type { RequestHandler } from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import type { Logger } from "pino";
import type { Config } from "./config/env.ts";
import type { AuthDependencies } from "./auth/authenticate.ts";
import { probeSupabase } from "./config/supabase.ts";
import { ApiError, errorHandler, sendError } from "./middleware/errors.ts";
import { requestContext } from "./middleware/request-context.ts";
import { healthRoutes } from "./routes/health.ts";
import { authRoutes } from "./routes/auth.ts";
import { complaintRoutes } from "./complaints/routes.ts";
import { evidenceRoutes } from "./evidence/routes.ts";
import { geospatialRoutes } from "./geospatial/routes.ts";
import { routingRoutes } from "./routing/routes.ts";
import { citizenServiceRoutes } from "./routes/citizen-services.ts";
import { aiRoutes } from "./ai/routes.ts";
import type { AiProvider } from "./ai/provider.ts";
import type { EvidenceDependencies } from "./evidence/workflow.ts";
import { createReadinessCheck } from "./services/readiness.ts";
import type { DependencyProbe } from "./services/readiness.ts";
import { createLogger } from "./utils/logger.ts";

export function jsonBody(limit: string): RequestHandler {
  const parser = express.json({ limit, inflate: false });
  return (req, res, next) => {
    if (req.get("Content-Length") === "0" && !req.get("Transfer-Encoding")) {
      next();
      return;
    }
    if (req.is("application/json") === false) {
      next(new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Use application/json."));
      return;
    }
    parser(req, res, next);
  };
}

export function createApp(config: Config, options: { logger?: Logger; probe?: DependencyProbe;
  auth?: AuthDependencies; evidence?: EvidenceDependencies; aiProvider?: AiProvider } = {}) {
  const logger = options.logger ?? createLogger(config.LOG_LEVEL);
  const checkReadiness = createReadinessCheck(options.probe ?? (signal => probeSupabase(config, signal)),
    config.READINESS_TIMEOUT_MS);
  const app = express();
  app.disable("x-powered-by");
  app.disable("trust proxy");

  app.use(requestContext(logger));
  app.use(helmet({
    strictTransportSecurity: false,
    crossOriginResourcePolicy: { policy: "same-site" },
    contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } },
  }));
  app.use(cors({
    origin: (origin, callback) => callback(null, origin !== undefined && config.FRONTEND_ORIGINS.includes(origin)),
    methods: ["GET", "HEAD", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "Idempotency-Key"],
    exposedHeaders: ["X-Request-ID", "RateLimit", "RateLimit-Policy", "Retry-After", "WWW-Authenticate", "Location"],
    maxAge: 600,
  }));

  const api = express.Router();
  api.use("/auth/me", (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  api.use(rateLimit({
    windowMs: config.RATE_LIMIT_WINDOW_MS,
    limit: config.RATE_LIMIT_MAX_REQUESTS,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    validate: { xForwardedForHeader: false }, // Direct connections intentionally ignore forwarded headers.
    handler: (_req, res) => sendError(res, new ApiError(429, "RATE_LIMIT_EXCEEDED", "Too many requests.")),
  }));
  api.use(evidenceRoutes(config, logger, options.auth, options.evidence));
  api.use(aiRoutes(config, logger, options.auth, options.aiProvider));
  api.use(jsonBody(config.JSON_BODY_LIMIT));
  api.use(geospatialRoutes(config, logger, options.auth));
  api.use(routingRoutes(config, logger, options.auth));
  api.use(citizenServiceRoutes(config, logger, options.auth));
  api.use(healthRoutes(checkReadiness, logger));
  api.use("/auth", authRoutes(config, logger, options.auth));
  api.use(complaintRoutes(config, logger, options.auth));
  app.use(config.API_PREFIX, api);

  app.use((_req, res) => sendError(res, new ApiError(404, "NOT_FOUND", "Route not found.")));
  app.use(errorHandler(logger));
  return app;
}
