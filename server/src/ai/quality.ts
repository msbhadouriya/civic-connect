import sharp from "sharp";
import type { ProcessedEvidence } from "../evidence/image.ts";

export async function deterministicWarnings(image: ProcessedEvidence) {
  const warnings: string[] = [];
  if (Math.min(image.originalWidth, image.originalHeight) < 320) warnings.push("LOW_RESOLUTION");
  const pixels = await sharp(image.bytes, { limitInputPixels: 1920 * 1920 })
    .flatten({ background: "#808080" }).resize(64, 64, { fit: "fill" }).greyscale().raw().toBuffer();
  const luminance = pixels.reduce((sum, byte) => sum + byte, 0) / pixels.length;
  if (luminance < 30) warnings.push("VERY_DARK");
  if (luminance > 225) warnings.push("VERY_BRIGHT");
  return warnings;
}
