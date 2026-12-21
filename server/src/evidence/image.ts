import { createHash } from "node:crypto";
import sharp from "sharp";
import { ApiError } from "../middleware/errors.ts";

export const maxEvidenceBytes = 5 * 1024 * 1024;
const maxPixels = 25_000_000;
const maxDimension = 1920;
const formats = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;

export function sha256(bytes: Buffer) {
  return createHash("sha256").update(bytes).digest("hex");
}

function detect(bytes: Buffer) {
  if (bytes.length < 12) return undefined;
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "jpeg";
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "png";
  if (bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return "webp";
  return undefined;
}

function animatedPng(bytes: Buffer): boolean {
  for (let i = 8; i + 12 <= bytes.length;) {
    const size = bytes.readUInt32BE(i);
    if (size > bytes.length - i - 12) break;
    if (bytes.toString("ascii", i + 4, i + 8) === "acTL") return true;
    i += size + 12;
  }
  return false;
}

export async function processEvidence(bytes: Buffer, declaredMime: string) {
  if (!bytes.length) throw new ApiError(400, "FILE_REQUIRED", "An image file is required.");
  if (bytes.length > maxEvidenceBytes) throw new ApiError(413, "FILE_TOO_LARGE", "The image exceeds 5 MiB.");
  const format = detect(bytes);
  if (!format || formats[format] !== declaredMime) {
    throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Use a JPEG, PNG or WebP image with a matching content type.");
  }
  try {
    const decoder = sharp(bytes, { failOn: "warning", limitInputPixels: maxPixels });
    const metadata = await decoder.metadata();
    if (metadata.format !== format || !metadata.width || !metadata.height || (metadata.pages ?? 1) !== 1 ||
        (format === "png" && animatedPng(bytes))) {
      throw new ApiError(422, "INVALID_IMAGE", "The image must be a valid, single-frame photograph.");
    }
    if (metadata.width * metadata.height > maxPixels) {
      throw new ApiError(422, "IMAGE_DIMENSIONS_EXCEEDED", "The image exceeds 25 million pixels.");
    }
    const result = await decoder.autoOrient().resize(maxDimension, maxDimension, {
      fit: "inside", withoutEnlargement: true,
    }).webp({ quality: 85 }).timeout({ seconds: 6 }).toBuffer({ resolveWithObject: true });

    if (result.data.length > maxEvidenceBytes) {
      throw new ApiError(413, "FILE_TOO_LARGE", "The processed image exceeds 5 MiB.");
    }
    if (detect(result.data) !== "webp" || result.info.width < 1 || result.info.height < 1 ||
        result.info.width > maxDimension || result.info.height > maxDimension) {
      throw new ApiError(422, "INVALID_IMAGE", "The processed image is invalid.");
    }
    return {
      bytes: result.data, originalHash: sha256(bytes), processedHash: sha256(result.data),
      originalMime: formats[format], originalSize: bytes.length,
      processedSize: result.data.length,
      originalWidth: metadata.width, originalHeight: metadata.height,
      width: result.info.width, height: result.info.height,
    };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    const message = error instanceof Error ? error.message : "";
    if (/pixel limit/i.test(message)) throw new ApiError(422, "IMAGE_DIMENSIONS_EXCEEDED", "The image exceeds 25 million pixels.");
    if (/timeout/i.test(message)) throw new ApiError(503, "IMAGE_PROCESSING_TIMEOUT", "Image processing timed out.");
    throw new ApiError(422, "INVALID_IMAGE", "The image could not be decoded safely.");
  }
}
export type ProcessedEvidence = Awaited<ReturnType<typeof processEvidence>>;
