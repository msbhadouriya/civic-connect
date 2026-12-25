import assert from "node:assert/strict";
import test from "node:test";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { validateConfig } from "../src/config/env.ts";
import { createSupabaseClient } from "../src/config/supabase.ts";

const config = validateConfig({
  SUPABASE_URL: "https://project.example",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fixture012345678",
  LOG_LEVEL: "silent",
});
const citizen = "00000000-0000-4000-8000-000000000041";
const other = "00000000-0000-4000-8000-000000000042";
const caseId = "00000000-0000-4000-8000-000000000043";
const category = "00000000-0000-4000-8000-000000000044";
const key = "submission-fixture-00000001";
const route = "/api/v1/complaints";
const categories = "/api/v1/complaint-categories";
const input = { title: "  Pothole  ", description: "Road needs repair.", category_id: category, latitude: 0, longitude: 0 };
const summary = { id: caseId, complaint_number: "CC-101", title: "Pothole", category_id: category,
  status: "submitted", created_at: "2026-12-06T00:00:00Z" };
function token(id = citizen) {
  const claims = { iss: config.SUPABASE_URL + "/auth/v1", aud: "authenticated", role: "authenticated",
    sub: id, exp: Math.floor(Date.now() / 1000) + 60 };
  return "eyJhbGciOiJIUzI1NiJ9." + Buffer.from(JSON.stringify(claims)).toString("base64url") + ".synthetic";
}
const bearer = "Bearer " + token();
const otherToken = token(other);
const otherBearer = "Bearer " + otherToken;

function harness(transport: typeof fetch, { role = "citizen", status = "active",
  settings = config } = {}) {
  let verified = 0;
  const app = createApp(settings, { auth: {
    verify: async supplied => { verified++; return {
      id: supplied === otherToken ? other : citizen, email: "fixture@example.invalid",
      email_confirmed_at: "2026-12-06T00:00:00Z",
    }; },
    getProfile: async (_client, id) => ({ id, role, account_status: status }),
    createClient: supplied => createSupabaseClient(settings, async () => supplied, transport),
  } });
  return { http: request(app), calls: () => verified };
}

function expectError(res: request.Response, status: number, code: string) {
  assert.equal(res.status, status);
  assert.equal(res.body.error.code, code);
  assert.equal(res.body.requestId, res.headers["x-request-id"]);
  assert.equal(res.headers["cache-control"], "no-store");
}

test("complaint routes require verified Citizen and allow restricted owner reads only", async () => {
  const { http, calls } = harness(async () => Response.json([]));
  for (const res of await Promise.all([http.get(route), http.get(route + "/" + caseId), http.post(route), http.get(categories)])) {
    expectError(res, 401, "AUTH_REQUIRED");
  }
  assert.equal(calls(), 0);
  const restricted = harness(async () => Response.json([]), { status: "suspended" }).http;
  await restricted.get(route).set("Authorization", bearer).expect(200);
  expectError(await restricted.post(route).set("Authorization", bearer).send(input), 403, "ACCOUNT_RESTRICTED");
  const admin = harness(async () => Response.json([]), { role: "admin" }).http;
  expectError(await admin.get(route).set("Authorization", bearer), 403, "FORBIDDEN");
  expectError(await admin.post(route).set("Authorization", bearer).send(input), 403, "FORBIDDEN");
});

test("creation forwards only accepted canonical fields and returns 201 or 200 with the same Location", async () => {
  let calls = 0;
  const { http } = harness(async (url, init) => {
    assert.equal(new URL(String(url)).pathname, "/rest/v1/rpc/civic_create_complaint");
    assert.equal(new Headers(init?.headers).get("authorization"), bearer);
    assert.equal(init?.method, "POST");
    assert.deepEqual(JSON.parse(String(init?.body)), {
      p_idempotency_key: key, p_title: "Pothole", p_description: "Road needs repair.",
      p_category_id: category, p_latitude: 0, p_longitude: 0,
    });
    return Response.json({ ...summary, replayed: calls++ > 0 });
  });
  for (const status of [201, 200]) {
    const result = await http.post(route).set("Authorization", bearer).set("Idempotency-Key", key).send(input);
    assert.equal(result.status, status);
    assert.equal(result.headers.location, route + "/" + caseId);
    assert.equal(result.headers["cache-control"], "no-store");
    assert.equal(result.body.requestId, result.headers["x-request-id"]);
    assert.deepEqual(result.body.data, { ...summary, replayed: status === 200 });
  }
});

