import type { Config } from "../config/env.ts";
import { createSupabaseClient } from "../config/supabase.ts";
import { ApiError } from "../middleware/errors.ts";
import { enforceVerifiedClaims, expiredToken, invalidToken, uuid } from "./token.ts";

export function dependencyUnavailable(stage: "authentication" | "authorization", timeout = false) {
  const code = stage === "authentication" ? "AUTH_SERVICE_UNAVAILABLE" : "AUTHORIZATION_SERVICE_UNAVAILABLE";
  return new ApiError(503, code, "Authentication is temporarily unavailable.", timeout ? "timeout" : "dependency");
}

const rejectedCredentials = new Set([
  "bad_jwt", "session_not_found", "user_not_found", "invalid_credentials", "no_authorization",
]);

export function makeVerifier(config: Config, transport: typeof fetch = fetch) {
  return async (token: string, signal: AbortSignal): Promise<unknown> => {
    const client = createSupabaseClient(config, undefined, (input, init) =>
      transport(input, { ...init, signal, redirect: "error" }));
    const { data, error } = await client.auth.getUser(token);
    if (signal.aborted) throw dependencyUnavailable("authentication", true);
    if (error) {
      if (error.code === "session_expired") throw expiredToken();
      if (error.code === "email_not_confirmed") {
        throw new ApiError(403, "EMAIL_NOT_VERIFIED", "Email verification is required.");
      }
      if (error.code === "user_banned") throw new ApiError(403, "ACCOUNT_RESTRICTED", "This account is restricted.");
      if (rejectedCredentials.has(error.code ?? "") || error.name === "AuthSessionMissingError" ||
          ((error.status === 401 || error.status === 403) && error.name === "AuthApiError" && !error.code)) {
        throw invalidToken();
      }
      throw dependencyUnavailable("authentication");
    }
    return data.user;
  };
}

export function verifiedIdentity(result: unknown, token: string, issuer: string): string {
  if (result === null || typeof result !== "object" || !("id" in result)) {
    throw dependencyUnavailable("authentication");
  }
  const id = uuid.safeParse(result.id);
  if (!id.success) throw invalidToken();
  enforceVerifiedClaims(token, issuer, id.data);

  if ("banned_until" in result && typeof result.banned_until === "string" &&
      Date.parse(result.banned_until) > Date.now()) {
    throw new ApiError(403, "ACCOUNT_RESTRICTED", "This account is restricted.");
  }
  if (!("email" in result) || typeof result.email !== "string" || !result.email ||
      !("email_confirmed_at" in result) || typeof result.email_confirmed_at !== "string" ||
      !Number.isFinite(Date.parse(result.email_confirmed_at))) {
    throw new ApiError(403, "EMAIL_NOT_VERIFIED", "Email verification is required.");
  }
  return id.data;
}
