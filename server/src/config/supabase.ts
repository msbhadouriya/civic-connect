import { createClient } from "@supabase/supabase-js";
import type { Database } from "../types/database.types.js";
import type { Config } from "./env.ts";

type SupabaseConfig = Pick<Config, "SUPABASE_URL" | "SUPABASE_PUBLISHABLE_KEY">;

export function createSupabaseClient(config: SupabaseConfig, accessToken?: () => Promise<string | null>,
  transport: typeof fetch = fetch) {
  return createClient<Database>(config.SUPABASE_URL, config.SUPABASE_PUBLISHABLE_KEY, {
    global: { fetch: (input, init) => transport(input, { ...init, redirect: "error" }) },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    ...(accessToken ? { accessToken } : {}),
  });
}

export type ProbeResult = "ready" | "network" | "timeout" | "credential_rejected" | "upstream_status" | "invalid_response";

export async function probeSupabase(config: SupabaseConfig, signal: AbortSignal,
  request: typeof fetch = fetch): Promise<ProbeResult> {
  try {
    const response = await request(new URL("/auth/v1/settings", config.SUPABASE_URL), {
      headers: { apikey: config.SUPABASE_PUBLISHABLE_KEY },
      redirect: "error",
      signal,
    });
    if (!response.ok) {
      await response.body?.cancel();
      return [401, 403].includes(response.status) ? "credential_rejected" : "upstream_status";
    }
    if (!response.headers.get("content-type")?.toLowerCase().includes("application/json")) {
      await response.body?.cancel();
      return "invalid_response";
    }
    const data: unknown = await response.json().catch(() => null);
    if (signal.aborted) return "timeout";
    return data !== null && typeof data === "object" && "mailer_autoconfirm" in data
      && typeof data.mailer_autoconfirm === "boolean" ? "ready" : "invalid_response";
  } catch {
    return signal.aborted ? "timeout" : "network";
  }
}
