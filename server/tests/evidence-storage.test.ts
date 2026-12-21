import assert from "node:assert/strict";
import test from "node:test";
import { Writable } from "node:stream";
import { createTrustedEvidence, validateEvidenceCredential } from "../src/evidence/storage.ts";
import { attachEvidence, downloadEvidence } from "../src/evidence/workflow.ts";
import { sha256 } from "../src/evidence/image.ts";
import { createLogger } from "../src/utils/logger.ts";

const config = { SUPABASE_URL: "https://kvkucyelmhucimsklnrl.supabase.co", REQUEST_TIMEOUT_MS: 1000 };
const fixtureKey = "sb_secret_" + "test-fixture-only-not-a-real-key";
const actor = "00000000-0000-4000-8000-000000000041";
const complaint = "00000000-0000-4000-8000-000000000042";
const operation = "00000000-0000-4000-8000-000000000043";
const media = "00000000-0000-4000-8000-000000000044";
const path = `${actor}/${complaint}/${operation}.webp`;
const bytes = Buffer.from("fixture derivative bytes");
const hash = sha256(bytes);
const signal = AbortSignal.timeout(1000);
const object = { bucket: "complaint-evidence", path } as const;
const image = {
  bytes, originalHash: hash, processedHash: hash, originalMime: "image/png" as const,
  originalSize: bytes.length, processedSize: bytes.length, originalWidth: 25, originalHeight: 25, width: 25, height: 25,
};

function webp(content: string | Uint8Array, headers: Record<string, string> = {}) {
  return new Response(typeof content === "string" ? content : new Uint8Array(content), {
    headers: { "content-type": "image/webp", ...headers },
  });
}

test("evidence credentials require explicit opt-in, a modern secret and the linked origin", () => {
  assert.equal(validateEvidenceCredential({}), undefined);
  assert.equal(validateEvidenceCredential({ SUPABASE_EVIDENCE_SECRET_KEY: fixtureKey }), undefined);
  for (const value of ["", "sb_publishable_testfixture012345", "ey.fixture.jwt", " " + fixtureKey, fixtureKey + "\n"]) {
    assert.equal(validateEvidenceCredential({ EVIDENCE_STORAGE_ENABLED: "true", SUPABASE_EVIDENCE_SECRET_KEY: value }), undefined);
  }
  assert.equal(validateEvidenceCredential({ EVIDENCE_STORAGE_ENABLED: "true", SUPABASE_EVIDENCE_SECRET_KEY: fixtureKey }), fixtureKey);
  assert.throws(() => createTrustedEvidence({ ...config, SUPABASE_URL: "https://untrusted.example" }, fixtureKey),
    { code: "STORAGE_UNAVAILABLE" });
});

test("adapter rejects unrelated buckets and malformed paths without privileged requests", async () => {
  let requests = 0;
  const trusted = createTrustedEvidence(config, fixtureKey, async () => { requests++; return webp(bytes); });
  for (const candidate of ["../" + path, "/" + path, path.replace(/\//, "%2F"), path.replace(/\.webp$/, ".jpg"),
    path + "\\", path + "\r\n", path + "/more", path.replace(operation, "invalid")]) {
    await assert.rejects(trusted.dependencies.storage.put({ ...object, path: candidate }, bytes, signal),
      { code: "STORAGE_UNAVAILABLE" });
    await assert.rejects(trusted.dependencies.storage.read({ ...object, path: candidate }, bytes.length, signal),
      { code: "STORAGE_UNAVAILABLE" });
  }
  for (const bucket of ["avatars", "resolution-evidence", "other"]) {
    await assert.rejects(trusted.dependencies.storage.read({ ...object, bucket: bucket as typeof object.bucket },
      bytes.length, signal), { code: "STORAGE_UNAVAILABLE" });
  }
  assert.equal(requests, 0);
});

test("probe contacts only the two approved buckets and checks their identity and private policy", async () => {
  const paths = new Set<string>();
  let publicBucket = false;
  const trusted = createTrustedEvidence(config, fixtureKey, async (input, init) => {
    const url = new URL(String(input));
    paths.add(url.pathname);
    assert.equal(url.origin, config.SUPABASE_URL);
    assert.equal(init?.method, "GET");
    assert.equal(init?.redirect, "error");
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("apikey") === fixtureKey, true);
    assert.equal(headers.has("authorization"), false);
    return Response.json({ id: url.pathname.split("/").at(-1), public: publicBucket,
      file_size_limit: 5242880, allowed_mime_types: ["image/jpeg","image/png","image/webp"] });
  });
  assert.equal(await trusted.verifyBuckets(), true);
  assert.deepEqual(paths, new Set(["/storage/v1/bucket/complaint-evidence", "/storage/v1/bucket/additional-evidence"]));
  publicBucket = true;
  assert.equal(await trusted.verifyBuckets(), false);
});

