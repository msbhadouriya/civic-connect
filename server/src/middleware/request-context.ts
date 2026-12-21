import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import type { RequestHandler } from "express";
import type { Logger } from "pino";

export function requestContext(logger: Logger): RequestHandler {
  return (req, res, next) => {
    const requestId = randomUUID();
    const start = performance.now();
    res.locals.requestId = requestId;
    res.setHeader("X-Request-ID", requestId);

    res.once("close", () => {
      logger.info({
        requestId,
        method: req.method,
        status: res.headersSent ? res.statusCode : null,
        completed: res.writableFinished,
        durationMs: Math.round(performance.now() - start),
      }, "request");
    });
    next();
  };
}
