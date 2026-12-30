import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { readServerEnv } from "../config/env.ts";
import type { Config } from "../config/env.ts";
import { ApiError } from "../middleware/errors.ts";
import type { Database } from "../types/database.types.js";
import { maxEvidenceBytes } from "./image.ts";
import { createEvidenceOperations } from "./operations.ts";
import type { EvidenceBucket, EvidenceDependencies, ManagedObject } from "./workflow.ts";

const linkedOrigin = "https://kvkucyelmhucimsklnrl.supabase.co";
const buckets = ["complaint-evidence", "additional-evidence"] as const;
const rpcPaths = new Set([
  "/rest/v1/rpc/civic_reserve_evidence",
  "/rest/v1/rpc/civic_finalize_evidence",
  "/rest/v1/rpc/civic_flag_evidence_recovery",
  "/rest/v1/rpc/civic_resolve_evidence_download",
  "/rest/v1/rpc/civic_inspect_evidence_recovery",
]);
const uuidSegment = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const objectName = new RegExp(`^${uuidSegment}/${uuidSegment}/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\\.webp$`);
const secretKey = /^sb_secret_[A-Za-z0-9_-]{16,}$/;
const expectedBucket = z.object({
  id: z.enum(buckets), public: z.literal(false), file_size_limit: z.literal(maxEvidenceBytes),
  allowed_mime_types: z.array(z.string()).length(3),
});

function unavailable() {
  return new ApiError(503, "STORAGE_UNAVAILABLE", "Evidence storage is temporarily unavailable.");
}

export function validateEvidenceCredential(env: NodeJS.ProcessEnv): string | undefined {
  if (env.EVIDENCE_STORAGE_ENABLED !== "true") return undefined;
  const key = env.SUPABASE_EVIDENCE_SECRET_KEY;
  return key && secretKey.test(key) ? key : undefined;
}

function permitted(bucket: unknown): bucket is EvidenceBucket {
  return bucket === "complaint-evidence" || bucket === "additional-evidence";
}

function objectUrl(path: ManagedObject, operation: "upload" | "download") {
  if (!permitted(path.bucket) || !objectName.test(path.path) || /[^a-z0-9/.-]/.test(path.path)) throw unavailable();
  const prefix = operation === "upload" ? "/storage/v1/object/" : "/storage/v1/object/authenticated/";
  return new URL(prefix + path.bucket + "/" + path.path, linkedOrigin);
}

async function exactBytes(response: Response, expected: number): Promise<Buffer> {
  const type = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  const header = response.headers.get("content-length");
  if (type !== "image/webp" || !response.body || (header !== null && Number(header) !== expected)) {
    await response.body?.cancel();
    throw unavailable();
  }
  const reader = response.body.getReader();
  const result = Buffer.allocUnsafe(expected);
  let offset = 0;
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      if (offset + next.value.byteLength > expected) throw unavailable();
      result.set(next.value, offset);
      offset += next.value.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  if (offset !== expected) throw unavailable();
  return result;
}

// Privilege is confined to this closure. No client or generic request method leaves it.
export function createTrustedEvidence(config: Pick<Config, "SUPABASE_URL" | "REQUEST_TIMEOUT_MS">,
  credential: string, transport: typeof fetch = fetch) {
  if (config.SUPABASE_URL !== linkedOrigin || !secretKey.test(credential)) throw unavailable();

  const client = createClient<Database>(linkedOrigin, credential, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { fetch: async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.origin !== linkedOrigin || !rpcPaths.has(url.pathname) || url.search ||
          init?.method !== "POST") throw unavailable();
      const headers = new Headers(init.headers);
      headers.delete("authorization");
      headers.set("apikey", credential);
      return transport(url, { ...init, headers, redirect: "error" });
    } },
  });

  const dependencies: EvidenceDependencies = {
    operations: createEvidenceOperations(client, config.REQUEST_TIMEOUT_MS),
    storage: {
      async put(object, bytes, signal) {
        const url = objectUrl(object, "upload");
        if (bytes.length < 1 || bytes.length > maxEvidenceBytes) throw unavailable();
        const response = await transport(url, {
          method: "POST", headers: { apikey: credential, "content-type": "image/webp", "x-upsert": "false" },
          body: new Uint8Array(bytes), signal, redirect: "error",
        });
        const ok = response.ok;
        await response.body?.cancel();
        if (!ok) throw unavailable();
      },
      async read(object, expected, signal) {
        const url = objectUrl(object, "download");
        if (!Number.isSafeInteger(expected) || expected < 1 || expected > maxEvidenceBytes) throw unavailable();
        const response = await transport(url, {
          method: "GET", headers: { apikey: credential }, signal, redirect: "error", cache: "no-store",
        });
        if (response.ok) return exactBytes(response, expected);
        await response.body?.cancel();
        if (response.status === 404) return null;
        throw unavailable();
      },
    },
  };

  async function verifyBuckets(): Promise<boolean> {
    try {
      const signal = AbortSignal.timeout(config.REQUEST_TIMEOUT_MS);
      const checks = await Promise.all(buckets.map(async bucket => {
        const response = await transport(new URL("/storage/v1/bucket/" + bucket, linkedOrigin),
          { method: "GET", headers: { apikey: credential }, signal, redirect: "error", cache: "no-store" });
        if (!response.ok) { await response.body?.cancel(); return false; }
        const data = expectedBucket.safeParse(await response.json());
        return data.success && data.data.id === bucket &&
          ["image/jpeg", "image/png", "image/webp"].every(mime => data.data.allowed_mime_types.includes(mime));
      }));
      return checks.every(Boolean);
    } catch { return false; }
  }
  return { dependencies, verifyBuckets };
}

export function loadTrustedEvidence(config: Config) {
  const credential = validateEvidenceCredential(config.NODE_ENV === "production" ? process.env : readServerEnv());
  return credential && config.SUPABASE_URL === linkedOrigin ? createTrustedEvidence(config, credential) : undefined;
}