test("trusted flow verifies the exact private bytes before finalize and preserves credential isolation", async () => {
  const observed: string[] = [];
  const trusted = createTrustedEvidence(config, fixtureKey, async (input, init) => {
    const url = new URL(String(input));
    observed.push(url.pathname);
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("apikey") === fixtureKey, true);
    assert.equal(headers.has("authorization"), false);
    assert.equal(init?.redirect, "error");
    if (url.pathname.endsWith("/civic_reserve_evidence")) {
      return Response.json({ operation_id: operation, operation_state: "reserved", bucket: object.bucket, object_path: path });
    }
    if (url.pathname === "/storage/v1/object/complaint-evidence/" + path) {
      assert.equal(init?.method, "POST");
      assert.equal(headers.get("x-upsert"), "false");
      assert.equal(headers.get("content-type"), "image/webp");
      assert.deepEqual(Buffer.from(init?.body as Uint8Array), bytes);
      // Upload may have committed even when the transport did not receive the response.
      throw new Error("simulated lost upload response");
    }
    if (url.pathname === "/storage/v1/object/authenticated/complaint-evidence/" + path) return webp(bytes);
    if (url.pathname.endsWith("/civic_finalize_evidence")) {
      assert.equal(JSON.parse(String(init?.body)).confirmed_hash, hash);
      assert.equal(observed.at(-2), "/storage/v1/object/authenticated/complaint-evidence/" + path);
      return Response.json(media);
    }
    if (url.pathname.endsWith("/civic_resolve_evidence_download")) {
      return Response.json([{ bucket: object.bucket, object_path: path, file_size: bytes.length, processed_hash: hash }]);
    }
    throw new Error("Unexpected privileged operation.");
  });

  const access = { actor, complaint };
  assert.deepEqual(await attachEvidence(trusted.dependencies, access, "isolation-test-key", "initial_report", image, 1000),
    { id: media, replayed: false });
  assert.deepEqual(await downloadEvidence(trusted.dependencies, access, media, 1000), bytes);
  assert.equal(observed.length, 6);
});

test("rejects wrong MIME, size and oversized chunks before returning object data", async () => {
  const responses = [
    webp("toolong"), webp("short"), webp(bytes, { "content-length": "1" }),
    webp(bytes, { "content-type": "image/png" }), new Response(null, { status: 404 }),
  ];
  const trusted = createTrustedEvidence(config, fixtureKey, async () => responses.shift()!);
  for (const limit of [1, bytes.length, bytes.length, bytes.length]) {
    await assert.rejects(trusted.dependencies.storage.read(object, limit, signal), { code: "STORAGE_UNAVAILABLE" });
  }
  assert.equal(await trusted.dependencies.storage.read(object, bytes.length, signal), null);
});

test("a same-sized unexpected object never finalizes and recovery has no delete transport", async () => {
  const seen: string[] = [];
  const trusted = createTrustedEvidence(config, fixtureKey, async (input, init) => {
    const pathname = new URL(String(input)).pathname;
    seen.push(pathname);
    assert.notEqual(init?.method, "DELETE");
    if (pathname.endsWith("/civic_reserve_evidence")) {
      return Response.json({ operation_id: operation, operation_state: "reserved", bucket: object.bucket, object_path: path });
    }
    if (pathname.startsWith("/storage/v1/object/authenticated/")) return webp(Buffer.alloc(bytes.length, 1));
    return new Response(null, { status: 200 });
  });
  await assert.rejects(attachEvidence(trusted.dependencies, { actor, complaint }, "integrity-test-key",
    "initial_report", image, 1000), { code: "EVIDENCE_RECOVERY_PENDING" });
  assert.equal(seen.at(-1), "/rest/v1/rpc/civic_flag_evidence_recovery");
  assert.ok(!seen.some(url => url.endsWith("/civic_finalize_evidence")));
});

test("structured logs redact the dedicated credential at known configuration fields", () => {
  let output = "";
  const logger = createLogger("info", new Writable({ write(chunk, _, done) { output += String(chunk); done(); } }));
  logger.info({ SUPABASE_EVIDENCE_SECRET_KEY: fixtureKey,
    config: { SUPABASE_EVIDENCE_SECRET_KEY: fixtureKey }, req: { headers: { authorization: fixtureKey } } }, "safe");
  assert.equal(output.includes(fixtureKey), false);
  assert.match(output, /safe/);
});
