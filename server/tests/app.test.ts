import assert from "node:assert/strict";
import test from "node:test";
import { Writable } from "node:stream";
import express from "express";
import request from "supertest";
import { createApp, jsonBody } from "../src/app.ts";
import { validateConfig } from "../src/config/env.ts";
import { probeSupabase } from "../src/config/supabase.ts";
import { ApiError, errorHandler } from "../src/middleware/errors.ts";
import { requestContext } from "../src/middleware/request-context.ts";
import { createLogger } from "../src/utils/logger.ts";

const values = {
  SUPABASE_URL: "https://project.example",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_testfixture012345",
  NODE_ENV: "test", LOG_LEVEL: "silent",
};
const config = validateConfig(values);
const health = "/api/v1/health";
const ready = "/api/v1/ready";

test("Render binds its assigned port and only allows configured HTTPS origins", async () => {
  const hosted = { ...values, NODE_ENV: "production", PORT: "10000", HOST: "0.0.0.0",
    FRONTEND_ORIGINS: "https://civic.example" };
  const settings = validateConfig(hosted);
  assert.equal(settings.PORT, 10000);
  assert.equal(settings.HOST, "0.0.0.0");
  for (const origin of ["https://*.vercel.app", "http://civic.example", "https://civic.example/path"]) {
    assert.throws(() => validateConfig({ ...hosted, FRONTEND_ORIGINS: origin }), /FRONTEND_ORIGINS/);
  }
  assert.throws(() => validateConfig({ ...hosted, AI_PRODUCTION_AUTOMATIC_ANALYSIS: "true" }),
    /AI_PRODUCTION_AUTOMATIC_ANALYSIS/);
  const api = request(createApp(settings));
  await api.options("/api/v1/ai/analyze-image").set("Origin", hosted.FRONTEND_ORIGINS)
    .expect("Access-Control-Allow-Origin", hosted.FRONTEND_ORIGINS).expect(204);
  const denied = await api.get(health).set("Origin", "https://civic.example.invalid");
  assert.equal(denied.headers["access-control-allow-origin"], undefined);
});

test("environment validation lists fields only and validates every numeric bound", () => {
  assert.equal(config.PORT, 5000);
  assert.throws(() => validateConfig({}), /SUPABASE_URL.*SUPABASE_PUBLISHABLE_KEY/);
  const bad = {
    PORT: "65536", HOST: "0.0.0.0", SUPABASE_URL: "https://user:privateinput@example.com",
    SUPABASE_PUBLISHABLE_KEY: "sb_secret_privateinput", FRONTEND_ORIGINS: "http://example.com/path",
    REQUEST_TIMEOUT_MS: "NaN", READINESS_TIMEOUT_MS: "-1", RATE_LIMIT_WINDOW_MS: "0",
    RATE_LIMIT_MAX_REQUESTS: "1.5", JSON_BODY_LIMIT: "9mb", LOG_LEVEL: "verbose",
    NODE_ENV: "stage", API_PREFIX: "/api/v1/evil", SHUTDOWN_TIMEOUT_MS: "0",
  };
  for (const [name, value] of Object.entries(bad)) {
    assert.throws(() => validateConfig({ ...values, [name]: value }), error => {
      assert.ok(error instanceof Error);
      assert.ok(error.message.includes(name));
      assert.ok(!error.message.includes("privateinput"));
      return true;
    });
  }
});

test("health is independent of dependencies and issues fresh server-controlled IDs", async () => {
  const app = createApp(config, { probe: () => { throw new Error("Health must never probe"); } });
  const response = await request(app).get(health).set("X-Request-ID", "user-input").expect(200);
  const id = response.headers["x-request-id"];
  assert.match(id, /^[a-f0-9-]{36}$/);
  assert.deepEqual(response.body, { success: true, data: { status: "ok", service: "civic-connect-api" }, requestId: id });
  const second = await request(app).head(health).expect(200);
  assert.notEqual(second.headers["x-request-id"], id);
});

test("readiness coalesces a simulated dependency and caches the result", async () => {
  let attempts = 0;
  const app = createApp(config, { probe: async () => { attempts++; return "ready"; } });
  const responses = await Promise.all([request(app).get(ready), request(app).get(ready)]);
  for (const response of responses) {
    assert.equal(response.status, 200);
    assert.deepEqual(response.body.data, { status: "ready" });
    assert.equal(response.body.requestId, response.headers["x-request-id"]);
  }
  assert.equal(attempts, 1);
});

test("readiness safely reports simulated upstream failures", async () => {
  for (const result of ["network", "invalid_response", "credential_rejected", "upstream_status"] as const) {
    const response = await request(createApp(config, { probe: async () => result })).get(ready).expect(503);
    assert.deepEqual(response.body, {
      success: false, error: { code: "SERVICE_UNAVAILABLE", message: "Service is temporarily unavailable." },
      requestId: response.headers["x-request-id"],
    });
  }
});

test("readiness times out and cancels a simulated pending request", async () => {
  let aborted = false;
  const app = createApp({ ...config, READINESS_TIMEOUT_MS: 50 }, {
    probe: signal => new Promise(resolve => signal.addEventListener("abort", () => {
      aborted = true;
      resolve("timeout");
    }, { once: true })),
  });
  await request(app).get(ready).timeout(1000).expect(503);
  assert.equal(aborted, true);
});

