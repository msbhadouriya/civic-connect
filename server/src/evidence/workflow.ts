import { ApiError } from "../middleware/errors.ts";
import { uuid } from "../auth/token.ts";
import { maxEvidenceBytes, sha256 } from "./image.ts";
import type { ProcessedEvidence } from "./image.ts";
import type { EvidenceKind } from "./multipart.ts";

export type EvidenceBucket = "complaint-evidence" | "additional-evidence";
export interface ManagedObject { bucket: EvidenceBucket; path: string }
export interface EvidenceAccess { actor: string; complaint: string }
export type Reservation =
  | { state: "reserved"; id: string; object: ManagedObject }
  | { state: "completed"; media: string }
  | { state: "pending" | "recovery" };

export interface EvidenceOperations {
  reserve(access: EvidenceAccess, key: string, kind: EvidenceKind, image: Omit<ProcessedEvidence, "bytes">): Promise<Reservation>;
  finalize(access: EvidenceAccess, operation: string, processedHash: string): Promise<string>;
  flagRecovery(access: EvidenceAccess, operation: string): Promise<void>;
  resolveDownload(access: EvidenceAccess, media: string): Promise<{
    object: ManagedObject; size: number; hash: string;
  } | null>;
  inspectRecovery(maxRows: number): Promise<readonly {
    operation_id: string; operation_state: string; object_present: boolean; referenced: boolean;
  }[]>;
}

export interface EvidenceStorage {
  put(object: ManagedObject, bytes: Buffer, signal: AbortSignal): Promise<void>;
  read(object: ManagedObject, byteLimit: number, signal: AbortSignal): Promise<Buffer | null>;
}

export interface EvidenceDependencies {
  operations: EvidenceOperations;
  storage: EvidenceStorage;
}

function assertObject(access: EvidenceAccess, object: ManagedObject, operation?: string, kind?: EvidenceKind) {
  const segments = object.path.split("/");
  if (segments.length !== 3 || segments[0] !== access.actor || segments[1] !== access.complaint ||
      !segments[2].endsWith(".webp") || !uuid.safeParse(segments[2].slice(0, -5)).success ||
      (operation !== undefined && segments[2] !== operation + ".webp") ||
      (object.bucket !== "complaint-evidence" && object.bucket !== "additional-evidence") ||
      (kind !== undefined && object.bucket !== (kind === "initial_report" ? "complaint-evidence" : "additional-evidence"))) {
    throw new ApiError(503, "STORAGE_UNAVAILABLE", "Evidence storage is temporarily unavailable.");
  }
}

export async function attachEvidence(deps: EvidenceDependencies, access: EvidenceAccess, key: string,
  kind: EvidenceKind, image: ProcessedEvidence, timeoutMs: number) {
  const { bytes, ...provenance } = image;
  const reservation = await deps.operations.reserve(access, key, kind, provenance);
  if (reservation.state === "completed") return { id: reservation.media, replayed: true };
  if (reservation.state !== "reserved") {
    throw new ApiError(409, reservation.state === "pending" ? "EVIDENCE_OPERATION_IN_PROGRESS" : "EVIDENCE_RECOVERY_PENDING",
      "An existing evidence operation needs time or recovery.");
  }
  try {
    assertObject(access, reservation.object, reservation.id, kind);
    if (bytes.length !== image.processedSize || sha256(bytes) !== image.processedHash) {
      throw new Error("Invalid processed evidence.");
    }
    // A write response alone cannot establish integrity. A lost response can still
    // be recovered by checking the one immutable object allocated to this request.
    await deps.storage.put(reservation.object, bytes, AbortSignal.timeout(timeoutMs)).catch(() => {});
    const stored = await deps.storage.read(reservation.object, bytes.length, AbortSignal.timeout(timeoutMs));
    if (!stored || stored.length !== bytes.length || sha256(stored) !== image.processedHash) {
      throw new Error("Evidence integrity could not be confirmed.");
    }
    const id = await deps.operations.finalize(access, reservation.id, image.processedHash);
    return { id, replayed: false };
  } catch {
    // A timed-out write or finalization may have committed. Never delete on an ambiguous result.
    await deps.operations.flagRecovery(access, reservation.id).catch(() => {});
    throw new ApiError(503, "EVIDENCE_RECOVERY_PENDING", "Evidence completion could not be confirmed.");
  }
}

export async function downloadEvidence(deps: EvidenceDependencies, access: EvidenceAccess, id: string,
  timeoutMs: number, disconnect?: AbortSignal) {
  const location = await deps.operations.resolveDownload(access, id);
  if (!location) throw new ApiError(404, "EVIDENCE_NOT_FOUND", "Evidence not found.");
  assertObject(access, location.object);
  if (!Number.isSafeInteger(location.size) || location.size < 1 || location.size > maxEvidenceBytes) {
    throw new ApiError(503, "STORAGE_UNAVAILABLE", "Evidence storage is temporarily unavailable.");
  }
  const deadline = AbortSignal.timeout(timeoutMs);
  const signal = disconnect ? AbortSignal.any([deadline, disconnect]) : deadline;
  const bytes = await deps.storage.read(location.object, location.size, signal).catch(() => null);
  if (!bytes || bytes.length !== location.size || sha256(bytes) !== location.hash) {
    throw new ApiError(503, "STORAGE_UNAVAILABLE", "Evidence storage is temporarily unavailable.");
  }
  return bytes;
}

export function inspectEvidenceRecovery(operations: EvidenceOperations, maxRows = 25) {
  return operations.inspectRecovery(Math.min(100, Math.max(1, Math.trunc(maxRows) || 25)));
}
