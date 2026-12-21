import assert from "node:assert/strict";
import test from "node:test";
import request from "supertest";
import {createApp} from "../src/app.ts";
import {validateConfig} from "../src/config/env.ts";
import {createSupabaseClient} from "../src/config/supabase.ts";

const config=validateConfig({SUPABASE_URL:"https://test.example",SUPABASE_PUBLISHABLE_KEY:"sb_publishable_syntheticfixture0123456",LOG_LEVEL:"silent"});
const id="00000000-0000-4000-8000-000000000036";
const actor="00000000-0000-4000-8000-000000000037";
const caseUrl="/api/v1/complaints/"+id;
const directory="/api/v1/departments";
const token="x."+Buffer.from(JSON.stringify({
  sub:actor,iss:"https://test.example/auth/v1",aud:"authenticated",role:"authenticated",exp:Math.floor(Date.now()/1000)+3600,
})).toString("base64url")+".fixture";
const headers={Authorization:"Bearer "+token};

function harness(transport:typeof fetch,role="citizen",account_status="active"){
  return request(createApp(config,{auth:{
    verify:async()=>({id:actor,email:"fixture@example.invalid",email_confirmed_at:"2026-12-01T00:00:00Z"}),
    getProfile:async()=>({id:actor,role,account_status}),
    createClient:supplied=>createSupabaseClient(config,async()=>supplied,transport),
  }}));
}

test("department directory bounds and projections use only the caller token and approved reference fields",async()=>{
  const http=harness(async(url,init)=>{
    assert.match(String(url),/\/civic_department_directory$/);
    assert.equal(new Headers(init?.headers).get("authorization"),headers.Authorization);
    assert.equal(new Headers(init?.headers).get("apikey"),config.SUPABASE_PUBLISHABLE_KEY);
    assert.deepEqual(JSON.parse(String(init?.body)),{p_jurisdiction:id,p_category:id,p_limit:20,p_offset:2});
    return Response.json([{id,name:"Approved fixture",jurisdiction_id:id,official_email:"private",approval_source:"private"}]);
  },"citizen","disabled");
  const r=await http.get(directory+`?jurisdictionId=${id}&categoryId=${id}&limit=20&offset=2`).set(headers).expect(200);
  assert.deepEqual(r.body.data,{items:[{id,name:"Approved fixture",jurisdictionId:id}],count:1,limit:20,offset:2});
});

test("invalid identifiers, unexpected filters, and ambiguous pagination never reach a routing RPC",async()=>{
  let calls=0;
  const http=harness(async()=>{calls++;return Response.json([])});
  for(const query of ["limit=0","limit=101","offset=5001","categoryId=invalid","limit=2&limit=3","departmentId="+id]) {
    await http.get(directory+"?"+query).set(headers).expect(400);
  }
  await http.get(caseUrl+"/routing?departmentId="+id).set(headers).expect(400);
  await http.get("/api/v1/complaints/invalid/routing-history").set(headers).expect(400);
  assert.equal(calls,0);
});

test("empty approved directory and empty authorized history are successful",async()=>{
  const http=harness(async()=>Response.json([]));
  assert.deepEqual((await http.get(directory).set(headers).expect(200)).body.data,{items:[],count:0,limit:50,offset:0});
  assert.deepEqual((await http.get(caseUrl+"/routing-history").set(headers).expect(200)).body.data,
    {complaintId:id,items:[],count:0,limit:50,offset:0});
});

test("routing read keeps fallback and ambiguity states and projects no internal decision details",async()=>{
  for(const [state,reason] of [["PENDING_JURISDICTION","JURISDICTION_DATA_UNAVAILABLE"],["AMBIGUOUS_JURISDICTION","MULTIPLE_JURISDICTIONS"],
    ["PENDING_MAPPING","NO_APPROVED_MAPPING"],["AMBIGUOUS_MAPPING","MULTIPLE_ELIGIBLE_DEPARTMENTS"],
    ["DEPARTMENT_INELIGIBLE","DEPARTMENT_NOT_ELIGIBLE"],["ROUTING_DISABLED","ROUTING_NOT_ENABLED"]]){
    const http=harness(async(url,init)=>{
      assert.match(String(url),/\/civic_complaint_routing$/);
      assert.deepEqual(JSON.parse(String(init?.body)),{case_id:id});
      return Response.json([{state,reason,department_id:null,department_name:null,actor_context:"private",mapping_id:id}]);
    });
    const r=await http.get(caseUrl+"/routing").set(headers).expect(200);
    assert.deepEqual(r.body.data,{complaintId:id,routingState:state,reason,department:null,externalSubmission:false});
    assert.equal(r.headers["cache-control"],"no-store");
    assert.equal(r.body.requestId,r.headers["x-request-id"]);
  }
});

test("owned history exposes only bounded safe audit events",async()=>{
  const http=harness(async(url,init)=>{
    assert.match(String(url),/\/civic_complaint_routing_history$/);
    assert.deepEqual(JSON.parse(String(init?.body)),{case_id:id,p_limit:1,p_offset:2});
    return Response.json([{id,state:"ASSIGNED",reason:"VERIFIED_UNIQUE_MAPPING",created_at:"2026-12-07T00:00:00Z",
      approval_snapshot:"private",actor_context:"private"}]);
  });
  const r=await http.get(caseUrl+"/routing-history?limit=1&offset=2").set(headers).expect(200);
  assert.deepEqual(r.body.data.items,[{id,state:"ASSIGNED",reason:"VERIFIED_UNIQUE_MAPPING",createdAt:"2026-12-07T00:00:00Z"}]);
});

test("authorization denies anonymous, admin, and write requests without privileged transport",async()=>{
  let calls=0;
  const fetch:typeof globalThis.fetch=async()=>{calls++;return Response.json([])};
  await harness(fetch).get(directory).expect(401);
  await harness(fetch,"admin").get(caseUrl+"/routing").set(headers).expect(403);
  await harness(fetch).post(caseUrl+"/routing").set(headers).expect(404);
  assert.equal(calls,0);
});

test("hidden complaint and dependency errors retain their distinct statuses",async()=>{
  for(const [code,status,expected] of [["CG404",404,"COMPLAINT_NOT_FOUND"],["08006",503,"ROUTING_UNAVAILABLE"],
    ["57014",503,"ROUTING_QUERY_TIMEOUT"]] as const){
    const http=harness(async()=>Response.json({code,message:"private SQL"}, {status:400}));
    const r=await http.get(caseUrl+"/routing").set(headers).expect(status);
    assert.equal(r.body.error.code,expected);
    assert.doesNotMatch(JSON.stringify(r.body),/private SQL/);
  }
});
