import type { createSupabaseClient } from "../config/supabase.ts";
import type { Database } from "../types/database.types.js";

export type SupabaseClientForRequest = ReturnType<typeof createSupabaseClient>;
export type Role = Database["public"]["Enums"]["civic_role"];
export type AccountStatus = Database["public"]["Enums"]["civic_account_status"];

export interface AuthIdentity {
  readonly id: string;
  readonly emailVerified: true;
  readonly role: Role;
  readonly accountStatus: AccountStatus;
}

export interface AuthContext {
  readonly user: AuthIdentity;
  readonly client: SupabaseClientForRequest;
}

declare global {
  namespace Express {
    interface Request {
      readonly auth?: AuthContext;
    }
  }
}
