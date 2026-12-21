import sharp from "sharp";
import { loadConfig } from "../config/env.ts";
import { processEvidence } from "../evidence/image.ts";
import { geminiProvider, ProviderFailure } from "./provider.ts";
import { aiService } from "./service.ts";
import { deterministicWarnings } from "./quality.ts";

const road = '<rect width="480" height="320" fill="#575958"/><path d="M82 0L175 150L480 158M175 150L97 320" stroke="#c2c2bb" fill="none"/><ellipse cx="260" cy="207" rx="67" ry="31" fill="#242321"/><path d="M0 300L480 290" stroke="#c9aa51" stroke-width="6"/>';
const fixtures = {
  connectivity: '<rect width="480" height="320" fill="#808080"/>',
  road,
  sanitation: '<rect width="480" height="320" fill="#cbc6b8"/><rect y="185" width="480" height="135" fill="#74736c"/><path d="M95 253l44-61 38 21 38-43 28 87zM235 266l30-57 34 15 31-48 46 82z" fill="#242627"/><path d="M138 260l38-10 24 31zM299 258l29-17 17 31z" fill="#ddccb0"/>',
  "non-civic": '<rect width="480" height="320" fill="#bbaaca"/><circle cx="240" cy="150" r="54" fill="#e1ec68"/><rect x="170" y="231" width="140" height="18" fill="#495886"/>',
  "low-quality": road + '<rect width="480" height="320" fill="black" opacity=".94"/>',
  recapture: '<rect width="480" height="320" fill="#ddd"/><rect x="78" y="47" width="324" height="226" rx="12" fill="#222"/><g transform="translate(94 64) scale(.61)">' + road + '</g><path d="M99 235L390 73" stroke="white" stroke-opacity=".35" stroke-width="24"/>',
};

async function main() {
  const args = process.argv.slice(2);
  const prepare = args[0] === "--prepare";
  const names = prepare ? args.slice(1) : args;
  const name = names[0] ?? "connectivity";
  if (names.length > 1 || !Object.hasOwn(fixtures, name)) throw new Error("Unknown synthetic fixture");
  const config = loadConfig();
  let metadata: object = {};
  const provider = prepare ? undefined : geminiProvider(config, { report: result => { metadata = result; } });
  if (!prepare && !provider) {
    console.log("Gemini probe deferred. Live-test opt-in, data-handling approval, a model and a server key are required.");
    process.exitCode = 2;
    return;
  }
  const start = performance.now();
  const drawing = fixtures[name as keyof typeof fixtures];
  const raw = await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="480" height="320">' + drawing + '</svg>')).png().toBuffer();
  const image = await processEvidence(raw, "image/png");
  const warnings = await deterministicWarnings(image);
  const info = await sharp(image.bytes).metadata();
  if (info.exif || info.xmp || info.iptc || info.format !== "webp") throw new Error("Fixture preprocessing check failed");
  if (!provider) {
    console.log(JSON.stringify({ fixture: name, prepared: true, inputBytes: raw.length,
      processedBytes: image.bytes.length, width: image.width, height: image.height, warnings }));
    return;
  }
  const providerStart = performance.now();
  const service = aiService(config, async (input, signal) => {
    try { return await provider(input, signal); }
    catch (error) {
      console.error(JSON.stringify({ fixture: name, providerError: error instanceof ProviderFailure ? error.kind : "unknown" }));
      // A one-shot command spends at most one attempt, including transient failures.
      throw new ProviderFailure("permanent");
    }
  });
  const advisory = await service.analyze("synthetic-verification", { image: image.bytes, categories: [] }, new AbortController().signal);
  console.log(JSON.stringify({
    fixture: name, provenance: "locally generated synthetic drawing", configuredModel: config.GEMINI_MODEL,
    inputBytes: raw.length, processedBytes: image.bytes.length, width: image.width, height: image.height,
    preprocessingMs: Math.round(providerStart - start), providerMs: Math.round(performance.now() - providerStart),
    totalMs: Math.round(performance.now() - start), structuredResponseValid: true, warnings, metadata, advisory,
  }));
}

void main().catch(() => {
  console.error("Gemini verification failed. Check the sanitized result, account allowance and local configuration.");
  process.exitCode = 1;
});
