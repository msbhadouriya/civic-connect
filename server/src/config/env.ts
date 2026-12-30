import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { z } from "zod";

const integer = (minimum: number, maximum: number) =>
  z.string().regex(/^[0-9]+$/).transform(Number).pipe(z.number().int().min(minimum).max(maximum));

function origin(value: string): boolean {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && url.origin === value;
  } catch {
    return false;
  }
}

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.enum(["127.0.0.1", "::1", "localhost", "0.0.0.0"]).default("127.0.0.1"),
  PORT: integer(1, 65535).prefault("5000"),
  API_PREFIX: z.string().regex(/^\/api\/v[1-9][0-9]*$/).default("/api/v1"),
  FRONTEND_ORIGINS: z.string().transform(raw => [...new Set(raw.split(",").map(item => item.trim()))])
    .pipe(z.array(z.string().refine(origin)).min(1)).prefault("http://localhost:5173,http://127.0.0.1:5173"),
  SUPABASE_URL: z.string().refine(value => origin(value) && value.startsWith("https://")),
  SUPABASE_PUBLISHABLE_KEY: z.string().regex(/^sb_publishable_[a-zA-Z0-9_-]{16,}$/),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error", "silent"]).default("info"),
  REQUEST_TIMEOUT_MS: integer(100, 120000).prefault("10000"),
  JSON_BODY_LIMIT: z.string().regex(/^[1-9][0-9]{0,6}(b|kb|mb)$/i)
    .refine(raw => parseInt(raw, 10) * (raw.toLowerCase().endsWith("mb") ? 1024 ** 2 :
      raw.toLowerCase().endsWith("kb") ? 1024 : 1) <= 1024 ** 2).default("100kb"),
  RATE_LIMIT_WINDOW_MS: integer(100, 3600000).prefault("60000"),
  RATE_LIMIT_MAX_REQUESTS: integer(1, 100000).prefault("120"),
  READINESS_TIMEOUT_MS: integer(50, 30000).prefault("3000"),
  AUTH_VERIFY_TIMEOUT_MS: integer(50, 30000).prefault("5000"),
  AUTH_RATE_LIMIT_WINDOW_MS: integer(100, 3600000).prefault("60000"),
  AUTH_RATE_LIMIT_MAX_REQUESTS: integer(1, 100000).prefault("30"),
  COMPLAINT_RATE_LIMIT_WINDOW_MS: integer(100, 3600000).prefault("600000"),
  COMPLAINT_RATE_LIMIT_MAX_REQUESTS: integer(1, 100000).prefault("10"),
  EVIDENCE_UPLOAD_RATE_LIMIT_WINDOW_MS: integer(100, 3600000).prefault("600000"),
  EVIDENCE_UPLOAD_RATE_LIMIT_MAX_REQUESTS: integer(1, 100000).prefault("10"),
  SHUTDOWN_TIMEOUT_MS: integer(100, 120000).prefault("10000"),
  AI_ENABLED: z.enum(["true", "false"]).default("false").transform(value => value === "true"),
  AI_LOCAL_AUTOMATIC_ANALYSIS: z.enum(["true", "false"]).default("false").transform(value => value === "true"),
  AI_PRODUCTION_AUTOMATIC_ANALYSIS: z.enum(["true", "false"]).default("false").transform(value => value === "true"),
  AI_DATA_HANDLING_APPROVED: z.enum(["true", "false"]).default("false").transform(value => value === "true"),
  AI_LIVE_TEST_ENABLED: z.enum(["true", "false"]).default("false").transform(value => value === "true"),
  GEMINI_API_KEY: z.string().trim().default(""),
  GEMINI_MODEL: z.string().regex(/^gemini-[a-z0-9.-]+$/).or(z.literal("")).default(""),
  AI_REQUEST_TIMEOUT_MS: integer(100, 20000).prefault("20000"),
  AI_MAX_OUTPUT_TOKENS: integer(256, 2048).prefault("2048"),
}).refine(env => env.READINESS_TIMEOUT_MS <= env.REQUEST_TIMEOUT_MS, { path: ["READINESS_TIMEOUT_MS"] })
  .refine(env => env.HOST !== "0.0.0.0" || env.NODE_ENV === "production", { path: ["HOST"] })
  .refine(env => env.NODE_ENV !== "production" || env.FRONTEND_ORIGINS.every(value =>
    value.startsWith("https://") && !value.includes("*")), { path: ["FRONTEND_ORIGINS"] })
  .refine(env => env.NODE_ENV !== "production" || !env.AI_PRODUCTION_AUTOMATIC_ANALYSIS ||
    Boolean(env.AI_ENABLED && env.AI_DATA_HANDLING_APPROVED && env.GEMINI_API_KEY && env.GEMINI_MODEL),
    { path: ["AI_PRODUCTION_AUTOMATIC_ANALYSIS"] });

export type Config = z.output<typeof schema>;

export function validateConfig(values: NodeJS.ProcessEnv): Config {
  const result = schema.safeParse(values);
  if (!result.success) {
    const fields = [...new Set(result.error.issues.map(issue => issue.path[0]))];
    throw new Error(`Missing or invalid backend settings: ${fields.join(", ")}`);
  }
  return result.data;
}

function readEnv(file: URL): NodeJS.ProcessEnv {
  return existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};
}

export function readServerEnv(): NodeJS.ProcessEnv {
  return readEnv(new URL("../../.env", import.meta.url));
}

export function loadConfig(): Config {
  const serverRoot = new URL("../../", import.meta.url);
  const local = process.env.NODE_ENV === "production" ? {} : readServerEnv();
  // Explicit backend settings win. Import only the two public values for local development.
  const values = { ...local, ...process.env };
  if ((values.NODE_ENV ?? "development") === "development") {
    const frontend = {
      ...readEnv(new URL("../.env.local", serverRoot)),
      ...readEnv(new URL("../.env.development", serverRoot)),
      ...readEnv(new URL("../.env.development.local", serverRoot)),
      ...process.env,
    };
    if (!values.SUPABASE_URL && !values.SUPABASE_PUBLISHABLE_KEY) {
      values.SUPABASE_URL = frontend.VITE_SUPABASE_URL;
      values.SUPABASE_PUBLISHABLE_KEY = frontend.VITE_SUPABASE_PUBLISHABLE_KEY;
    }
  }
  return validateConfig(values);
}
