import type { Request } from "express";
import { z } from "zod";
import { ApiError } from "../middleware/errors.ts";

export const uuid = z.string().regex(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i);

export function readBearer(req: Pick<Request, "headersDistinct">): string {
  const values = req.headersDistinct.authorization;
  if (!values) throw new ApiError(401, "AUTH_REQUIRED", "Authentication is required.");
  const value = values[0];
  if (values.length !== 1 || !value || value.length > 8200) {
    throw new ApiError(401, "INVALID_AUTHORIZATION_HEADER", "A single Bearer access token is required.");
  }
  const token = /^Bearer +([^\s,]+)$/i.exec(value)?.[1];
  if (!token) throw new ApiError(401, "INVALID_AUTHORIZATION_HEADER", "A single Bearer access token is required.");
  if (token.length > 8192 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) throw invalidToken();
  return token;
}

export function invalidToken() {
  return new ApiError(401, "INVALID_ACCESS_TOKEN", "The access token is invalid.");
}

export function expiredToken() {
  return new ApiError(401, "TOKEN_EXPIRED", "The access token has expired.");
}

const claims = z.object({
  iss: z.string(),
  sub: uuid,
  aud: z.union([z.string(), z.array(z.string())]),
  role: z.literal("authenticated"),
  exp: z.number().int(),
});

// Only inspect claims after Supabase Auth has verified this exact token.
export function enforceVerifiedClaims(token: string, issuer: string, userId: string) {
  let raw: unknown;
  try {
    raw = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
  } catch {
    throw invalidToken();
  }
  const parsed = claims.safeParse(raw);
  if (!parsed.success) throw invalidToken();
  const { iss, sub, aud, exp } = parsed.data;
  if (iss !== issuer || sub !== userId || !(typeof aud === "string" ? aud === "authenticated" : aud.includes("authenticated"))) {
    throw invalidToken();
  }
  if (exp <= Date.now() / 1000) throw expiredToken();
}
