import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../types/database.types.js";
import { ApiError } from "../middleware/errors.ts";
import type { EvidenceOperations, ManagedObject } from "./workflow.ts";

const errors = new Map([
  ["CE400", new ApiError(400, "VALIDATION_ERROR", "Invalid evidence request.")],
  ["CE403", new ApiError(403, "ACCOUNT_RESTRICTED", "This account cannot attach evidence.")],
  ["CE409", new ApiError(409, "EVIDENCE_OPERATION_NOT_ALLOWED", "Evidence cannot be attached.")],
  ["CE410", new ApiError(409, "IDEMPOTENCY_CONFLICT", "This key was used for different evidence.")],
  ["CE411", new ApiError(409, "EVIDENCE_LIMIT_EXCEEDED", "This complaint has reached its evidence limit.")],
  ["CE412", new ApiError(503, "EVIDENCE_RECOVERY_PENDING", "Evidence completion could not be confirmed.")],
]);

function unavailable(): never {
  throw new ApiError(503, "DATABASE_UNAVAILABLE", "Evidence data is temporarily unavailable.");
}

function check(error: { code: string } | null) {
  if (error) throw errors.get(error.code) ?? new ApiError(503, "DATABASE_UNAVAILABLE", "Evidence data is temporarily unavailable.");
}

function managedObject(bucket: string, path: string): ManagedObject {
  if ((bucket !== "complaint-evidence" && bucket !== "additional-evidence") || !path) return unavailable();
  return { bucket, path };
}

// An approved composition root must inject a trusted client. This module loads no credentials.
export function createEvidenceOperations(client: SupabaseClient<Database>, timeoutMs: number): EvidenceOperations {
  const signal = () => AbortSignal.timeout(timeoutMs);
  return {
    async reserve(access, key, kind, image) {
      const { data, error } = await client.rpc("civic_reserve_evidence", {
        actor_id: access.actor, case_id: access.complaint, request_key: key, kind,
        source_hash: image.originalHash, derivative_hash: image.processedHash, source_mime: image.originalMime,
        source_size: image.originalSize, source_width: image.originalWidth, source_height: image.originalHeight,
        derivative_size: image.processedSize, out_width: image.width, out_height: image.height,
      }).abortSignal(signal()).single().retry(false);
      check(error);
      if (!data) return unavailable();
      switch (data.operation_state) {
        case "reserved":
          return { state: "reserved", id: data.operation_id, object: managedObject(data.bucket, data.object_path) };
        case "pending":
        case "recovery":
          return { state: data.operation_state };
        case "completed":
          if (data.media) return { state: "completed", media: data.media };
      }
      return unavailable();
    },
    async finalize(access, operation, processedHash) {
      const { data, error } = await client.rpc("civic_finalize_evidence", {
        actor_id: access.actor, case_id: access.complaint, operation, confirmed_hash: processedHash,
      }).abortSignal(signal()).retry(false);
      check(error);
      return data ?? unavailable();
    },
    async flagRecovery(access, operation) {
      const { error } = await client.rpc("civic_flag_evidence_recovery", {
        actor_id: access.actor, case_id: access.complaint, operation,
      }).abortSignal(signal()).retry(false);
      check(error);
    },
    async resolveDownload(access, media) {
      const { data, error } = await client.rpc("civic_resolve_evidence_download", {
        actor_id: access.actor, case_id: access.complaint, media,
      }).abortSignal(signal()).maybeSingle().retry(false);
      check(error);
      if (!data) return null;
      return { object: managedObject(data.bucket, data.object_path), size: data.file_size, hash: data.processed_hash };
    },
    async inspectRecovery(maxRows) {
      const { data, error } = await client.rpc("civic_inspect_evidence_recovery", { max_rows: maxRows })
        .abortSignal(signal()).retry(false);
      check(error);
      return data ?? unavailable();
    },
  };
}
