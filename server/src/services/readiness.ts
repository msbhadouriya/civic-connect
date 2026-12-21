import type { ProbeResult } from "../config/supabase.ts";

export type DependencyProbe = (signal: AbortSignal) => Promise<ProbeResult>;

export function createReadinessCheck(probe: DependencyProbe, timeoutMs: number) {
  let cached: { result: ProbeResult; expiresAt: number } | undefined;
  let pending: Promise<ProbeResult> | undefined;

  async function run(): Promise<ProbeResult> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeout = new Promise<ProbeResult>(resolve => {
        timer = setTimeout(() => {
          resolve("timeout");
          controller.abort();
        }, timeoutMs);
      });
      return await Promise.race([timeout, Promise.resolve().then(() => probe(controller.signal))]);
    } catch {
      return "network";
    } finally {
      clearTimeout(timer);
    }
  }

  return function check(): Promise<ProbeResult> {
    if (cached && Date.now() < cached.expiresAt) return Promise.resolve(cached.result);
    pending ??= run().then(result => {
      cached = { result, expiresAt: Date.now() + 2000 };
      pending = undefined;
      return result;
    });
    return pending;
  };
}