test("reviewed submissions save severity without a citizen duplicate acknowledgement", async () => {
  const { http } = harness(async (url, init) => {
    assert.equal(new URL(String(url)).pathname, "/rest/v1/rpc/civic_create_reviewed_complaint");
    const args = JSON.parse(String(init?.body));
    assert.equal(args.p_priority, "high");
    assert.equal(args.p_duplicate_acknowledged, undefined);
    return Response.json({ ...summary, replayed: false, potential_duplicate: false });
  });
  const result = await http.post(route).set("Authorization", bearer)
    .set("Idempotency-Key", key).send({ ...input, severity: "high" });
  assert.equal(result.status, 201);
  assert.equal(result.body.data.potential_duplicate, false);
});

test("strict body validation rejects malformed input, protected fields and unsupported idempotency keys", async () => {
  let calls = 0;
  const { http } = harness(async () => { calls++; return Response.json({}); },
    { settings: { ...config, COMPLAINT_RATE_LIMIT_MAX_REQUESTS: 60 } });
  const submit = (body: object, idempotency = key) => http.post(route).set("Authorization", bearer)
    .set("Idempotency-Key", idempotency).send(body);
  expectError(await http.post(route).set("Authorization", bearer).send(input), 400, "IDEMPOTENCY_KEY_REQUIRED");
  for (const bad of [
    { ...input, title: " " }, { ...input, title: "x".repeat(121) },
    { ...input, description: "\0bad" }, { ...input, category_id: "broken" },
    { ...input, longitude: undefined }, { ...input, latitude: "0" }, { ...input, longitude: 181 },
    { ...input, landmark: " " }, { ...input, location_address: 3 },
    ...["id","citizen_id","owner_id","user_id","role","account_status","status","department_id","jurisdiction_id",
      "is_public","verification_status","ai_confidence","created_at","updated_at","resolved_at","support_count"]
      .map(field => ({ ...input, [field]: "override" })),
  ]) expectError(await submit(bad), 400, "VALIDATION_ERROR");
  expectError(await submit(input,"short"), 400, "VALIDATION_ERROR");
  expectError(await submit(input,key + "," + key), 400, "VALIDATION_ERROR");
  assert.equal(calls,0);
});

test("maps guarded database errors to safe categories without disclosing details", async () => {
  for (const [dbCode, status, code] of [
    ["CC400", 400, "VALIDATION_ERROR"], ["CC403", 403, "ACCOUNT_RESTRICTED"],
    ["CC422", 400, "CATEGORY_UNAVAILABLE"], ["CC409", 409, "IDEMPOTENCY_CONFLICT"],
    ["CC429", 429, "RATE_LIMIT_EXCEEDED"], ["08006", 503, "DATABASE_UNAVAILABLE"],
  ] as const) {
    const { http } = harness(async () => Response.json({ code: dbCode,message: "private detail" }, { status: 400 }));
    const res = await http.post(route).set("Authorization",bearer).set("Idempotency-Key",key).send(input);
    expectError(res,status,code);
    assert.doesNotMatch(JSON.stringify(res.body),/private detail/);
  }
});

test("listing uses the authenticated SDK, escaped filters, stable ordering and a bounded lookahead", async () => {
  const { http } = harness(async (url, init) => {
    assert.equal(new Headers(init?.headers).get("Authorization"), otherBearer);
    const params = new URL(String(url)).searchParams;
    assert.equal(params.get("offset"),"2");
    assert.equal(params.get("limit"),"3");
    assert.equal(params.get("order"),"updated_at.desc,id.desc");
    assert.deepEqual(params.getAll("reported_at"),["gte.2026-01-01T00:00:00Z","lte.2026-12-31T00:00:00Z"]);
    assert.equal(params.get("status"),"eq.submitted");
    assert.equal(params.get("category_id"),"eq." + category);
    assert.equal(params.get("title"),"ilike.%50\\%\\_%");
    assert.equal(params.has("or"),false);
    assert.doesNotMatch(params.get("select") ?? "", /citizen_id|creation_payload_hash|verification_status/);
    return Response.json([summary,{ ...summary,id: other },{ ...summary,id: category }]);
  });
  const res = await http.get(route).set("Authorization",otherBearer).query({
    page:2,limit:2,sort:"updated",status:"submitted",category_id:category,search:"50%_",
    from:"2026-01-01T00:00:00Z",to:"2026-12-31T00:00:00Z",
  }).expect(200);
  assert.equal(res.body.data.items.length,2);
  assert.deepEqual(res.body.data.pagination,{page:2,limit:2,hasMore:true});
});

