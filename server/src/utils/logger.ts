import pino from "pino";
import type { DestinationStream } from "pino";

export function createLogger(level: string, destination?: DestinationStream) {
  return pino({
    level,
    base: { service: "civic-connect-api" },
    redact: {
      paths: ["authorization", "password", "access_token", "refresh_token", "apikey",
        "req.headers", "req.body", "req.url", "res.headers", "credentials", "signedUrl",
        "SUPABASE_EVIDENCE_SECRET_KEY", "*.SUPABASE_EVIDENCE_SECRET_KEY",
        "GEMINI_API_KEY", "*.GEMINI_API_KEY", "apiKey", "*.apiKey"],
      remove: true,
    },
  }, destination ?? process.stdout);
}
