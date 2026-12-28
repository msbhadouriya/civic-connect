import type { SupabaseClientForRequest } from "../auth/types.ts";
import { ApiError } from "../middleware/errors.ts";

const columns = "id,evidence_type,mime_type,file_size,width,height,created_at";
const allowedKinds = ["initial_report", "additional_evidence"] as const;

function check(error: { code: string } | null, status: number) {
  if (!error) return;
  if (error.code === "CC410") throw new ApiError(409, "PHOTO_ALREADY_REPORTED", "Choose a new photograph for this complaint.");
  if (error.code === "PGRST301" || error.code === "PGRST303" || status === 401) {
    throw new ApiError(401, "INVALID_ACCESS_TOKEN", "The access token is invalid.");
  }
  if (error.code === "42501" || status === 403) throw new ApiError(404, "EVIDENCE_NOT_FOUND", "Evidence not found.");
  throw new ApiError(503, "DATABASE_UNAVAILABLE", "Evidence metadata is temporarily unavailable.");
}

export async function checkEvidenceComplaint(client: SupabaseClientForRequest, id: string, timeoutMs: number) {
  const result = await client.from("complaints").select("id,status").eq("id", id)
    .abortSignal(AbortSignal.timeout(timeoutMs)).maybeSingle().retry(false);
  check(result.error, result.status);
  if (!result.data) throw new ApiError(404, "COMPLAINT_NOT_FOUND", "Complaint not found.");
  return result.data;
}

export async function listEvidence(client: SupabaseClientForRequest, complaint: string, timeoutMs: number) {
  const result = await client.from("complaint_media").select(columns)
    .eq("complaint_id", complaint).eq("media_type", "image").in("evidence_type", allowedKinds)
    .order("created_at").order("id").limit(50).abortSignal(AbortSignal.timeout(timeoutMs)).retry(false);
  check(result.error, result.status);
  return result.data ?? [];
}

export async function readEvidence(client: SupabaseClientForRequest, complaint: string, id: string, timeoutMs: number) {
  const result = await client.from("complaint_media").select(columns)
    .eq("complaint_id", complaint).eq("id", id).eq("media_type", "image").in("evidence_type", allowedKinds)
    .abortSignal(AbortSignal.timeout(timeoutMs)).maybeSingle().retry(false);
  check(result.error, result.status);
  if (!result.data) throw new ApiError(404, "EVIDENCE_NOT_FOUND", "Evidence not found.");
  return result.data;
}
