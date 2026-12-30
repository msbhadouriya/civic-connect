import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { validateConfig } from "../src/config/env.ts";
import { createSupabaseClient } from "../src/config/supabase.ts";
import { aiService } from "../src/ai/service.ts";
import { geminiProvider, ProviderFailure } from "../src/ai/provider.ts";
import type { AiProvider } from "../src/ai/provider.ts";

const actor = "00000000-0000-4000-8000-000000000037";
const category = "00000000-0000-4000-8000-000000000039";
const candidate = "00000000-0000-4000-8000-000000000040";
const config = validateConfig({
  SUPABASE_URL: "https://test.example", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_syntheticfixture0123456",
  LOG_LEVEL: "silent", AI_ENABLED: "true",
});
const prefix = "/api/v1";
const endpoint = prefix + "/ai/analyze-image";
const claims = { sub: actor, iss: "https://test.example/auth/v1", aud: "authenticated", role: "authenticated",
  exp: Math.floor(Date.now() / 1000) + 3600 };
const token = "Bearer x." + Buffer.from(JSON.stringify(claims)).toString("base64url") + ".fixture";
const input = { image: Buffer.from("synthetic"), categories: [{ id: category, name: "Roads" }] };
const advisory = {
  issueDetected: true, observations: ["Visible damaged road surface"], issueSummary: "Possible surface damage",
  titleSuggestion: "Possible pothole", descriptionSuggestion: "A depression is visible.", categoryId: category,
  severitySuggestion: "MODERATE",
  qualityAssessment: { status: "ACCEPTABLE", warnings: [] },
  authenticityAssessment: { status: "INCONCLUSIVE", visualIndicators: [] },
};
const fixture = () => sharp({ create: { width: 64, height: 64, channels: 3, background: "#111111" } })
  .withMetadata({ exif: { IFD0: { Copyright: "Synthetic metadata marker" } } }).png().toBuffer();

function app(provider?: AiProvider, account_status = "active", db?: typeof fetch, enabled = true, overrides: Partial<typeof config> = {}) {
  return request(createApp({ ...config, AI_ENABLED: enabled, ...overrides }, { aiProvider: provider, auth: {
    verify: async () => ({ id: actor, email: "fixture@example.invalid", email_confirmed_at: "2026-12-01T00:00:00Z" }),
    getProfile: async () => ({ id: actor, role: "citizen", account_status }),
    createClient: supplied => createSupabaseClient(config, async () => supplied,
      db ?? (async url => Response.json(String(url).includes("civic_own_photo") ? null : [{ id: category, name: "Roads" }]))),
  } }));
}

test("a completed photo owned by this citizen stops before Gemini", async () => {
  let calls = 0;
  const http = app(async () => { calls++; return advisory; }, "active", async url => {
    assert.match(String(url), /civic_own_photo/);
    return Response.json(category);
  });
  const result = await http.post(endpoint).set("Authorization", token).field("consent", "true")
    .attach("file", await fixture(), { filename: "repeat.png", contentType: "image/png" }).expect(200);
  assert.deepEqual(result.body.data, { existingComplaintId: category });
  assert.equal(calls, 0);
});

test("AI status is protected and a missing or disabled provider leaves manual fallback available", async () => {
  await app().get(prefix + "/ai/status").expect(401);
  const missing = await app().get(prefix + "/ai/status").set("Authorization", token).expect(200);
  assert.deepEqual(missing.body.data, { status: "CONFIGURATION_REQUIRED", manualFallbackAvailable: true });
  const disabled = await app(undefined, "active", undefined, false).get(prefix + "/ai/status").set("Authorization", token).expect(200);
  assert.equal(disabled.body.data.status, "DISABLED");
  await app().post(endpoint).set("Authorization", token).field("consent", "true").expect(503);
});

test("only authorized, validated, metadata-stripped photos reach the provider", async () => {
  let calls = 0;
  const provider: AiProvider = async ({ image, categories }) => {
    calls++;
    const info = await sharp(image).metadata();
    assert.equal(info.format, "webp");
    assert.equal(info.exif, undefined);
    assert.deepEqual(categories, input.categories);
    return advisory;
  };
  const bytes = await fixture();
  const send = (http: ReturnType<typeof app>) => http.post(endpoint).set("Authorization", token)
    .attach("file", bytes, { filename: "photo.png", contentType: "image/png" });
  await send(app(provider, "disabled")).field("consent", "true").expect(403);
  await send(app(provider)).expect(400);
  await send(app(provider)).field("consent", "true").field("url", "https://test.example/photo").expect(400);
  await app(provider).post(endpoint).set("Authorization", token).field("consent", "true")
    .attach("file", bytes, { filename: "photo.jpg", contentType: "image/jpeg" }).expect(415);
  assert.equal(calls, 0);
  const response = await send(app(provider)).field("consent", "true").field("description", "Kept out of provider payload").expect(200);
  assert.equal(calls, 1);
  assert.deepEqual(response.body.data.categorySuggestion, input.categories[0]);
  assert.match(response.body.data.photoHash, /^[a-f0-9]{64}$/);
  assert.deepEqual(response.body.data.qualityAssessment.warnings, ["LOW_RESOLUTION", "VERY_DARK"]);
  assert.equal(response.body.data.authenticityVerified, false);
  assert.equal(response.body.data.requiresReview, true);
});

