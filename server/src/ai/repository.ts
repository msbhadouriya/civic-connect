export interface AiAnalysisReceipt {
  operationId: string;
  complaintId: string;
  citizenId: string;
  model: string;
  categoryId: string | null;
  severity: "LOW" | "MODERATE" | "HIGH" | "POTENTIALLY_URGENT" | "UNKNOWN";
  durationMs: number;
}

// Runtime wiring requires a separately approved identity restricted to store_ai_receipt.
export interface TrustedAiAnalysisRepository {
  save(receipt: AiAnalysisReceipt, signal: AbortSignal): Promise<string>;
}