test("probe validates simulated JSON, upstream status and transport failure without leaking values", async () => {
  const signal = new AbortController().signal;
  assert.equal(await probeSupabase(config, signal, async (url, options) => {
    assert.equal(String(url), "https://project.example/auth/v1/settings");
    assert.equal(options?.redirect, "error");
    assert.equal(options?.signal, signal);
    return Response.json({ mailer_autoconfirm: false });
  }), "ready");
  assert.equal(await probeSupabase(config, signal, async () => Response.json({ extra: true })), "invalid_response");
  assert.equal(await probeSupabase(config, signal, async () => new Response("{broken", {
    headers: { "Content-Type": "application/json" },
  })), "invalid_response");
  assert.equal(await probeSupabase(config, signal, async () => new Response("", { status: 401 })), "credential_rejected");
  assert.equal(await probeSupabase(config, signal, async () => { throw new Error("private config"); }), "network");
});

test("unversioned, unknown and unsupported routes return a standardized 404", async () => {
  const http = request(createApp(config));
  for (const response of await Promise.all([http.get("/health"), http.get("/api/v1/missing"), http.post(health)])) {
    assert.equal(response.status, 404);
    assert.equal(response.body.error.code, "NOT_FOUND");
    assert.equal(response.body.requestId, response.headers["x-request-id"]);
  }
});

test("CORS uses exact development origins and handles preflight without credentials", async () => {
  const http = request(createApp(config));
  for (const origin of config.FRONTEND_ORIGINS) {
    await http.get(health).set("Origin", origin).expect("Access-Control-Allow-Origin", origin).expect(200);
    const preflight = await http.options(ready).set("Origin", origin)
      .set("Access-Control-Request-Method", "GET")
      .set("Access-Control-Request-Headers", "Authorization").expect(204);
    assert.equal(preflight.headers["access-control-allow-origin"], origin);
    assert.match(preflight.headers["access-control-allow-headers"], /Authorization/i);
    assert.equal(preflight.headers["access-control-allow-credentials"], undefined);
  }
  for (const origin of ["https://unlisted.invalid", "null"]) {
    const response = await http.get(health).set("Origin", origin).expect(200);
    assert.equal(response.headers["access-control-allow-origin"], undefined);
  }
  assert.equal((await http.get(health)).headers["access-control-allow-origin"], undefined);
});

test("security headers and rate limit apply with proxy trust disabled", async () => {
  const app = createApp({ ...config, RATE_LIMIT_MAX_REQUESTS: 1 });
  const http = request(app);
  const first = await http.get(health).set("X-Forwarded-For", "192.0.2.1").expect(200);
  assert.equal(first.headers["x-powered-by"], undefined);
  assert.equal(first.headers["x-content-type-options"], "nosniff");
  assert.equal(first.headers["x-frame-options"], "SAMEORIGIN");
  assert.equal(first.headers["cross-origin-resource-policy"], "same-site");
  assert.ok(first.headers.ratelimit);
  const blocked = await http.get(health).set("X-Forwarded-For", "192.0.2.2").expect(429);
  assert.equal(blocked.body.error.code, "RATE_LIMIT_EXCEEDED");
  assert.equal(blocked.body.requestId, blocked.headers["x-request-id"]);
  assert.ok(blocked.headers["retry-after"]);
  await request(createApp(config)).get(health).expect(200);
});

test("test-only parser harness handles malformed, oversized and non-JSON bodies", async () => {
  const logger = createLogger("silent");
  const app = express().use(requestContext(logger)).use(jsonBody("12b"));
  app.post("/", (_req, res) => { res.json({ accepted: true }); });
  app.use(errorHandler(logger));
  const http = request(app);
  await http.post("/").send({ a: 1 }).expect(200);
  for (const [input, mime, code, status] of [
    ["{broken", "application/json", "BAD_REQUEST", 400],
    ['{"verylong":"manybytes"}', "application/json", "PAYLOAD_TOO_LARGE", 413],
    ["form=yes", "text/plain", "UNSUPPORTED_MEDIA_TYPE", 415],
  ] as const) {
    const response = await http.post("/").type(mime).send(input).expect(status);
    assert.equal(response.body.error.code, code);
    assert.equal(response.body.requestId, response.headers["x-request-id"]);
  }
});

test("async errors and request logs exclude request credentials, queries and raw exceptions", async () => {
  let output = "";
  const logger = createLogger("info", new Writable({ write(chunk, _enc, callback) {
    output += String(chunk);
    callback();
  } }));
  const app = express().use(requestContext(logger));
  app.get("/known", () => { throw new ApiError(400, "VALIDATION_ERROR", "Invalid input."); });
  app.get("/async", async () => { throw new Error("private-exception"); });
  app.use(errorHandler(logger));
  const http = request(app);
  await http.get("/known").expect(400);
  const response = await http.get("/async?secret=private-query")
    .set("Authorization", "Bearer private-token").expect(500);
  assert.equal(response.body.error.code, "INTERNAL_SERVER_ERROR");
  assert.equal(response.body.requestId, response.headers["x-request-id"]);
  assert.ok(!JSON.stringify(response.body).includes("private-exception"));
  assert.ok(output.includes(response.body.requestId));
  assert.match(output, /durationMs/);
  assert.doesNotMatch(output, /private-query|private-token|private-exception|Authorization/i);
});
