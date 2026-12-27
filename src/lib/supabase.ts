import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "./database.types";

function config() {
  const url = import.meta.env.VITE_SUPABASE_URL?.trim();
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

  if (!url || !URL.canParse(url) || !/^https?:\/\//i.test(url) ||
      new URL(url).hostname === "your-project-ref.supabase.co" ||
      !key?.startsWith("sb_publishable_")) {
    throw new Error("Set VITE_SUPABASE_URL and a publishable VITE_SUPABASE_PUBLISHABLE_KEY.");
  }
  return { url, key };
}

let client: SupabaseClient<Database> | undefined;

export function getSupabaseClient(): SupabaseClient<Database> {
  if (client) return client;

  const { url, key } = config();
  client = createClient<Database>(url, key, {
    auth: {
      flowType: "pkce",
      // Only the configured development Site URL accepts extra callback parameters.
      experimental: { appendPkceFlowIdToRedirects: location.origin === "http://127.0.0.1:5173" },
      autoRefreshToken: true,
      detectSessionInUrl: false,
      persistSession: true,
    },
  });
  return client;
}

export async function googleSignInAvailable() {
  const { url, key } = config();
  const response = await fetch(new URL("/auth/v1/settings", url), {
    headers: { apikey: key },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("Auth settings unavailable");
  const settings = await response.json();
  return settings?.external?.google === true;
}

