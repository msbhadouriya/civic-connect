import assert from "node:assert/strict";
import test from "node:test";
import { Writable } from "node:stream";
import express from "express";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { authenticate } from "../src/auth/authenticate.ts";
import type { AuthDependencies } from "../src/auth/authenticate.ts";
import { requireAdmin, requireCitizenMutation, requireCitizenRead, requireOwnedResource } from "../src/auth/policies.ts";
import { makeVerifier } from "../src/auth/provider.ts";
import { readBearer } from "../src/auth/token.ts";
import { createSupabaseClient } from "../src/config/supabase.ts";
import { validateConfig } from "../src/config/env.ts";
import { errorHandler } from "../src/middleware/errors.ts";
import { requestContext } from "../src/middleware/request-context.ts";
import { createLogger } from "../src/utils/logger.ts";

const env = {
  SUPABASE_URL: "https://project.example",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_testfixture012345",
  LOG_LEVEL: "silent",
};
const config = validateConfig(env);
const a = "00000000-0000-4000-8000-000000000032";
const b = "00000000-0000-4000-8000-000000000033";
const issuer = config.SUPABASE_URL + "/auth/v1";
const path = "/api/v1/auth/me";
const email = "fixture@example.invalid";

// Synthetic token for injected tests only. This value cannot pass real Supabase verification.
function fixture(id = a, overrides: Record<string, unknown> = {}) {
  const base64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return [
    base64({ alg: "HS256", typ: "JWT" }),
    base64({ sub: id, aud: "authenticated", role: "authenticated", iss: issuer,
      exp: Math.floor(Date.now() / 1000) + 60, ...overrides }),
    "mock_signature",
  ].join(".");
}

const verified = (id = a) => ({
  id, email, email_confirmed_at: "2026-12-06T12:00:00Z",
  user_metadata: { role: "admin", account_status: "active", id: b },
});
const citizen = (id = a) => ({ id, role: "citizen", account_status: "active" });
const baseline: AuthDependencies = {
  verify: async () => verified(),
  getProfile: async () => citizen(),
};
const api = (auth: AuthDependencies = baseline) => request(createApp(config, { auth }));

function assertProtectedError(response: request.Response, status: number, code: string) {
  assert.equal(response.status, status);
  assert.equal(response.body.error.code, code);
  assert.equal(response.body.requestId, response.headers["x-request-id"]);
  assert.equal(response.headers["cache-control"], "no-store");
  if (status === 401) assert.match(response.headers["www-authenticate"], /^Bearer /);
}

test("local Bearer validation rejects missing, malformed, ambiguous and oversized values before verification", async () => {
  let calls = 0;
  const http = api({ verify: async () => { calls++; return verified(); } });
  assertProtectedError(await http.get(path), 401, "AUTH_REQUIRED");
  assertProtectedError(await http.get(path + "?access_token=" + fixture()), 401, "AUTH_REQUIRED");
  for (const value of ["", "Basic YWJj", "Bearer", "Bearer ", "Bearer one two",
    "Bearer " + fixture() + ", Bearer " + fixture(), "Bearer " + "a".repeat(8300)]) {
    assertProtectedError(await http.get(path).set("Authorization", value), 401, "INVALID_AUTHORIZATION_HEADER");
  }
  assert.throws(() => readBearer({ headersDistinct: { authorization: ["Bearer " + fixture(), "Bearer " + fixture(b)] } }),
    { code: "INVALID_AUTHORIZATION_HEADER" });
  assertProtectedError(await http.get(path).set("Authorization", "Bearer opaque_refresh_token"), 401, "INVALID_ACCESS_TOKEN");
  assert.equal(calls, 0);
});

test("simulated provider success produces only minimal canonical account data and ignores overrides", async () => {
  const token = fixture();
  const response = await api().get(path + "?owner_id=" + b + "&role=admin").set("X-User-ID", b)
    .set("X-Role", "admin").set("Authorization", "bEaReR " + token).expect(200);
  assert.deepEqual(response.body, { success: true, data: { user: {
    id: a, emailVerified: true, role: "citizen", accountStatus: "active",
  } }, requestId: response.headers["x-request-id"] });
  assert.equal(response.headers["cache-control"], "no-store");
  assert.doesNotMatch(JSON.stringify(response.body), /mock_signature|example.invalid|user_metadata|refresh_token/);
  const bodyOverride = await api().get(path).set("Authorization", "Bearer " + token)
    .send({ id: b, role: "admin", accountStatus: "active" }).expect(200);
  assert.equal(bodyOverride.body.data.user.id, a);
  assert.equal(bodyOverride.body.data.user.role, "citizen");
});

test("post-verification assertions enforce issuer, audience, subject, role and expiry", async () => {
  for (const [claims, code] of [
    [{ iss: "https://other.example/auth/v1" }, "INVALID_ACCESS_TOKEN"],
    [{ aud: "anon" }, "INVALID_ACCESS_TOKEN"],
    [{ sub: b }, "INVALID_ACCESS_TOKEN"],
    [{ role: "service_role" }, "INVALID_ACCESS_TOKEN"],
    [{ exp: 1 }, "TOKEN_EXPIRED"],
  ] as const) {
    assertProtectedError(await api().get(path).set("Authorization", "Bearer " + fixture(a, claims)), 401, code);
  }
});

