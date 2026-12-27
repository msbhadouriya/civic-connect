import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { validateConfig } from "../src/config/env.ts";
import { createSupabaseClient } from "../src/config/supabase.ts";
import { maxEvidenceBytes, processEvidence, sha256 } from "../src/evidence/image.ts";
import { inspectEvidenceRecovery } from "../src/evidence/workflow.ts";
import { createEvidenceOperations } from "../src/evidence/operations.ts";
import type { EvidenceDependencies, Reservation } from "../src/evidence/workflow.ts";

const config = validateConfig({ SUPABASE_URL: "https://project.example",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_testfixture012345", LOG_LEVEL: "silent" });
const actor = "00000000-0000-4000-8000-000000000041";
const complaint = "00000000-0000-4000-8000-000000000042";
const media = "00000000-0000-4000-8000-000000000043";
const operation = "00000000-0000-4000-8000-000000000044";
const object = { bucket: "complaint-evidence", path: `${actor}/${complaint}/${operation}.webp` } as const;
const endpoint = `/api/v1/complaints/${complaint}/evidence`;
const jwt = "eyJhbGciOiJIUzI1NiJ9." + Buffer.from(JSON.stringify({
  iss: "https://project.example/auth/v1", sub: actor, aud: "authenticated", role: "authenticated",
  exp: Math.floor(Date.now() / 1000) + 3600,
})).toString("base64url") + ".synthetic";
const key = "evidence-test-fixture-0001";
const photo = await sharp({ create: { width: 48, height: 24, channels: 4,
  background: { r: 40, g: 90, b: 120, alpha: 0.6 } } }).png().toBuffer();
const metadata = { id: media, evidence_type: "initial_report", mime_type: "image/webp", file_size: 10,
  width: 48, height: 24, created_at: "2026-12-06T00:00:00Z" };

function fixture() {
  let stored: Buffer | undefined;
  let state: "new" | "completed" | "recovery" = "new";
  let writes = 0;
  const deps: EvidenceDependencies = {
    operations: {
      async reserve(): Promise<Reservation> {
        if (state === "completed") return { state, media };
        if (state === "recovery") return { state };
        return { state: "reserved", id: operation, object };
      },
      async finalize() { state = "completed"; return media; },
      async flagRecovery() { if (state !== "completed") state = "recovery"; },
      async resolveDownload() { return stored ? { object, size: stored.length, hash: sha256(stored) } : null; },
      async inspectRecovery() { return []; },
    },
    storage: {
      async put(_, bytes) { writes++; stored = bytes; },
      async read() { return stored ?? null; },
    },
  };
  return { deps, written: () => writes, state: () => state };
}

function harness(dependencies?: EvidenceDependencies, status = "active", visible = true, caseStatus = "submitted", role = "citizen") {
  const transport: typeof fetch = async url => {
    const parsed = new URL(String(url));
    if (parsed.pathname.endsWith("/rpc/civic_admin_media_owner")) return Response.json(visible ? actor : null);
    if (parsed.pathname.endsWith("/complaints")) return Response.json(visible ? [{ id: complaint, status: caseStatus }] : []);
    assert.equal(parsed.searchParams.get("complaint_id"), "eq." + complaint);
    assert.doesNotMatch(parsed.searchParams.get("select") ?? "", /storage_path|uploaded_by|original_hash/);
    return Response.json(visible ? [metadata] : []);
  };
  return request(createApp(config, { evidence: dependencies, auth: {
    verify: async () => ({ id: actor, email: "fixture@example.invalid", email_confirmed_at: "2026-12-06T00:00:00Z" }),
    getProfile: async () => ({ id: actor, role, account_status: status }),
    createClient: supplied => createSupabaseClient(config, async () => supplied, transport),
  } }));
}
test("evidence readiness requires authentication and exposes only adapter availability", async () => {
  const path = "/api/v1/evidence/status";
  await harness().get(path).expect(401);
  for (const dependencies of [undefined, fixture().deps]) {
    const result = await harness(dependencies).get(path).set("Authorization", "Bearer " + jwt).expect(200);
    assert.deepEqual(result.body.data, { available: Boolean(dependencies) });
    assert.match(result.headers["cache-control"], /no-store/);
  }
});
test("admin evidence requires an active admin and a matching complaint photo", async () => {
  const { deps } = fixture();
  await upload(harness(deps)).expect(201);
  const path = "/api/v1/admin/complaints/" + complaint + "/evidence/" + media + "/download";
  for (const [role,status,visible,code] of [
    ["citizen","active",true,403], ["admin","disabled",true,403],
    ["admin","active",false,404], ["admin","active",true,200],
  ] as const) {
    const result = await harness(deps,status,visible,"submitted",role).get(path).set("Authorization","Bearer "+jwt).expect(code);
    if (code === 200) assert.equal(result.headers["content-type"],"image/webp");
  }
});
function upload(http: ReturnType<typeof harness>, bytes = photo, mime = "image/png") {
  return http.post(endpoint).set("Authorization", "Bearer " + jwt).set("Idempotency-Key", key)
    .attach("file", bytes, { filename: "untrusted.filename", contentType: mime });
}

test("native Sharp re-encodes JPEG, PNG, and WebP, bounds dimensions and preserves transparency", async () => {
  const jpeg = await sharp({ create: { width: 2400, height: 1200, channels: 3,
    background: "red" } }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
  const first = await processEvidence(jpeg, "image/jpeg");
  const decoded = await sharp(first.bytes).metadata();
  assert.equal(decoded.format, "webp");
  assert.equal(decoded.width, 960);
  assert.equal(decoded.height, 1920);
  assert.equal(decoded.exif, undefined);
  assert.equal(decoded.orientation, undefined);
  assert.equal(first.originalHash, sha256(jpeg));
  assert.equal(first.processedHash, sha256(first.bytes));
  const png = await processEvidence(photo, "image/png");
  assert.equal((await sharp(png.bytes).metadata()).hasAlpha, true);
  const webp = await processEvidence(png.bytes, "image/webp");
  assert.equal(webp.width, 48);
});

test("native processing rejects MIME mismatch, unsupported containers, corrupt bytes and excess pixels", async () => {
  for (const [bytes, mime, code] of [
    [photo, "image/jpeg", "UNSUPPORTED_MEDIA_TYPE"],
    [Buffer.from("%PDF-synthetic"), "image/png", "UNSUPPORTED_MEDIA_TYPE"],
    [photo.subarray(0, 14), "image/png", "INVALID_IMAGE"],
    [Buffer.alloc(maxEvidenceBytes + 1), "image/png", "FILE_TOO_LARGE"],
  ] as const) await assert.rejects(processEvidence(bytes, mime), { code });
  const huge = await sharp({ create: { width: 5010, height: 5010, channels: 3, background: "black" } }).png().toBuffer();
  await assert.rejects(processEvidence(huge, "image/png"), { code: "IMAGE_DIMENSIONS_EXCEEDED" });
  const frames = Buffer.concat([Buffer.alloc(16 * 16 * 3, 0), Buffer.alloc(16 * 16 * 3, 255)]);
  const animated = await sharp(frames, { raw: { width: 16, height: 32, pageHeight: 16, channels: 3 } })
    .webp({ delay: [50, 50] }).toBuffer();
  assert.equal((await sharp(animated).metadata()).pages, 2);
  await assert.rejects(processEvidence(animated, "image/webp"), { code: "INVALID_IMAGE" });
});

test("authenticated multipart creation and replay write one injected object and download hash-checked bytes", async () => {
  const f = fixture();
  const http = harness(f.deps);
  const first = await upload(http).expect(201);
  assert.equal(first.headers.location, endpoint + "/" + media);
  assert.deepEqual(first.body.data, { id: media, replayed: false });
  const replay = await upload(http).expect(200);
  assert.deepEqual(replay.body.data, { id: media, replayed: true });
  assert.equal(f.written(), 1);
  const download = await http.get(endpoint + "/" + media + "/download").set("Authorization", "Bearer " + jwt).expect(200);
  assert.equal(download.headers["content-type"], "image/webp");
  assert.equal(download.headers["cache-control"], "private, no-store");
  assert.match(download.headers["content-disposition"], /attachment/);
  f.deps.storage.read = async () => Buffer.from("corrupt");
  await http.get(endpoint + "/" + media + "/download").set("Authorization", "Bearer " + jwt).expect(503);
});

test("multipart limits reject auxiliary fields, multiple and oversized files before any reservation", async () => {
  const f = fixture();
  const http = harness(f.deps);
  const post = () => http.post(endpoint).set("Authorization", "Bearer " + jwt).set("Idempotency-Key", key);
  await post().field("evidence_type", "initial_report").expect(400);
  await post().field("bucket", "avatars").attach("file", photo).expect(400);
  await post().attach("other", photo).expect(400);
  await upload(http).attach("file", photo).expect(400);
  await upload(http, Buffer.alloc(maxEvidenceBytes + 1)).expect(413);
  await post().type("json").send({ file: "unexpected" }).expect(415);
  assert.equal(f.written(), 0);
});

test("read authorization is RLS scoped and writes fail closed without trusted adapter", async () => {
  const http = harness();
  await http.get(endpoint).expect(401);
  const allowed = await http.get(endpoint).set("Authorization", "Bearer " + jwt).expect(200);
  assert.deepEqual(allowed.body.data, [metadata]);
  await http.get(endpoint + "/" + media).set("Authorization", "Bearer " + jwt).expect(200);
  await http.get(endpoint + "/" + media + "/download").set("Authorization", "Bearer " + jwt).expect(503);
  await upload(http).expect(503);
  await upload(harness(undefined, "suspended")).expect(403);
  await upload(harness(undefined, "active", false)).expect(404);
  await upload(harness(undefined, "active", true, "resolved")).expect(409);
  await harness(undefined, "active", false).get(endpoint + "/" + media)
    .set("Authorization", "Bearer " + jwt).expect(404);
  await http.delete(endpoint + "/" + media).set("Authorization", "Bearer " + jwt).expect(404);
});

test("ambiguous Storage or finalization failures preserve objects and mark recovery", async () => {
  for (const stage of ["Storage", "database"]) {
    const f = fixture();
    if (stage === "Storage") f.deps.storage.put = async () => { throw Error("private object path"); };
    else f.deps.operations.finalize = async () => { throw Error("private database detail"); };
    const response = await upload(harness(f.deps)).expect(503);
    assert.equal(response.body.error.code, "EVIDENCE_RECOVERY_PENDING");
    assert.doesNotMatch(JSON.stringify(response.body), /private/);
    assert.equal(f.state(), "recovery");
    const retry = await upload(harness(f.deps)).expect(409);
    assert.equal(retry.body.error.code, "EVIDENCE_RECOVERY_PENDING");
  }
});

test("busy reservation and unsafe destination cannot write to injected Storage", async () => {
  const f = fixture();
  f.deps.operations.reserve = async () => ({ state: "pending" });
  const busy = await upload(harness(f.deps)).expect(409);
  assert.equal(busy.body.error.code, "EVIDENCE_OPERATION_IN_PROGRESS");
  f.deps.operations.reserve = async () => ({ state:"reserved", id:operation, object: { ...object, path: "../unsafe" } });
  await upload(harness(f.deps)).expect(503);
  assert.equal(f.written(), 0);
  f.deps.operations.inspectRecovery = async limit => { assert.equal(limit, 100); return []; };
  assert.deepEqual(await inspectEvidenceRecovery(f.deps.operations, 500), []);
});

test("trusted database adapter maps reservation provenance and safe conflict errors using injected transport", async () => {
  const access = { actor, complaint };
  const { bytes: _bytes, ...image } = await processEvidence(photo, "image/png");
  let attempts = 0;
  const client = createSupabaseClient(config, undefined, async (url, init) => {
    assert.match(String(url), /\/rpc\/civic_reserve_evidence$/);
    const args = JSON.parse(String(init?.body));
    assert.equal(args.actor_id, actor);
    assert.equal(args.case_id, complaint);
    assert.equal(args.derivative_size, image.processedSize);
    assert.equal(args.source_hash, image.originalHash);
    if (attempts++ > 0) return Response.json({ code: "CE410", message: "private" }, { status: 400 });
    return Response.json({ operation_id: operation, operation_state: "reserved", bucket: object.bucket,
      object_path: object.path, media: null });
  });
  const operations = createEvidenceOperations(client, 1000);
  assert.deepEqual(await operations.reserve(access,key,"initial_report",image), { state: "reserved", id: operation, object });
  await assert.rejects(operations.reserve(access,key,"initial_report",image), { code: "IDEMPOTENCY_CONFLICT" });
});
