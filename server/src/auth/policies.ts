import type { Request, RequestHandler } from "express";
import { ApiError } from "../middleware/errors.ts";
import { uuid } from "./token.ts";
import type { AuthContext, AuthIdentity } from "./types.ts";

const validRoles = new Set(["citizen", "admin"]);
const validStatuses = new Set(["active", "suspended", "disabled"]);

export function authenticatedContext(req: Pick<Request, "auth">): AuthContext {
  const context = req.auth;
  if (!context) throw new ApiError(401, "AUTH_REQUIRED", "Authentication is required.");
  const { user } = context;
  if (user.emailVerified !== true || !validRoles.has(user.role) || !validStatuses.has(user.accountStatus)) {
    throw new ApiError(403, "FORBIDDEN", "Access is denied.");
  }
  return context;
}

export function requireActiveAccount(user: AuthIdentity): void {
  if (user.accountStatus !== "active") {
    throw new ApiError(403, "ACCOUNT_RESTRICTED", "This account is restricted.");
  }
}

export function requireCitizen(user: AuthIdentity): void {
  if (user.role !== "citizen") throw new ApiError(403, "FORBIDDEN", "Access is denied.");
}

export const requireCitizenRead: RequestHandler = (req, _res, next) => {
  requireCitizen(authenticatedContext(req).user);
  next();
};

export const requireCitizenMutation: RequestHandler = (req, _res, next) => {
  const { user } = authenticatedContext(req);
  requireCitizen(user);
  requireActiveAccount(user);
  next();
};

export const requireAdmin: RequestHandler = (req, _res, next) => {
  const { user } = authenticatedContext(req);
  if (user.role !== "admin") throw new ApiError(403, "FORBIDDEN", "Access is denied.");
  requireActiveAccount(user);
  next();
};

// Repository results must come from trusted, RLS-scoped queries; null includes withheld rows.
export function requireOwnedResource(req: Pick<Request, "auth">, record: { ownerId: unknown } | null): void {
  const { user } = authenticatedContext(req);
  if (!record || !uuid.safeParse(record.ownerId).success || record.ownerId !== user.id) {
    throw new ApiError(404, "NOT_FOUND", "Resource not found.");
  }
}
