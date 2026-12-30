import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import type { RequestHandler } from "express";
import type { Logger } from "pino";
import { authenticate } from "../auth/authenticate.ts";
import type { AuthDependencies } from "../auth/authenticate.ts";
import { authenticatedContext, requireCitizenMutation, requireCitizenRead } from "../auth/policies.ts";
import { uuid } from "../auth/token.ts";
import type { Config } from "../config/env.ts";
import { parseImageForm } from "../evidence/multipart.ts";
import { processEvidence } from "../evidence/image.ts";
import { ApiError, sendError } from "../middleware/errors.ts";
import { geminiProvider } from "./provider.ts";
import type { AiProvider } from "./provider.ts";
import { aiService } from "./service.ts";
import { deterministicWarnings } from "./quality.ts";

export function aiRoutes(config: Config, logger: Logger, auth?: AuthDependencies, provider?: AiProvider) {
  const router = Router();
  const verify = authenticate(config, logger, auth);
  const service = aiService(config, provider ?? geminiProvider(config));
  const automaticAnalysis = config.AI_ENABLED && config.AI_DATA_HANDLING_APPROVED && (
    (config.NODE_ENV === "development" && config.AI_LOCAL_AUTOMATIC_ANALYSIS) ||
    (config.NODE_ENV === "production" && config.AI_PRODUCTION_AUTOMATIC_ANALYSIS)
  );
  const inFlight = new Set<string>();
  const duplicateLimit = rateLimit({
    windowMs: 60_000, limit: 10, standardHeaders: "draft-8", legacyHeaders: false,
    keyGenerator: req => authenticatedContext(req).user.id,
    handler: (_req, res) => sendError(res, new ApiError(429, "RATE_LIMIT_EXCEEDED", "Too many assessment requests.")),
  });
  const noStore: RequestHandler = (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  };
  router.get("/ai/status", noStore, verify, requireCitizenRead, (req, res) => {
    if (Object.keys(req.query).length) throw new ApiError(400, "VALIDATION_ERROR", "Unexpected query parameters.");
    const retryAfterSeconds = service.retryAfterSeconds();
    res.json({ success: true, data: { status: service.status(), manualFallbackAvailable: true,
      ...(retryAfterSeconds ? { retryAfterSeconds } : {}),
      ...(automaticAnalysis ? { automaticAnalysis: true } : {}) }, requestId: res.locals.requestId });
  });
  router.get("/complaints/:id/ai-duplicate-assessment", noStore, verify, requireCitizenMutation, duplicateLimit, async (req, res) => {
    const id = uuid.safeParse(req.params.id);
    if (!id.success || Object.keys(req.query).length) throw new ApiError(400, "VALIDATION_ERROR", "Invalid assessment request.");
    const { client } = authenticatedContext(req);
    const response = await client.rpc("civic_geo_public_candidates", { case_id: id.data })
      .abortSignal(AbortSignal.timeout(config.REQUEST_TIMEOUT_MS)).retry(false);
    if (response.error?.code === "CG404") throw new ApiError(404, "NOT_FOUND", "Complaint not found.");
    if (response.error?.code === "42501") throw new ApiError(403, "FORBIDDEN", "Access is denied.");
    if (response.error || !response.data?.length) throw new ApiError(503, "ASSESSMENT_UNAVAILABLE", "Duplicate assessment is unavailable.");
    const state = response.data[0].assessment;
    const candidates = response.data.filter(row => row.assessment === "POTENTIAL_MATCHES" && uuid.safeParse(row.public_id).success)
      .slice(0, 3).map(row => ({ complaintId: row.public_id, proximityBand: "nearby" }));
    if (!["POTENTIAL_MATCHES", "NO_PUBLIC_MATCHES_FOUND", "UNAVAILABLE"].includes(state) ||
        (state === "POTENTIAL_MATCHES" && !candidates.length)) {
      throw new ApiError(503, "ASSESSMENT_UNAVAILABLE", "Duplicate assessment is unavailable.");
    }
    const status = state === "UNAVAILABLE" ? "REFERENCE_DATA_UNAVAILABLE" :
      state === "NO_PUBLIC_MATCHES_FOUND" ? "NO_AUTHORIZED_CANDIDATES" : "VISUAL_COMPARISON_UNAVAILABLE";
    res.json({ success: true, data: { status, candidates, requiresCitizenConfirmation: true, automaticDecision: false },
      requestId: res.locals.requestId });
  });
  router.post("/ai/analyze-image", noStore, verify, requireCitizenMutation, async (req, res) => {
    if (Object.keys(req.query).length) throw new ApiError(400, "VALIDATION_ERROR", "Unexpected query parameters.");
    if (!req.is("multipart/form-data") || req.headers["content-encoding"]) {
      throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Use uncompressed multipart/form-data.");
    }
    const { user, client } = authenticatedContext(req);
    const release = service.start(user.id);
    let fingerprint: string | undefined;
    const disconnect = new AbortController();
    const close = () => disconnect.abort();
    res.once("close", close);
    try {
      const form = await parseImageForm(req, config.REQUEST_TIMEOUT_MS, {
        consent: value => value === "true",
        description: value => value.length <= 1000,
      }, 4001);
      if (!automaticAnalysis && form.fields.consent !== "true") {
        throw new ApiError(400, "AI_CONSENT_REQUIRED", "Confirm external AI processing before requesting analysis.");
      }
      const image = await processEvidence(form.bytes, form.mime);
      const prior = await client.rpc("civic_own_photo", { photo_hash: image.processedHash })
        .abortSignal(AbortSignal.any([disconnect.signal, AbortSignal.timeout(config.REQUEST_TIMEOUT_MS)])).retry(false);
      if (prior.error) throw new ApiError(503, "PHOTO_CHECK_FAILED", "Photo history unavailable. Please retry.");
      if (prior.data) {
        res.json({ success: true, data: { existingComplaintId: prior.data }, requestId: res.locals.requestId });
        return;
      }
      const operation = user.id + ":" + image.processedHash;
      if (inFlight.has(operation)) throw new ApiError(409, "AI_ANALYSIS_IN_PROGRESS", "This image is already being analyzed.");
      inFlight.add(operation);
      fingerprint = operation;
      const warnings = await deterministicWarnings(image);
      disconnect.signal.throwIfAborted();
      const lookup = await client.from("complaint_categories").select("id,name").eq("is_active", true)
        .order("name").order("id").limit(50)
        .abortSignal(AbortSignal.any([disconnect.signal, AbortSignal.timeout(config.REQUEST_TIMEOUT_MS)])).retry(false);
      const catalogue = lookup.error ? [] : (lookup.data ?? []);
      const categories = catalogue.filter(row => row.name.trim().length > 0 && row.name.length <= 100);
      if (disconnect.signal.aborted) return;
      const advice = await service.analyze(user.id, { image: image.bytes, categories }, disconnect.signal);
      if (res.destroyed) return;
      res.json({ success: true, data: {
        ...advice,
        photoHash: image.processedHash,
        qualityAssessment: {
          ...advice.qualityAssessment,
          status: warnings.length && advice.qualityAssessment.status !== "INADEQUATE" ? "LIMITED" : advice.qualityAssessment.status,
          warnings: [...new Set([...advice.qualityAssessment.warnings, ...warnings])],
        },
        authenticityVerified: false,
      }, requestId: res.locals.requestId });
    } finally {
      if (fingerprint) inFlight.delete(fingerprint);
      res.off("close", close);
      release();
    }
  });
  return router;
}
