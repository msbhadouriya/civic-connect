import busboy from "busboy";
import type { Request } from "express";
import { ApiError } from "../middleware/errors.ts";
import { maxEvidenceBytes } from "./image.ts";

export type EvidenceKind = "initial_report" | "additional_evidence";

export function uploadFields(req: Request) {
  if (!req.is("multipart/form-data")) throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Use multipart/form-data.");
  const headers = req.headersDistinct["idempotency-key"];
  if (!headers) throw new ApiError(400, "IDEMPOTENCY_KEY_REQUIRED", "An Idempotency-Key header is required.");
  if (headers.length !== 1 || !/^[A-Za-z0-9._~-]{16,128}$/.test(headers[0])) {
    throw new ApiError(400, "VALIDATION_ERROR", "The idempotency key is invalid.");
  }
  return headers[0];
}

export async function parseEvidence(req: Request, timeoutMs: number): Promise<{ bytes: Buffer; mime: string; kind: EvidenceKind }> {
  const form = await parseImageForm(req, timeoutMs, {
    evidence_type: value => value === "initial_report" || value === "additional_evidence",
  }, 32);
  return { bytes: form.bytes, mime: form.mime, kind: form.fields.evidence_type === "additional_evidence" ? "additional_evidence" : "initial_report" };
}

export function parseImageForm(req: Request, timeoutMs: number, validators: Record<string, (value: string) => boolean>, fieldSize: number):
Promise<{ bytes: Buffer; mime: string; fields: Record<string, string> }> {
  const totalLimit = maxEvidenceBytes + 16 * 1024;
  if (Number(req.headers["content-length"]) > totalLimit) {
    return Promise.reject(new ApiError(413, "FILE_TOO_LARGE", "The upload exceeds the size limit."));
  }
  return new Promise((resolve, reject) => {
    const malformed = () => new ApiError(400, "VALIDATION_ERROR", "The image form is malformed.");
    let parser: ReturnType<typeof busboy>;
    try {
      parser = busboy({ headers: req.headers, limits: {
        files: 1, fileSize: maxEvidenceBytes + 1, fields: Object.keys(validators).length,
        fieldSize, parts: Object.keys(validators).length + 2, headerPairs: 32,
      } });
    } catch {
      reject(malformed());
      return;
    }
    const chunks: Buffer[] = [];
    let total = 0;
    let fileSize = 0;
    let mime: string | undefined;
    const fields: Record<string, string> = Object.create(null);
    let settled = false;
    const count = (chunk: Buffer) => {
      total += chunk.length;
      if (total > totalLimit) fail(new ApiError(413, "FILE_TOO_LARGE", "The upload exceeds the size limit."));
    };
    const disconnected = () => fail(malformed());
    const timer = setTimeout(() => fail(new ApiError(408, "UPLOAD_TIMEOUT", "The image upload timed out.")), timeoutMs);
    function finish() {
      settled = true;
      clearTimeout(timer);
      req.off("aborted", disconnected);
      req.off("error", disconnected);
      req.off("data", count);
    }
    function fail(error: ApiError) {
      if (settled) return;
      finish();
      req.unpipe(parser);
      queueMicrotask(() => parser.destroy());
      chunks.length = 0;
      req.resume();
      reject(error);
    }
    parser.on("file", (name, stream, info) => {
      stream.on("error", () => fail(malformed()));
      if (name !== "file" || mime) { stream.resume(); fail(malformed()); return; }
      mime = info.mimeType;
      stream.on("limit", () => fail(new ApiError(413, "FILE_TOO_LARGE", "The image exceeds 5 MiB.")));
      stream.on("data", (chunk: Buffer) => {
        if (settled) return;
        fileSize += chunk.length;
        if (fileSize > maxEvidenceBytes) fail(new ApiError(413, "FILE_TOO_LARGE", "The image exceeds 5 MiB."));
        else chunks.push(chunk);
      });
    });
    parser.on("field", (name, value, info) => {
      if (!Object.hasOwn(validators, name) || Object.hasOwn(fields, name) || info.nameTruncated ||
          info.valueTruncated || !validators[name](value)) { fail(malformed()); return; }
      fields[name] = value;
    });
    for (const event of ["filesLimit", "fieldsLimit", "partsLimit", "error"]) parser.on(event, () => fail(malformed()));
    parser.once("close", () => {
      if (settled) return;
      if (!mime || !fileSize) { fail(new ApiError(400, "FILE_REQUIRED", "An image file is required.")); return; }
      finish();
      resolve({ bytes: Buffer.concat(chunks, fileSize), mime, fields });
    });
    req.on("error", disconnected);
    req.once("aborted", disconnected);
    req.on("data", count);
    req.pipe(parser);
  });
}
