import type { ErrorRequestHandler, Response } from "express";
import type { Logger } from "pino";
import type { ApiFailure } from "../types/api.ts";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  readonly reason?: "timeout" | "dependency";

  constructor(status: number, code: string, message: string, reason?: "timeout" | "dependency") {
    super(message);
    this.status = status;
    this.code = code;
    this.reason = reason;
  }
}

const parserErrors: ReadonlyMap<string, ApiError> = new Map([
  ["entity.parse.failed", new ApiError(400, "BAD_REQUEST", "Malformed JSON body.")],
  ["request.aborted", new ApiError(400, "BAD_REQUEST", "Incomplete request body.")],
  ["request.size.invalid", new ApiError(400, "BAD_REQUEST", "Incorrect request body length.")],
  ["entity.too.large", new ApiError(413, "PAYLOAD_TOO_LARGE", "Request body is too large.")],
  ["charset.unsupported", new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Unsupported request encoding.")],
  ["encoding.unsupported", new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Unsupported request encoding.")],
]);

export function sendError(res: Response, error: ApiError) {
  if (error.status === 401) {
    res.setHeader("WWW-Authenticate", error.code === "AUTH_REQUIRED"
      ? 'Bearer realm="civic-connect"' : 'Bearer realm="civic-connect", error="invalid_token"');
  }
  const body: ApiFailure = {
    success: false, error: { code: error.code, message: error.message }, requestId: res.locals.requestId,
  };
  res.status(error.status).json(body);
}

export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (error: unknown, _req, res, next) => {
    if (res.headersSent) {
      // Express' default recovery closes the connection. Pass only a safe error.
      next(new Error("Response could not be completed."));
      return;
    }
    const mapped = error instanceof ApiError ? error :
      error && typeof error === "object" && "type" in error && typeof error.type === "string"
        ? parserErrors.get(error.type) : undefined;
    if (!mapped || mapped.status >= 500) {
      logger.error({ requestId: res.locals.requestId, code: mapped?.code ?? "INTERNAL_SERVER_ERROR" }, "request failed");
    }
    if (!res.destroyed) {
      sendError(res, mapped ?? new ApiError(500, "INTERNAL_SERVER_ERROR", "An unexpected error occurred."));
    }
  };
}
