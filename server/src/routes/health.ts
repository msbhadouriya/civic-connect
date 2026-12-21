import { Router } from "express";
import type { Response } from "express";
import type { Logger } from "pino";
import type { ProbeResult } from "../config/supabase.ts";
import { ApiError } from "../middleware/errors.ts";
import type { ApiSuccess } from "../types/api.ts";

function sendSuccess<T>(res: Response, data: T) {
  const result: ApiSuccess<T> = { success: true, data, requestId: res.locals.requestId };
  res.setHeader("Cache-Control", "no-store");
  res.json(result);
}

export function healthRoutes(check: () => Promise<ProbeResult>, logger: Logger) {
  const router = Router();
  router.get("/health", (_req, res) => sendSuccess(res, { status: "ok", service: "civic-connect-api" }));
  router.get("/ready", async (_req, res) => {
    const result = await check();
    if (res.destroyed) return;
    res.setHeader("Cache-Control", "no-store");
    if (result !== "ready") {
      logger.warn({ requestId: res.locals.requestId, reason: result }, "dependency not ready");
      throw new ApiError(503, "SERVICE_UNAVAILABLE", "Service is temporarily unavailable.");
    }
    sendSuccess(res, { status: "ready" });
  });
  return router;
}
