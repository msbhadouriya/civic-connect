import { randomUUID } from "node:crypto";
import { z } from "zod";
import { uuid } from "../auth/token.ts";
import { ApiError } from "../middleware/errors.ts";
import { routingReason } from "./contract.ts";

type Transport = {
  probe(signal: AbortSignal): Promise<boolean>;
  assign(input: { complaintId: string; operationId: string }, signal: AbortSignal): Promise<unknown>;
};

const outcome = z.object({
  state: z.enum(["ASSIGNED", "ALREADY_ASSIGNED", "ROUTING_DISABLED", "INELIGIBLE_COMPLAINT_STATE",
    "PENDING_JURISDICTION", "AMBIGUOUS_JURISDICTION", "PENDING_MAPPING", "AMBIGUOUS_MAPPING", "DEPARTMENT_INELIGIBLE"]),
  reason: routingReason,
});

export function createTrustedRouting(options: { enabled: boolean; timeoutMs: number; transport?: Transport }) {
  const unavailable = () => new ApiError(503, "TRUSTED_ROUTING_UNAVAILABLE", "Trusted routing is unavailable.");

  async function execute<T>(action: (transport: Transport, signal: AbortSignal) => Promise<T>): Promise<T> {
    const { enabled, transport, timeoutMs } = options;
    if (!enabled || !transport || !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60_000) {
      throw unavailable();
    }
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const deadline = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(unavailable());
        }, timeoutMs);
      });
      return await Promise.race([deadline, action(transport, controller.signal)]);
    } catch {
      throw unavailable();
    } finally {
      clearTimeout(timer);
    }
  }

  const verify = async (transport: Transport, signal: AbortSignal) => {
    if (await transport.probe(signal) !== true) throw unavailable();
  };

  return {
    probe: () => execute(verify),
    assign(complaintId: string) {
      if (!uuid.safeParse(complaintId).success) throw new ApiError(400, "VALIDATION_ERROR", "Invalid complaint ID.");
      return execute(async (transport, signal) => {
        await verify(transport, signal);
        signal.throwIfAborted();
        const result = await transport.assign({ complaintId, operationId: randomUUID() }, signal);
        return outcome.parse(result);
      });
    },
  };
}
