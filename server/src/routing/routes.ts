import { Router } from "express";
import type { Request } from "express";
import { rateLimit } from "express-rate-limit";
import type { Logger } from "pino";
import { z } from "zod";
import { authenticate } from "../auth/authenticate.ts";
import type { AuthDependencies } from "../auth/authenticate.ts";
import { authenticatedContext, requireCitizenRead } from "../auth/policies.ts";
import { uuid } from "../auth/token.ts";
import type { Config } from "../config/env.ts";
import { ApiError, sendError } from "../middleware/errors.ts";
import { routingReason } from "./contract.ts";

const paging = {
  limit: z.string().regex(/^[1-9]\d{0,2}$/).transform(Number).pipe(z.number().max(100)).prefault("50"),
  offset: z.string().regex(/^(0|[1-9]\d{0,3})$/).transform(Number).pipe(z.number().max(5000)).prefault("0"),
};
const directoryQuery = z.strictObject({ ...paging, jurisdictionId: uuid.optional(), categoryId: uuid.optional() });
const historyQuery = z.strictObject(paging);
const department = z.object({ id: uuid, name: z.string().min(1), jurisdiction_id: uuid });
const states = z.enum(["ELIGIBLE","ASSIGNED","ALREADY_ASSIGNED","PENDING_JURISDICTION","AMBIGUOUS_JURISDICTION",
  "PENDING_MAPPING","AMBIGUOUS_MAPPING","DEPARTMENT_INELIGIBLE","ROUTING_DISABLED","INELIGIBLE_COMPLAINT_STATE"]);
const assessment = z.tuple([z.object({
  state: states, reason: routingReason, department_id: uuid.nullable(), department_name: z.string().min(1).nullable(),
}).refine(row => (row.department_id===null)===(row.department_name===null))]);
const historyRow = z.object({ id: uuid, state: states, reason: routingReason, created_at: z.string().min(1) });

function parse<S extends z.ZodType>(schema: S, value: unknown, upstream = false): z.output<S> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    if (upstream) throw new ApiError(503, "ROUTING_UNAVAILABLE", "Routing data is temporarily unavailable.");
    throw new ApiError(400, "VALIDATION_ERROR", "Invalid routing request.");
  }
  return parsed.data;
}

function data(response: { data: unknown; error: { code: string } | null }, signal: AbortSignal) {
  if (signal.aborted || response.error?.code==="57014") throw new ApiError(503,"ROUTING_QUERY_TIMEOUT","The routing query timed out.");
  switch (response.error?.code) {
    case "CG404": throw new ApiError(404,"COMPLAINT_NOT_FOUND","Complaint not found.");
    case "42501": throw new ApiError(403,"FORBIDDEN","Access is denied.");
    case "PGRST301":
    case "PGRST303": throw new ApiError(401,"INVALID_ACCESS_TOKEN","The access token is invalid.");
    case "22023": throw new ApiError(400,"VALIDATION_ERROR","Invalid routing request.");
  }
  if (response.error || response.data===null) throw new ApiError(503,"ROUTING_UNAVAILABLE","Routing data is temporarily unavailable.");
  return response.data;
}

export function routingRoutes(config: Config, logger: Logger, auth?: AuthDependencies) {
  const router=Router();
  const verify=authenticate(config,logger,auth);
  const limit=rateLimit({
    windowMs:60_000, limit:30, standardHeaders:"draft-8", legacyHeaders:false, identifier:"routing",
    keyGenerator:(req:Request)=>authenticatedContext(req).user.id,
    handler:(_req,res)=>sendError(res,new ApiError(429,"RATE_LIMIT_EXCEEDED","Too many routing requests.")),
  });

  router.get("/departments",verify,requireCitizenRead,limit,async(req,res)=>{
    const q=parse(directoryQuery,req.query);
    const signal=AbortSignal.timeout(config.REQUEST_TIMEOUT_MS);
    const {client}=authenticatedContext(req);
    const result=await client.rpc("civic_department_directory",{
      p_jurisdiction:q.jurisdictionId,p_category:q.categoryId,p_limit:q.limit,p_offset:q.offset,
    }).abortSignal(signal).retry(false);
    const items=parse(z.array(department).max(q.limit),data(result,signal),true)
      .map(row=>({id:row.id,name:row.name,jurisdictionId:row.jurisdiction_id}));
    res.json({success:true,data:{items,count:items.length,limit:q.limit,offset:q.offset},requestId:res.locals.requestId});
  });

  router.get("/complaints/:id/routing",verify,requireCitizenRead,limit,async(req,res)=>{
    parse(z.strictObject({}),req.query);
    const complaintId=parse(uuid,req.params.id);
    const signal=AbortSignal.timeout(config.REQUEST_TIMEOUT_MS);
    const {client}=authenticatedContext(req);
    const result=await client.rpc("civic_complaint_routing",{case_id:complaintId}).abortSignal(signal).retry(false);
    const [row]=parse(assessment,data(result,signal),true);
    res.json({success:true,data:{complaintId,routingState:row.state,reason:row.reason,
      department:row.department_id===null?null:{id:row.department_id,name:row.department_name},
      externalSubmission:false},requestId:res.locals.requestId});
  });

  router.get("/complaints/:id/routing-history",verify,requireCitizenRead,limit,async(req,res)=>{
    const complaintId=parse(uuid,req.params.id);
    const q=parse(historyQuery,req.query);
    const signal=AbortSignal.timeout(config.REQUEST_TIMEOUT_MS);
    const {client}=authenticatedContext(req);
    const result=await client.rpc("civic_complaint_routing_history",{
      case_id:complaintId,p_limit:q.limit,p_offset:q.offset,
    }).abortSignal(signal).retry(false);
    const items=parse(z.array(historyRow).max(q.limit),data(result,signal),true)
      .map(row=>({id:row.id,state:row.state,reason:row.reason,createdAt:row.created_at}));
    res.json({success:true,data:{complaintId,items,count:items.length,limit:q.limit,offset:q.offset},requestId:res.locals.requestId});
  });
  return router;
}