test("missing provider identity, invalid subject and unverified email fail closed", async () => {
  for (const [user, status, code] of [
    [null, 503, "AUTH_SERVICE_UNAVAILABLE"],
    [{ id: "invalid" }, 401, "INVALID_ACCESS_TOKEN"],
    [{ ...verified(), email_confirmed_at: null }, 403, "EMAIL_NOT_VERIFIED"],
    [{ id: a, email, user_metadata: { email_verified: true } }, 403, "EMAIL_NOT_VERIFIED"],
    [{ ...verified(), banned_until: "2099-12-01T12:00:00Z" }, 403, "ACCOUNT_RESTRICTED"],
  ] as const) {
    const http = api({ ...baseline, verify: async () => user });
    assertProtectedError(await http.get(path).set("Authorization", "Bearer " + fixture()), status, code);
  }
});

test("SDK verifier sends the exact Bearer and maps simulated upstream rejection, expiry and rate limiting", async () => {
  for (const [status, providerCode, expected, code] of [
    [401, "bad_jwt", 401, "INVALID_ACCESS_TOKEN"],
    [403, "session_expired", 401, "TOKEN_EXPIRED"],
    [403, "email_not_confirmed", 403, "EMAIL_NOT_VERIFIED"],
    [429, "over_request_rate_limit", 503, "AUTH_SERVICE_UNAVAILABLE"],
    [500, "unexpected_failure", 503, "AUTH_SERVICE_UNAVAILABLE"],
  ] as const) {
    let checked = false;
    const token = fixture();
    const verify = makeVerifier(config, async (url, init) => {
      assert.equal(String(url), issuer + "/user");
      assert.equal(new Headers(init?.headers).get("authorization"), "Bearer " + token);
      assert.equal(init?.redirect, "error");
      checked = true;
      return Response.json({ code: providerCode, msg: "private upstream details" },
        { status, headers: { "X-Supabase-Api-Version": "2024-01-01" } });
    });
    const response = await api({ verify }).get(path).set("Authorization", "Bearer " + token);
    assertProtectedError(response, expected, code);
    assert.equal(checked, true);
    assert.doesNotMatch(JSON.stringify(response.body), /private upstream details|mock_signature/);
  }
});

test("network, unexpected SDK response and bounded provider or profile timeouts use safe 503 codes", async () => {
  const cases = [
    [{ verify: async () => { throw Error("private network error"); } }, "AUTH_SERVICE_UNAVAILABLE"],
    [{ verify: makeVerifier(config, async () => Response.json({ malformed: true })) }, "AUTH_SERVICE_UNAVAILABLE"],
    [{ verify: () => new Promise(() => {}) }, "AUTH_SERVICE_UNAVAILABLE"],
    [{ ...baseline, getProfile: () => new Promise(() => {}) }, "AUTHORIZATION_SERVICE_UNAVAILABLE"],
  ] as const;
  for (const [auth, code] of cases) {
    const response = await request(createApp({ ...config, AUTH_VERIFY_TIMEOUT_MS: 50 }, { auth }))
      .get(path).set("Authorization", "Bearer " + fixture()).timeout(1500);
    assertProtectedError(response, 503, code);
  }
});

test("profile role, account status and ID are read from the trusted row and fail closed", async () => {
  for (const value of [null, citizen(b), { ...citizen(), role: "officer" }, { ...citizen(), account_status: "unknown" }]) {
    const response = await api({ ...baseline, getProfile: async () => value }).get(path)
      .set("Authorization", "Bearer " + fixture());
    assertProtectedError(response, 403, "PROFILE_NOT_AVAILABLE");
  }
  for (const status of ["suspended", "disabled"]) {
    const response = await api({ ...baseline, getProfile: async () => ({ ...citizen(), account_status: status }) })
      .get(path).set("X-Account-Status", "active").set("Authorization", "Bearer " + fixture()).expect(200);
    assert.equal(response.body.data.user.accountStatus, status);
  }
  const admin = await api({ ...baseline, getProfile: async () => ({ ...citizen(), role: "admin" }) })
    .get(path).set("Authorization", "Bearer " + fixture()).expect(200);
  assert.equal(admin.body.data.user.role, "admin");
});

test("real SDK profile wire path handles simulated database permission denial and outage", async () => {
  for (const [status, databaseCode, expected, code] of [
    [403, "42501", 403, "PROFILE_NOT_AVAILABLE"],
    [503, "08006", 503, "AUTHORIZATION_SERVICE_UNAVAILABLE"],
  ] as const) {
    const client = createSupabaseClient(config, async () => fixture(), async () =>
      Response.json({ code: databaseCode, message: "private database detail" }, { status }));
    const response = await api({ verify: baseline.verify, createClient: () => client })
      .get(path).set("Authorization", "Bearer " + fixture());
    assertProtectedError(response, expected, code);
    assert.doesNotMatch(JSON.stringify(response.body), /private database detail/);
  }
});

