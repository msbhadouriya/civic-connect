import { setTimeout as delay } from "node:timers/promises";
import { ApiError } from "../middleware/errors.ts";
import type { Config } from "../config/env.ts";
import { advisory, ProviderFailure } from "./provider.ts";
import type { AiProvider, AnalysisInput } from "./provider.ts";

export const aiUnavailable = () => new ApiError(503, "AI_UNAVAILABLE", "Image analysis is unavailable. You can report manually.");
const busy = () => new ApiError(429, "AI_LIMIT_REACHED", "Image analysis is limited. You can report manually.");

export function aiService(config: Config, provider?: AiProvider) {
  let day = -1;
  let total = 0;
  let active = 0;
  let failures = 0;
  let blockedUntil = 0;
  let quota = false;
  let verified = false;
  const usage = new Map<string, { count: number; lastMinute: number[] }>();

  function refresh(now: number) {
    const currentDay = Math.floor(now / 86_400_000);
    if (currentDay !== day) {
      day = currentDay;
      total = 0;
      usage.clear();
    }
  }

  function status() {
    if (!config.AI_ENABLED) return "DISABLED";
    if (!provider) return "CONFIGURATION_REQUIRED";
    const now = Date.now();
    refresh(now);
    if (now < blockedUntil) return quota ? "QUOTA_EXCEEDED" : "TEMPORARILY_UNAVAILABLE";
    if (total >= 100) return "QUOTA_EXCEEDED";
    return verified ? "AVAILABLE" : "CONFIGURED_UNVERIFIED";
  }

  function reserve(actor: string) {
    if (!config.AI_ENABLED || !provider) throw aiUnavailable();
    const now = Date.now();
    refresh(now);
    if (now < blockedUntil || total >= 100) throw busy();
    const user = usage.get(actor) ?? { count: 0, lastMinute: [] };
    user.lastMinute = user.lastMinute.filter(time => now - time < 60_000);
    if (user.count >= 20 || user.lastMinute.length >= 3) throw busy();
    user.lastMinute.push(now);
    user.count++;
    total++;
    usage.set(actor, user);
  }

  function start(actor: string) {
    if (active >= 2) throw busy();
    reserve(actor);
    active++;
    let released = false;
    return () => {
      if (!released) active--;
      released = true;
    };
  }

  async function analyze(actor: string, input: AnalysisInput, disconnect: AbortSignal) {
    if (!provider) throw aiUnavailable();
    const signal = AbortSignal.any([disconnect, AbortSignal.timeout(config.AI_REQUEST_TIMEOUT_MS)]);
    const run = async () => {
      for (let attempt = 0; ; attempt++) {
        try {
          signal.throwIfAborted();
          const response = advisory.safeParse(await provider(input, signal));
          signal.throwIfAborted();
          if (!response.success) throw new ProviderFailure("invalid");
          return response.data;
        } catch (error) {
          if (attempt || !(error instanceof ProviderFailure) || error.kind !== "transient" || signal.aborted) throw error;
          await delay(150 + Math.floor(Math.random() * 100), undefined, { signal });
          reserve(actor);
        }
      }
    };
    let abort: () => void = () => {};
    try {
      const cancelled = new Promise<never>((_resolve, reject) => {
        abort = () => reject(aiUnavailable());
        if (signal.aborted) abort();
        else signal.addEventListener("abort", abort, { once: true });
      });
      const output = await Promise.race([cancelled, run()]);
      verified = true;
      failures = 0;
      const categorySuggestion = output.issueDetected === true
        ? input.categories.find(category => category.id === output.categoryId) ?? null : null;
      const { categoryId: _categoryId, ...fields } = output;
      return {
        ...fields,
        issueSummary: output.issueDetected === true ? output.issueSummary : null,
        titleSuggestion: output.issueDetected === true ? output.titleSuggestion : null,
        descriptionSuggestion: output.issueDetected === true ? output.descriptionSuggestion : null,
        severitySuggestion: output.issueDetected === true ? output.severitySuggestion : "UNKNOWN",
        analysisStatus: "COMPLETED", categorySuggestion,
        classificationStatus: categorySuggestion ? "SUGGESTED" : input.categories.length ? "NO_MATCH" : "REFERENCE_UNAVAILABLE",
        requiresReview: true, manualFallbackAvailable: true, schemaVersion: 1,
      };
    } catch (error) {
      if (!disconnect.aborted && !(error instanceof ApiError && error.status === 429)) {
        failures++;
        quota = error instanceof ProviderFailure && error.kind === "quota";
        if (quota || failures >= 3 || (error instanceof ProviderFailure && error.kind === "permanent")) {
          blockedUntil = Date.now() + 60_000;
        }
      }
      if (quota || (error instanceof ApiError && error.status === 429)) throw busy();
      throw aiUnavailable();
    } finally {
      signal.removeEventListener("abort", abort);
    }
  }
  function retryAfterSeconds() {
    return Math.max(0, Math.ceil((blockedUntil - Date.now()) / 1000));
  }
  return { status, start, analyze, retryAfterSeconds };
}