test("bad list filters, ownership overrides and malformed detail IDs are rejected before querying", async () => {
  let queries=0;
  const { http } = harness(async () => { queries++; return Response.json([]); });
  for (const query of [{ page:0 },{ limit:51 },{ page:501,limit:20 },{ sort:"title" },{ status:"closed" },
    { search:"x*y" },{ from:"2026-01-01" },{ from:"2026-10-01T00:00:00Z",to:"2026-01-01T00:00:00Z" },
    { citizen_id:other },{ category_id:"broken" }]) {
    expectError(await http.get(route).set("Authorization",bearer).query(query),400,"VALIDATION_ERROR");
  }
  expectError(await http.get(route+"/bad-id").set("Authorization",bearer),400,"VALIDATION_ERROR");
  assert.equal(queries,0);
});

test("detail uses only approved columns and gives identical 404 for invisible or missing records", async () => {
  let hit=0;
  const { http } = harness(async (url, init) => {
    const params=new URL(String(url)).searchParams;
    assert.equal(params.get("id"),"eq."+caseId);
    assert.match(params.get("select")??"",/category:complaint_categories\(id,name,slug\)/);
    assert.doesNotMatch(params.get("select")??"",/creation_key|citizen_id|storage_path|verification_status/);
    hit++;
    return Response.json(new Headers(init?.headers).get("Authorization")===bearer
      ? [{...summary,description:"Road needs repair.",category:null}] : []);
  });
  const show=await http.get(route+"/"+caseId).set("Authorization",bearer).expect(200);
  assert.equal(show.body.data.id,caseId);
  expectError(await http.get(route+"/"+caseId).set("Authorization",otherBearer),404,"COMPLAINT_NOT_FOUND");
  assert.equal(hit,2);
});

test("empty listing and active category endpoint never fabricate reference data", async () => {
  const { http } = harness(async url => {
    const parsed=new URL(String(url));
    if (parsed.pathname.endsWith("complaint_categories")) {
      assert.equal(parsed.searchParams.get("is_active"),"eq.true");
      assert.equal(parsed.searchParams.get("order"),"name.asc,id.asc");
      assert.equal(parsed.searchParams.get("select"),"id,name,slug,description,icon");
    } else assert.equal(parsed.searchParams.get("order"),"reported_at.desc,id.desc");
    return Response.json([]);
  });
  assert.deepEqual((await http.get(categories).set("Authorization",bearer).expect(200)).body.data,[]);
  assert.deepEqual((await http.get(route).set("Authorization",bearer).expect(200)).body.data,
    {items:[],pagination:{page:1,limit:20,hasMore:false}});
});

test("failed submission quota is keyed to the verified citizen and CORS permits the idempotency header", async () => {
  const { http } = harness(async () => Response.json(summary), {
    settings:{...config,COMPLAINT_RATE_LIMIT_MAX_REQUESTS:1},
  });
  expectError(await http.post(route).set("Authorization",bearer).send(input),400,"IDEMPOTENCY_KEY_REQUIRED");
  expectError(await http.post(route).set("Authorization",bearer).set("X-User-ID",other).send(input),429,"RATE_LIMIT_EXCEEDED");
  expectError(await http.post(route).set("Authorization",otherBearer).send(input),400,"IDEMPOTENCY_KEY_REQUIRED");
  const preflight=await http.options(route).set("Origin","http://127.0.0.1:5173")
    .set("Access-Control-Request-Method","POST").set("Access-Control-Request-Headers","Authorization,Idempotency-Key")
    .expect(204);
  assert.match(preflight.headers["access-control-allow-headers"],/Idempotency-Key/i);
  assert.match(preflight.headers["access-control-allow-methods"],/POST/);
});