test("simulated policies enforce separate active, citizen, admin and trusted ownership checks", async () => {
  const logger = createLogger("silent");
  for (const [role, account, read, mutate, admin] of [
    ["citizen", "active", 200, 200, 403],
    ["citizen", "suspended", 200, 403, 403],
    ["admin", "active", 403, 403, 200],
    ["admin", "disabled", 403, 403, 403],
  ] as const) {
    const guard = authenticate(config, logger, {
      ...baseline, getProfile: async () => ({ ...citizen(), role, account_status: account }),
    });
    const app = express().use(requestContext(logger));
    app.get("/read", guard, requireCitizenRead, (_req, res) => { res.sendStatus(200); });
    app.get("/mutate", guard, requireCitizenMutation, (_req, res) => { res.sendStatus(200); });
    app.get("/admin", guard, requireAdmin, (_req, res) => { res.sendStatus(200); });
    app.get("/own/:id", guard, requireCitizenMutation, (req, res) => {
      const records: Record<string, { ownerId: unknown }> = {
        own: { ownerId: a }, other: { ownerId: b }, invalid: { ownerId: "not-a-uuid" }, missing: { ownerId: null },
      };
      const id = req.params.id;
      requireOwnedResource(req, typeof id === "string" && Object.hasOwn(records, id) ? records[id] : null);
      res.sendStatus(200);
    });
    app.get("/missing-context", requireCitizenRead);
    app.use(errorHandler(logger));
    const http = request(app);
    for (const [route, status] of [["/read", read], ["/mutate", mutate], ["/admin", admin]] as const) {
      await http.get(route).set("Authorization", "Bearer " + fixture()).expect(status);
    }
    await http.get("/missing-context").expect(401);
    await http.get("/own/own").set("Authorization", "Bearer " + fixture()).expect(mutate);
    if (mutate === 200) for (const key of ["other", "invalid", "missing", "absent", "rls-withheld"]) {
      await http.get("/own/" + key + "?ownerId=" + a).set("Authorization", "Bearer " + fixture()).expect(404);
    }
  }
});

test("concurrent SDK-backed profile requests isolate credentials and anonymous clients", async () => {
  const tokens = new Map([[a, fixture(a)], [b, fixture(b)]]);
  const transport: typeof fetch = async (url, init) => {
    const filter = new URL(String(url)).searchParams.get("id")?.slice(3);
    assert.ok(filter === a || filter === b);
    await new Promise(resolve => setTimeout(resolve, filter === a ? 20 : 1));
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("authorization"), "Bearer " + tokens.get(filter));
    assert.equal(headers.get("apikey"), config.SUPABASE_PUBLISHABLE_KEY);
    assert.equal(init?.redirect, "error");
    return Response.json(citizen(filter));
  };
  const http = api({
    verify: async (token) => token === tokens.get(a) ? verified(a) : verified(b),
    createClient: token => createSupabaseClient(config, async () => token, transport),
  });
  const responses = await Promise.all([a, b].map(id =>
    http.get(path).set("Authorization", "Bearer " + tokens.get(id)).expect(200)));
  assert.deepEqual(responses.map(response => response.body.data.user.id), [a, b]);
  await http.get(path).expect(401);

  for (const token of [tokens.get(a), tokens.get(b), undefined]) {
    const client = createSupabaseClient(config, token ? async () => token : undefined, async (_url, init) => {
      assert.equal(new Headers(init?.headers).get("Authorization"),
        "Bearer " + (token ?? config.SUPABASE_PUBLISHABLE_KEY));
      return Response.json([]);
    });
    assert.equal((await client.from("profiles").select("id")).error, null);
  }
});

test("auth limiter runs before verification and logs safe correlation fields", async () => {
  for (const field of ["AUTH_VERIFY_TIMEOUT_MS", "AUTH_RATE_LIMIT_WINDOW_MS", "AUTH_RATE_LIMIT_MAX_REQUESTS"]) {
    assert.throws(() => validateConfig({ ...env, [field]: "0" }), new RegExp(field));
  }
  let output = "";
  let calls = 0;
  const logger = createLogger("info", new Writable({ write(chunk, _, done) { output += String(chunk); done(); } }));
  const http = request(createApp({ ...config, AUTH_RATE_LIMIT_MAX_REQUESTS: 1 }, {
    logger, auth: { verify: async () => { calls++; throw Error("private dependency"); } },
  }));
  const first = await http.get(path).set("Authorization", "Bearer " + fixture()).set("X-Forwarded-For", "192.0.2.1");
  assertProtectedError(first, 503, "AUTH_SERVICE_UNAVAILABLE");
  const response = await http.get(path).set("Authorization", "Bearer " + fixture()).set("X-Forwarded-For", "192.0.2.2");
  assertProtectedError(response, 429, "RATE_LIMIT_EXCEEDED");
  assert.ok(response.headers["retry-after"]);
  assert.ok(response.headers.ratelimit);
  assert.equal(calls, 1);
  assert.match(output, new RegExp(first.body.requestId));
  assert.doesNotMatch(output, /private dependency|mock_signature|authorization header/i);
});