test("hosted automatic analysis requires independent approval and ignores local opt-in", async () => {
  const provider: AiProvider = async () => advisory;
  const settings = { AI_LOCAL_AUTOMATIC_ANALYSIS: true, AI_DATA_HANDLING_APPROVED: true };
  const local = app(provider, "active", undefined, true, { ...settings, NODE_ENV: "development" });
  const production = app(provider, "active", undefined, true, { ...settings, NODE_ENV: "production" });
  const bytes = await fixture();
  const send = (http: ReturnType<typeof app>) => http.post(endpoint).set("Authorization", token)
    .attach("file", bytes, { filename: "photo.png", contentType: "image/png" });
  const state = await local.get(prefix + "/ai/status").set("Authorization", token).expect(200);
  assert.equal(state.body.data.automaticAnalysis, true);
  await send(local).expect(200);
  await send(production).expect(400);
  const hosted = { NODE_ENV: "production" as const, AI_PRODUCTION_AUTOMATIC_ANALYSIS: true };
  await send(app(provider, "active", undefined, true, hosted)).expect(400);
  const approved = app(provider, "active", undefined, true, { ...hosted, AI_DATA_HANDLING_APPROVED: true });
  const status = await approved.get(prefix + "/ai/status").set("Authorization", token).expect(200);
  assert.equal(status.body.data.automaticAnalysis, true);
  await send(approved).expect(200);
});

test("unknown categories, unrelated images and malformed output fail safely", async () => {
  const unrelated = aiService(config, async () => ({ ...advisory, issueDetected: false }));
  assert.equal((await unrelated.analyze(actor, input, new AbortController().signal)).descriptionSuggestion, null);
  const unknown = aiService(config, async () => ({ ...advisory, categoryId: candidate }));
  assert.equal((await unknown.analyze(actor, input, new AbortController().signal)).categorySuggestion, null);
  const invalid = aiService(config, async () => ({ ...advisory, identity: "private provider text" }));
  await assert.rejects(invalid.analyze(actor, input, new AbortController().signal), { code: "AI_UNAVAILABLE" });
});

test("bounded retries, deadline, concurrency, and provider quota remain separate", async () => {
  let attempts = 0;
  const retrying = aiService(config, async () => {
    if (++attempts === 1) throw new ProviderFailure("transient");
    return advisory;
  });
  const release = retrying.start(actor);
  await retrying.analyze(actor, input, new AbortController().signal);
  assert.equal(attempts, 2);
  const releaseOther = retrying.start(candidate);
  assert.throws(() => retrying.start(actor), { code: "AI_LIMIT_REACHED" });
  release();
  releaseOther();
  const deadline = aiService({ ...config, AI_REQUEST_TIMEOUT_MS: 100 }, () => new Promise(() => {}));
  const ref = setTimeout(() => {}, 500);
  try {
    await assert.rejects(deadline.analyze(actor, input, new AbortController().signal), { code: "AI_UNAVAILABLE" });
  } finally { clearTimeout(ref); }
  let quotaCalls = 0;
  const quota = aiService(config, async () => { quotaCalls++; throw new ProviderFailure("quota"); });
  await assert.rejects(quota.analyze(actor, input, new AbortController().signal), { code: "AI_LIMIT_REACHED" });
  assert.equal(quotaCalls, 1);
  assert.equal(quota.status(), "QUOTA_EXCEEDED");
  assert.ok(quota.retryAfterSeconds() > 0 && quota.retryAfterSeconds() <= 60);
  assert.equal(aiService(config).retryAfterSeconds(), 0);
});

test("duplicate assessment caps public candidates and performs no image or provider access", async () => {
  const http = app(undefined, "active", async (url, request) => {
    assert.match(String(url), /civic_geo_public_candidates$/);
    assert.deepEqual(JSON.parse(String(request?.body)), { case_id: candidate });
    return Response.json(Array.from({ length: 5 }, () => ({
      public_id: candidate, assessment: "POTENTIAL_MATCHES", storage_path: "private",
    })));
  });
  const response = await http.get(prefix + "/complaints/" + candidate + "/ai-duplicate-assessment")
    .set("Authorization", token).expect(200);
  assert.equal(response.body.data.status, "VISUAL_COMPARISON_UNAVAILABLE");
  assert.equal(response.body.data.candidates.length, 3);
  assert.doesNotMatch(JSON.stringify(response.body), /storage_path|private/);
});

test("Gemini SDK sends a schema and sanitized image only to the fixed provider origin", async t => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (request: Request | URL | string, init?: RequestInit) => {
    calls++;
    const url = new URL(request instanceof Request ? request.url : String(request));
    assert.equal(url.origin, "https://generativelanguage.googleapis.com");
    assert.equal(url.pathname, "/v1beta/models/gemini-synthetic:generateContent");
    assert.equal(url.searchParams.has("key"), false);
    const body = JSON.parse(request instanceof Request ? await request.text() : String(init?.body));
    assert.equal(body.generationConfig.responseMimeType, "application/json");
    assert.equal(body.generationConfig.responseJsonSchema.type, "object");
    assert.equal(body.contents[0].parts[1].inlineData.mimeType, "image/webp");
    assert.equal(body.contents[0].parts[1].inlineData.data, input.image.toString("base64"));
    return Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(advisory) }] } }] });
  });
  const provider = geminiProvider({ ...config, AI_DATA_HANDLING_APPROVED: true,
    GEMINI_MODEL: "gemini-synthetic", GEMINI_API_KEY: "synthetic-test-credential" });
  assert.ok(provider);
  assert.deepEqual(await provider(input, new AbortController().signal), advisory);
  assert.equal(calls, 1);
});
