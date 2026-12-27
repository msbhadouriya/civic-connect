import { Router } from "express";
import type { Request, RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import type { Logger } from "pino";
import { authenticate } from "../auth/authenticate.ts";
import type { AuthDependencies } from "../auth/authenticate.ts";
import { authenticatedContext, requireAdmin, requireCitizenMutation, requireCitizenRead } from "../auth/policies.ts";
import { uuid } from "../auth/token.ts";
import type { Config } from "../config/env.ts";
import { ApiError, sendError } from "../middleware/errors.ts";
import { processEvidence } from "./image.ts";
import { parseEvidence, uploadFields } from "./multipart.ts";
import { checkEvidenceComplaint, listEvidence, readEvidence } from "./repository.ts";
import { attachEvidence, downloadEvidence } from "./workflow.ts";
import type { EvidenceDependencies } from "./workflow.ts";

function id(input: unknown) {
  const parsed = uuid.safeParse(input);
  if (!parsed.success) throw new ApiError(400, "VALIDATION_ERROR", "The resource identifier is invalid.");
  return parsed.data.toLowerCase();
}
const noStore: RequestHandler = (_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
};
function requireStorage(dependencies?: EvidenceDependencies) {
  if (!dependencies) throw new ApiError(503, "STORAGE_UNAVAILABLE", "Evidence storage is temporarily unavailable.");
  return dependencies;
}

export function evidenceRoutes(config: Config, logger: Logger,
  auth?: AuthDependencies, dependencies?: EvidenceDependencies) {
  const router = Router();
  const guard = authenticate(config, logger, auth);
  const base = "/complaints/:id/evidence";
  let processing = 0;
  const uploadLimit = rateLimit({
    windowMs: config.EVIDENCE_UPLOAD_RATE_LIMIT_WINDOW_MS,
    limit: config.EVIDENCE_UPLOAD_RATE_LIMIT_MAX_REQUESTS,
    keyGenerator: (req: Request) => authenticatedContext(req).user.id,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    identifier: "evidence-upload",
    handler: (_req, res) => sendError(res, new ApiError(429, "RATE_LIMIT_EXCEEDED", "Too many evidence attempts.")),
  });

  router.get("/evidence/status", noStore, guard, requireCitizenRead, (_req, res) => {
    res.json({ success: true, data: { available: Boolean(dependencies) }, requestId: res.locals.requestId });
  });

  router.post(base, noStore, guard, requireCitizenMutation, uploadLimit, async (req, res) => {
    const complaint = id(req.params.id);
    const key = uploadFields(req);
    const { client, user } = authenticatedContext(req);
    const record = await checkEvidenceComplaint(client, complaint, config.REQUEST_TIMEOUT_MS);
    if (record.status !== "submitted") {
      throw new ApiError(409, "EVIDENCE_OPERATION_NOT_ALLOWED", "This complaint cannot receive evidence.");
    }
    const deps = requireStorage(dependencies);
    if (processing >= 2) throw new ApiError(503, "EVIDENCE_BUSY", "Evidence processing is busy. Try again.");
    processing++;
    try {
      const upload = await parseEvidence(req, config.REQUEST_TIMEOUT_MS);
      const image = await processEvidence(upload.bytes, upload.mime);
      if (res.destroyed) return;
      const receipt = await attachEvidence(deps, { actor: user.id, complaint }, key, upload.kind, image,
        config.REQUEST_TIMEOUT_MS);
      logger.info({ requestId: res.locals.requestId, replayed: receipt.replayed }, "evidence attachment");
      if (res.destroyed) return;
      res.location(`${config.API_PREFIX}/complaints/${complaint}/evidence/${receipt.id}`);
      res.status(receipt.replayed ? 200 : 201).json({ success: true, data: receipt, requestId: res.locals.requestId });
    } finally {
      processing--;
    }
  });

  router.get(base, noStore, guard, requireCitizenRead, async (req, res) => {
    const complaint = id(req.params.id);
    const { client } = authenticatedContext(req);
    await checkEvidenceComplaint(client, complaint, config.REQUEST_TIMEOUT_MS);
    const data = await listEvidence(client, complaint, config.REQUEST_TIMEOUT_MS);
    if (!res.destroyed) res.json({ success: true, data, requestId: res.locals.requestId });
  });

  router.get(base + "/:mediaId", noStore, guard, requireCitizenRead, async (req, res) => {
    const complaint = id(req.params.id);
    const media = id(req.params.mediaId);
    const { client } = authenticatedContext(req);
    const data = await readEvidence(client, complaint, media, config.REQUEST_TIMEOUT_MS);
    if (!res.destroyed) res.json({ success: true, data, requestId: res.locals.requestId });
  });

  const download = (admin: boolean): RequestHandler => async (req, res) => {
    const complaint = id(req.params.id);
    const media = id(req.params.mediaId);
    const { client, user } = authenticatedContext(req);
    let actor = user.id;
    if (admin) {
      const { data, error } = await client.rpc("civic_admin_media_owner", { case_id: complaint, media })
        .abortSignal(AbortSignal.timeout(config.REQUEST_TIMEOUT_MS));
      if (error || !data) throw new ApiError(404, "EVIDENCE_NOT_FOUND", "Evidence not found.");
      actor = data;
    } else {
      await readEvidence(client, complaint, media, config.REQUEST_TIMEOUT_MS);
    }
    if (res.destroyed) return;
    const controller = new AbortController();
    const onClose = () => controller.abort();
    res.once("close", onClose);
    try {
      const bytes = await downloadEvidence(requireStorage(dependencies), { actor, complaint }, media,
        config.REQUEST_TIMEOUT_MS, controller.signal);
      if (res.destroyed) return;
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("Content-Disposition", 'attachment; filename="evidence.webp"');
      res.type("image/webp").send(bytes);
    } finally {
      res.off("close", onClose);
    }
  };
  router.get(base + "/:mediaId/download", noStore, guard, requireCitizenRead, download(false));
  router.get("/admin" + base + "/:mediaId/download", noStore, guard, requireAdmin, download(true));
  return router;
}
