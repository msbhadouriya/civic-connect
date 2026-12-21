import { z } from "zod";
import type { SupabaseClientForRequest } from "./types.ts";
import { ApiError } from "../middleware/errors.ts";
import { dependencyUnavailable } from "./provider.ts";
import { invalidToken, uuid } from "./token.ts";

const profile = z.object({
  id: uuid,
  role: z.enum(["citizen", "admin"]),
  account_status: z.enum(["active", "suspended", "disabled"]),
});

export function profileUnavailable() {
  return new ApiError(403, "PROFILE_NOT_AVAILABLE", "Account authorization is unavailable.");
}

export async function loadOwnProfile(client: SupabaseClientForRequest, id: string, signal: AbortSignal): Promise<unknown> {
  const { data, error, status } = await client.from("profiles").select("id,role,account_status")
    .eq("id", id).abortSignal(signal).maybeSingle().retry(false);
  if (signal.aborted) throw dependencyUnavailable("authorization", true);
  if (!error) return data;
  if (error.code === "PGRST303" || error.code === "PGRST301") throw invalidToken();
  if (error.code === "42501") throw profileUnavailable();
  if (status === 403) throw profileUnavailable();
  throw dependencyUnavailable("authorization");
}

export function trustedProfile(value: unknown, id: string) {
  const parsed = profile.safeParse(value);
  if (!parsed.success || parsed.data.id !== id) throw profileUnavailable();
  return parsed.data;
}
