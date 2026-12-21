import assert from "node:assert/strict";
import test from "node:test";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { validateConfig } from "../src/config/env.ts";
import { createSupabaseClient } from "../src/config/supabase.ts";
import { createTrustedRouting } from "../src/routing/trusted.ts";

const config = validateConfig({
  SUPABASE_URL: "https://test.example", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_syntheticfixture0123456", LOG_LEVEL: "silent",
});
const actor = "00000000-0000-4000-8000-000000000037";
const id = "00000000-0000-4000-8000-000000000038";
const endpoint = "/api/v1/complaints/" + id;
const notices = "/api/v1/notifications";
const claims = { sub: actor, iss: "https://test.example/auth/v1", aud: "authenticated", role: "authenticated",
  exp: Math.floor(Date.now() / 1000) + 3600 };
const token = "x." + Buffer.from(JSON.stringify(claims)).toString("base64url") + ".fixture";
const headers = { Authorization: "Bearer " + token };

function harness(transport: typeof fetch, account_status = "active", role = "citizen") {
  return request(createApp(config, { auth: {
    verify: async () => ({ id: actor, email: "fixture@example.invalid", email_confirmed_at: "2026-12-01T00:00:00Z" }),
    getProfile: async () => ({ id: actor, role, account_status }),
    createClient: supplied => createSupabaseClient(config, async () => supplied, transport),
  } }));
}

test("trusted routing fails closed without a verified capability and bounds a stalled probe", async () => {
  let assignments = 0;
  const adapter = createTrustedRouting({ enabled: true, timeoutMs: 15, transport: {
    probe: () => new Promise<boolean>(() => {}),
    assign: async () => { assignments++; },
  } });
  await assert.rejects(adapter.assign(id), { code: "TRUSTED_ROUTING_UNAVAILABLE" });
  await assert.rejects(createTrustedRouting({ enabled: false, timeoutMs: 15 }).probe(), { code: "TRUSTED_ROUTING_UNAVAILABLE" });
  assert.equal(assignments, 0);
});

test("trusted routing generates an operation ID and strips transport-only fields", async () => {
  const adapter = createTrustedRouting({ enabled: true, timeoutMs: 100, transport: {
    probe: async () => true,
    assign: async input => {
      assert.equal(input.complaintId, id);
      assert.match(input.operationId, /^[a-f0-9-]{36}$/);
      return { state: "ASSIGNED", reason: "VERIFIED_UNIQUE_MAPPING", privateMetadata: "internal" };
    },
  } });
  assert.deepEqual(await adapter.assign(id), { state: "ASSIGNED", reason: "VERIFIED_UNIQUE_MAPPING" });
  assert.throws(() => adapter.assign("not-a-uuid"), { code: "VALIDATION_ERROR" });
});

test("owner tracking and history return safe projections to restricted citizens", async () => {
  const http = harness(async input => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/complaints")) return Response.json({
      id, complaint_number: "CC-test", status: "resolved", resolved_at: "2026-12-07T00:00:00Z",
    });
    if (url.pathname.endsWith("/civic_complaint_routing")) return Response.json([{
      state: "ALREADY_ASSIGNED", reason: "EXISTING_ASSIGNMENT", department_id: id, department_name: "Test department",
    }]);
    assert.match(url.pathname, /complaint_status_history$/);
    return Response.json([{ id, previous_status: "in_progress", new_status: "resolved", created_at: "2026-12-07T00:00:00Z",
      changed_by: "private" }]);
  }, "suspended");
  const tracking = await http.get(endpoint + "/tracking").set(headers).expect(200).expect("Cache-Control", "no-store");
  assert.equal(tracking.body.data.department.name, "Test department");
  assert.equal(tracking.body.data.recentStatusChanges.length, 1);
  const history = await http.get(endpoint + "/status-history?limit=1").set(headers).expect(200);
  assert.deepEqual(history.body.data.items[0], {
    id, previousStatus: "in_progress", status: "resolved", createdAt: "2026-12-07T00:00:00Z",
  });
});

test("unknown owned resources are concealed, and restricted or unauthenticated writes are rejected", async () => {
  const empty: typeof fetch = async () => Response.json(null);
  const forbidden: typeof fetch = async () => { throw new Error("Unexpected database access"); };
  for (const path of ["/tracking", "/status-history", "/feedback"]) {
    await harness(empty).get(endpoint + path).set(headers).expect(404);
  }
  await harness(forbidden, "disabled").patch(notices + "/read-all").set(headers).expect(403);
  await harness(forbidden, "active", "admin").get(notices).set(headers).expect(403);
  await harness(forbidden).delete(endpoint + "/support").expect(401);
});

test("notifications use unread filter and exact count, preserve safe fields, and scope both read-state operations", async () => {
  const targets: unknown[] = [];
  const http = harness(async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("civic_mark_notifications_read")) {
      targets.push(JSON.parse(String(init?.body)));
      return Response.json(1);
    }
    if (init?.method === "HEAD") {
      assert.equal(url.searchParams.get("is_read"), "eq.false");
      return new Response(null, { headers: { "Content-Range": "0-1/2" } });
    }
    if (url.searchParams.has("id")) return Response.json({ id });
    assert.equal(url.searchParams.get("is_read"), "eq.false");
    return Response.json([{ id, complaint_id: id, notification_type: "complaint_resolved", title: "Report resolved",
      message: "Your report is resolved.", is_read: false, read_at: null, created_at: "now", event_key: "private" }]);
  });
  const list = await http.get(notices + "?unreadOnly=true").set(headers).expect(200);
  assert.doesNotMatch(JSON.stringify(list.body), /event_key|private/);
  const count = await http.get(notices + "/unread-count").set(headers).expect(200);
  assert.equal(count.body.data.unreadCount, 2);
  await http.patch(notices + "/" + id + "/read").set(headers).expect(200);
  await http.patch(notices + "/read-all").set(headers).expect(200);
  assert.deepEqual(targets, [{ p_notification_id: id }, {}]);
});

test("feedback, support and reopening send only the validated citizen-scoped contract", async () => {
  const calls: unknown[] = [];
  const http = harness(async (input, init) => {
    const operation = new URL(String(input)).pathname.split("/").at(-1);
    if (operation === "complaints") return Response.json({ id });
    calls.push([operation, JSON.parse(String(init?.body))]);
    if (operation === "civic_citizen_support") return Response.json([{ support_count: 0, viewer_supports: false }]);
    return Response.json(id);
  });
  await http.post(endpoint + "/feedback").set(headers).send({ rating: 4, comments: "  Helpful  " }).expect(200);
  await http.delete(endpoint + "/support").set(headers).expect(200);
  await http.post(endpoint + "/reopen").set(headers).send({ reason: "The issue is back." }).expect(400);
  await http.post(endpoint + "/reopen").set(headers).set("Idempotency-Key", id)
    .send({ reason: "The issue is back.", status: "resolved" }).expect(400);
  await http.post(endpoint + "/reopen").set(headers).set("Idempotency-Key", id)
    .send({ reason: "The issue is back." }).expect(200);
  assert.deepEqual(calls, [
    ["civic_submit_feedback_once", { p_complaint_id: id, p_rating: 4, p_comments: "Helpful", p_resolution_confirmed: false }],
    ["civic_citizen_support", { case_id: id, supported: false }],
    ["civic_reopen_once", { case_id: id, reason: "The issue is back.", operation: id }],
  ]);
});
