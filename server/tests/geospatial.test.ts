import assert from "node:assert/strict";
import test from "node:test";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { validateConfig } from "../src/config/env.ts";
import { createSupabaseClient } from "../src/config/supabase.ts";

const config=validateConfig({SUPABASE_URL:"https://test.example",SUPABASE_PUBLISHABLE_KEY:"sb_publishable_syntheticfixture0123456",LOG_LEVEL:"silent"});
const actor="00000000-0000-4000-8000-000000000035";
const id="00000000-0000-4000-8000-000000000036";
const near="/api/v1/geospatial/nearby";
const distance="/api/v1/geospatial/distance";
const cases="/api/v1/complaints/"+id;
const bearer="Bearer x."+Buffer.from(JSON.stringify({
  sub:actor,iss:"https://test.example/auth/v1",aud:"authenticated",role:"authenticated",exp:Math.floor(Date.now()/1000)+3600,
})).toString("base64url")+".fixture";

function harness(transport:typeof fetch,role="citizen",account_status="active",settings=config) {
  return request(createApp(settings,{auth:{
    verify:async()=>({id:actor,email:"fixture@example.invalid",email_confirmed_at:"2026-12-01T00:00:00Z"}),
    getProfile:async()=>({id:actor,role,account_status}),
    createClient:token=>createSupabaseClient(settings,async()=>token,transport),
  }}));
}
const credentials={Authorization:bearer};
const supplied={origin:{latitude:0,longitude:0},destination:{latitude:0,longitude:1}};

test("strict geospatial validation rejects falsey and ambiguous coordinates and extra filters",async()=>{
  let calls=0;
  const http=harness(async()=>{calls++;return Response.json([])});
  for(const q of ["latitude=0","latitude=&longitude=0","latitude=NaN&longitude=0",
    "latitude=90.1&longitude=0","latitude=0&longitude=181","latitude=0x10&longitude=0",
    "latitude=0&latitude=1&longitude=0","latitude[]=0&longitude=0","latitude=0&longitude=0&radiusMeters=10001",
    "latitude=0&longitude=0&limit=101","latitude=0&longitude=0&categoryId="+id]) {
    await http.get(near+"?"+q).set(credentials).expect(400);
  }
  for(const value of [null,"0",false,181]){
    await http.post(distance).set(credentials).send({...supplied,origin:{latitude:value,longitude:0}}).expect(400);
  }
  await http.get(cases+"/duplicate-candidates?radiusMeters=500").set(credentials).expect(400);
  await http.get("/api/v1/complaints/not-a-uuid/jurisdiction").set(credentials).expect(400);
  assert.equal(calls,0);
});

test("nearby projects only public approved fields and keeps empty results successful",async()=>{
  let calls=0;
  const http=harness(async(url,init)=>{
    assert.match(String(url),/\/civic_public_nearby_issues$/);
    assert.equal(new Headers(init?.headers).get("authorization"),bearer);
    assert.equal(new Headers(init?.headers).get("apikey"),config.SUPABASE_PUBLISHABLE_KEY);
    assert.deepEqual(JSON.parse(String(init?.body)),{p_latitude:0,p_longitude:-1,p_radius_metres:2000,p_limit:50});
    return Response.json(calls++===0?[{complaint_id:id,category_id:id,status:"submitted",summary:"Reviewed title",
      approximate_latitude:0,approximate_longitude:0,private_address:"never",distance_metres:1}]:[]);
  },"citizen","suspended");
  const response=await http.get(near+"?latitude=0&longitude=-1").set(credentials).expect(200);
  assert.deepEqual(response.body.data,{radiusMeters:2000,count:1,items:[{
    id,categoryId:id,title:"Reviewed title",status:"submitted",location:{latitude:0,longitude:0,precision:"approximate"},
  }]});
  assert.equal(response.body.requestId,response.headers["x-request-id"]);
  assert.equal(response.headers["cache-control"],"no-store");
  assert.deepEqual((await http.get(near+"?latitude=0&longitude=-1").set(credentials).expect(200)).body.data.items,[]);
});

test("distance delegates only explicit WGS84 coordinate pairs",async()=>{
  const http=harness(async(url,init)=>{
    assert.match(String(url),/\/civic_geo_distance$/);
    assert.deepEqual(JSON.parse(String(init?.body)),{origin_lat:0,origin_lng:0,destination_lat:0,destination_lng:1});
    return Response.json(111319.490793);
  });
  assert.deepEqual((await http.post(distance).set(credentials).send(supplied).expect(200)).body.data,{
    distanceMeters:111319.490793,distanceType:"geographic",coordinateSystem:"WGS84"});
});

test("assessment responses preserve ambiguity and omit internal fields",async()=>{
  const http=harness(async(url,init)=>{
    assert.deepEqual(JSON.parse(String(init?.body)),{case_id:id});
    return String(url).endsWith("civic_geo_public_candidates")
      ? Response.json([{assessment:"POTENTIAL_MATCHES",public_id:id,category_id:id,exact_distance:1}])
      : Response.json([{result:"AMBIGUOUS",jurisdiction_id:null,jurisdiction_name:null,geometry:"private"}]);
  });
  assert.deepEqual((await http.get(cases+"/duplicate-candidates").set(credentials).expect(200)).body.data,{
    complaintId:id,assessment:"POTENTIAL_MATCHES",candidates:[{publicComplaintId:id,categoryId:id,proximityBand:"nearby"}],automaticDecision:false});
  assert.deepEqual((await http.get(cases+"/jurisdiction").set(credentials).expect(200)).body.data,{
    complaintId:id,result:"AMBIGUOUS",jurisdiction:null,departmentAssigned:false});
});

test("app auth rejects anonymous, Admin, and restricted duplicate lookups before transport",async()=>{
  const fetch:typeof globalThis.fetch=async()=>{throw Error("Unexpected transport")};
  await harness(fetch).get(near+"?latitude=0&longitude=0").expect(401);
  await harness(fetch,"admin").get(near+"?latitude=0&longitude=0").set(credentials).expect(403);
  await harness(fetch,"citizen","disabled").get(cases+"/duplicate-candidates").set(credentials).expect(403);
});

test("cross-account, dependency outage and timeout produce distinct sanitized errors",async()=>{
  for(const [rpcCode,status,apiCode] of [
    ["CG404",404,"COMPLAINT_NOT_FOUND"],["08006",503,"GEOSPATIAL_UNAVAILABLE"],["57014",503,"GEOSPATIAL_QUERY_TIMEOUT"],
  ] as const){
    const http=harness(async()=>Response.json({code:rpcCode,message:"internal spatial data"}, {status:400}));
    const response=await http.get(cases+"/jurisdiction").set(credentials).expect(status);
    assert.equal(response.body.error.code,apiCode);
    assert.doesNotMatch(JSON.stringify(response.body),/internal spatial data/);
  }
});

test("geospatial per-citizen limit rejects repeated requests without extra RPC calls",async()=>{
  let calls=0;
  const http=harness(async()=>{calls++;return Response.json([])});
  for(let i=0;i<30;i++) await http.get(near+"?latitude=0&longitude=0").set(credentials).expect(200);
  await http.get(near+"?latitude=0&longitude=0").set(credentials).expect(429);
  assert.equal(calls,30);
});
