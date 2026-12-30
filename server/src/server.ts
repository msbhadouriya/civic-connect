import { createServer } from "node:http";
import { once } from "node:events";
import { loadConfig } from "./config/env.ts";
import { createApp } from "./app.ts";
import { createLogger } from "./utils/logger.ts";
import { loadTrustedEvidence } from "./evidence/storage.ts";

async function main() {
  const config = loadConfig();
  const logger = createLogger(config.LOG_LEVEL);
  const evidenceAdapter = loadTrustedEvidence(config);
  const verified = evidenceAdapter ? await evidenceAdapter.verifyBuckets() : false;
  if (config.NODE_ENV === "production" && process.env.EVIDENCE_STORAGE_ENABLED === "true" && !verified) {
    throw new Error("Missing or invalid backend settings: private evidence storage or bucket access");
  }
  if (config.NODE_ENV === "development") {
    if (!verified) console.warn("Private uploads unavailable. Check EVIDENCE_STORAGE_ENABLED, SUPABASE_EVIDENCE_SECRET_KEY and bucket access in server/.env.");
    if (!config.GEMINI_API_KEY || !config.GEMINI_MODEL || !config.AI_ENABLED ||
        !config.AI_DATA_HANDLING_APPROVED || !config.AI_LOCAL_AUTOMATIC_ANALYSIS) {
      console.warn("Automatic image analysis unavailable. See docs/LOCAL_SETUP_GUIDE.md for Gemini settings and approval requirements.");
    }
  }
  logger.info({ evidenceStorage: verified ? "verified" : evidenceAdapter ? "probe_failed" : "disabled" },
    "evidence storage configuration");
  const server = createServer({
    requestTimeout: config.REQUEST_TIMEOUT_MS,
    headersTimeout: Math.min(config.REQUEST_TIMEOUT_MS, 5000),
    connectionsCheckingInterval: 250,
    keepAliveTimeout: 5000,
    maxHeaderSize: 16 * 1024,
  }, createApp(config, { logger, evidence: verified ? evidenceAdapter?.dependencies : undefined }));

  const listening = once(server, "listening");
  server.listen(config.PORT, config.HOST);
  await listening;
  logger.info({ host: config.HOST, port: config.PORT, prefix: config.API_PREFIX }, "server listening");

  let stopping = false;
  function shutdown(reason: string, exitCode = 0) {
    if (stopping) {
      if (exitCode) process.exitCode = exitCode;
      return;
    }
    stopping = true;
    process.exitCode = exitCode;
    logger.info({ reason }, "server stopping");
    const deadline = setTimeout(() => {
      logger.error("shutdown deadline exceeded");
      server.closeAllConnections();
      process.exit(1);
    }, config.SHUTDOWN_TIMEOUT_MS);
    server.close(error => {
      clearTimeout(deadline);
      if (error) process.exitCode = 1;
      logger.info({ exitCode: process.exitCode }, "server stopped");
    });
  }

  for (const signal of ["SIGINT", "SIGTERM", "SIGBREAK"] as const) {
    process.on(signal, () => shutdown(signal));
  }
  // Signal-equivalent for an owned child process on Windows, registered only with an IPC parent.
  if (process.connected) {
    process.on("message", message => {
      if (message === "shutdown") shutdown("parent request");
    });
    process.on("disconnect", () => shutdown("parent disconnected"));
    server.once("close", () => {
      if (process.connected) process.disconnect();
    });
  }
  process.on("uncaughtException", () => shutdown("uncaught exception", 1));
  process.on("unhandledRejection", () => shutdown("unhandled rejection", 1));
  server.on("error", () => shutdown("HTTP server error", 1));
}

void main().catch((error: unknown) => {
  const code = error && typeof error === "object" && "code" in error ? error.code : null;
  const reason = code === "EADDRINUSE" ? "Port is already in use. Set PORT to a free local port." :
    error instanceof Error && error.message.startsWith("Missing or invalid backend settings:") ? error.message :
      "Backend startup failed.";
  createLogger("error").error({ reason }, "startup failed");
  process.exitCode = 1;
});
