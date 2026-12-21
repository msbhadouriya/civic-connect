import type { RequestHandler } from "express";
import type { Logger } from "pino";
import type { Config } from "../config/env.ts";
import { createSupabaseClient } from "../config/supabase.ts";
import { ApiError } from "../middleware/errors.ts";
import { dependencyUnavailable, makeVerifier, verifiedIdentity } from "./provider.ts";
import { loadOwnProfile, trustedProfile } from "./profile.ts";
import { readBearer } from "./token.ts";
import type { AuthIdentity, SupabaseClientForRequest } from "./types.ts";

export interface AuthDependencies {
  verify?: (token: string, signal: AbortSignal) => Promise<unknown>;
  createClient?: (token: string) => SupabaseClientForRequest;
  getProfile?: (client: SupabaseClientForRequest, id: string, signal: AbortSignal) => Promise<unknown>;
}

async function bounded<T>(signal: AbortSignal, stage: "authentication" | "authorization",
  operation: () => Promise<T>): Promise<T> {
  const failure = () => dependencyUnavailable(stage, signal.reason?.name === "TimeoutError");
  if (signal.aborted) throw failure();
  let abort: (() => void) | undefined;
  try {
    const canceled = new Promise<never>((_resolve, reject) => {
      abort = () => reject(failure());
      signal.addEventListener("abort", abort, { once: true });
    });
    return await Promise.race([canceled, operation()]);
  } catch (error) {
    if (signal.aborted) throw failure();
    if (error instanceof ApiError) throw error;
    throw dependencyUnavailable(stage);
  } finally {
    if (abort) signal.removeEventListener("abort", abort);
  }
}

export function authenticate(config: Config, logger: Logger, overrides: AuthDependencies = {}): RequestHandler {
  const verify = overrides.verify ?? makeVerifier(config);
  const createClient = overrides.createClient ?? (token => createSupabaseClient(config, async () => token));
  const getProfile = overrides.getProfile ?? loadOwnProfile;
  const issuer = new URL("/auth/v1", config.SUPABASE_URL).href;

  return async (req, res, next) => {
    const disconnect = new AbortController();
    const close = () => disconnect.abort();
    res.once("close", close);
    res.setHeader("Cache-Control", "no-store");
    const requestId = res.locals.requestId;
    const signal = AbortSignal.any([disconnect.signal, AbortSignal.timeout(config.AUTH_VERIFY_TIMEOUT_MS)]);
    try {
      const token = readBearer(req);
      const user = await bounded(signal, "authentication", () => verify(token, signal));
      const id = verifiedIdentity(user, token, issuer);
      const client = createClient(token);
      const record = await bounded(signal, "authorization", () => getProfile(client, id, signal));
      const profile = trustedProfile(record, id);
      const identity: AuthIdentity = Object.freeze({
        id, emailVerified: true, role: profile.role, accountStatus: profile.account_status,
      });
      // Credentials remain in the SDK callback closure; the entire context is non-enumerable.
      Object.defineProperty(req, "auth", { value: Object.freeze({ user: identity, client }) });
      logger.info({ requestId, outcome: "verified" }, "authentication");
    } catch (error) {
      if (res.destroyed) return;
      const failure = error instanceof ApiError ? error : undefined;
      logger.warn({ requestId, outcome: failure?.code ?? "INTERNAL_SERVER_ERROR", reason: failure?.reason }, "authentication");
      throw error;
    } finally {
      res.off("close", close);
    }
    if (!res.destroyed) next();
  };
}
