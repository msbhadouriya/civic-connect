import { getSupabaseClient } from "../lib/supabase";

function apiBase() {
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(window.location.hostname);
  const configured = import.meta.env.VITE_API_BASE_URL?.trim();
  if (!local && !configured) {
    throw new ClientApiError(503, "API_CONFIG", "The website API address is missing. Set VITE_API_BASE_URL and rebuild.");
  }
  const base = new URL(configured || "http://127.0.0.1:5000/api/v1");
  if (base.username || base.password || base.search || base.hash ||
      (base.protocol !== "https:" && !(local && base.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(base.hostname)))) {
    throw new Error("Invalid Civic Connect API URL.");
  }
  return base;
}

export class ClientApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly requestId?: string) {
    super(message);
  }
}

export async function api<T>(path: string, options: {
  signal?: AbortSignal; method?: "GET" | "POST" | "PATCH" | "DELETE"; body?: object | FormData;
  key?: string; download?: boolean;
} = {}): Promise<T> {
  if (!path.startsWith("/") || path.includes("\\")) throw new Error("Invalid API route.");
  const base = apiBase();
  const url = new URL(base.href.replace(/\/$/, "") + path);
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname.replace(/\/$/, "") + "/")) {
    throw new Error("Invalid API route.");
  }
  const auth = getSupabaseClient().auth;
  const { data: { session } } = await auth.getSession();
  if (!session) throw new ClientApiError(401, "AUTH_REQUIRED", "Sign in again to continue.");
  // The first identity check can wake a sleeping Render instance.
  const timeout = AbortSignal.timeout(path === "/auth/me" ? 75_000 :
    options.body instanceof FormData ? 35_000 : 15_000);
  const signal = options.signal ? AbortSignal.any([timeout, options.signal]) : timeout;
  const method = options.method ?? "GET";
  const headers = new Headers();
  const form = options.body instanceof FormData ? options.body : undefined;
  if (options.body && !form) headers.set("Content-Type", "application/json");
  if (options.key) headers.set("Idempotency-Key", options.key);
  const send = (token: string) => {
    headers.set("Authorization", "Bearer " + token);
    return fetch(url, { method, headers, body: form ?? (options.body ? JSON.stringify(options.body) : undefined),
      signal, cache: "no-store", redirect: "error", credentials: "omit" });
  };
  let response = await send(session.access_token);
  if (response.status === 401 && method === "GET" && !signal.aborted) {
    const current = await auth.getSession();
    if (current.data.session?.user.id === session.user.id) {
      const refreshed = await auth.refreshSession();
      if (refreshed.data.session?.user.id === session.user.id) response = await send(refreshed.data.session.access_token);
    }
  }
  if (options.download && response.ok) {
    if (response.headers.get("content-type")?.split(";")[0] !== "image/webp") throw new Error("Invalid evidence response.");
    return await response.blob() as T;
  }
  const json = await response.json().catch(() => null);
  if (!response.ok || json?.success !== true || !Object.prototype.hasOwnProperty.call(json, "data")) {
    throw new ClientApiError(response.status, json?.error?.code ?? "INVALID_RESPONSE",
      response.status === 401 ? "Your session expired. Sign in again to continue." :
        json?.error?.message ?? "The Civic Connect service did not respond as expected.",
      response.headers.get("x-request-id") ?? undefined);
  }
  return json.data as T;
}

export function errorMessage(error: unknown) {
  if (!(error instanceof ClientApiError)) return "The request could not be completed. Check your connection and try again.";
  return error.message + (error.requestId ? " Reference: " + error.requestId : "");
}
