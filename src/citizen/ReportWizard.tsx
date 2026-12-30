import { useEffect, useRef, useState } from "react";
import type { ComponentProps } from "react";
import CivicConnectApp from "../CivicConnectApp.jsx";
import { api, ClientApiError, errorMessage } from "./api";
import { casePath, getCategories } from "./live";
import type { Category } from "./live";
import { complaintUrl, requestLocation } from "./mock";
import { complaintOperation, evidenceOperation } from "./submission";

type LedgerProps = ComponentProps<typeof CivicConnectApp>;
type Receipt = { id: string; complaint_number: string; created_at: string };
type AiStatus = { status: string; automaticAnalysis?: boolean; retryAfterSeconds?: number };

function unavailable(ai: AiStatus) {
  if (!ai.automaticAnalysis || ai.status === "DISABLED" || ai.status === "CONFIGURATION_REQUIRED") {
    return { unavailable: true, message: "Automatic analysis is disabled or needs server configuration." };
  }
  return {
    unavailable: true,
    message: ai.status === "QUOTA_EXCEEDED" ? "The AI usage limit has been reached." : "AI analysis is temporarily unavailable.",
    retryAfterSeconds: ai.retryAfterSeconds,
  };
}

function lookupLocation() {
  return new Promise<{ lat: number; lng: number }>((resolve, reject) =>
    requestLocation(([lat, lng]) => resolve({ lat, lng }), message => reject(new Error(message))));
}

export default function ReportWizard({ owner, onSaved }: { owner: string; onSaved: () => void }) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [catalogueError, setCatalogueError] = useState("");
  const [attempt, retryCatalogue] = useState(0);
  const saved = useRef<Receipt | undefined>(undefined);
  const scans = useRef(new WeakMap<File, string>());

  useEffect(() => {
    const request = new AbortController();
    void getCategories(request.signal).then(setCategories, error => {
      if (!request.signal.aborted) setCatalogueError(errorMessage(error));
    });
    return () => request.abort();
  }, [attempt]);

  const analyzeImage: NonNullable<LedgerProps["analyzeImage"]> = async (file, { signal }) => {
    const ai = await api<AiStatus>("/ai/status", { signal });
    if (!ai.automaticAnalysis || !["AVAILABLE","CONFIGURED_UNVERIFIED"].includes(ai.status)) {
      return unavailable(ai);
    }
    const form = new FormData();
    form.append("file", file);
    let result: Awaited<ReturnType<NonNullable<LedgerProps["analyzeImage"]>>>;
    try {
      result = await api("/ai/analyze-image", { method: "POST", body: form, signal });
    } catch (error) {
      if (!(error instanceof ClientApiError)) throw error;
      if (error.code === "AI_LIMIT_REACHED" || error.code === "AI_UNAVAILABLE") {
        // A provider failure can start a cooldown after the initial status check.
        const current = await api<AiStatus>("/ai/status", {signal});
        if (current.retryAfterSeconds || current.status === "QUOTA_EXCEEDED") return unavailable(current);
        if (error.status === 429) return { unavailable: true, message: "Analysis is busy or your usage limit was reached. Please try later." };
        return { unavailable: true, message: "AI analysis could not finish.", retryAfterSeconds: 5 };
      }
      throw error;
    }
    if (result.existingComplaintId) return { existingComplaintUrl: complaintUrl(result.existingComplaintId) };
    if (result.photoHash) scans.current.set(file, result.photoHash);
    return result;
  };

  const submitReport: NonNullable<LedgerProps["submitReport"]> = async (report, { signal }) => {
    const category = categories.find(item => item.name === report.category);
    if (!category || !["low", "medium", "high", "critical"].includes(report.severity)) {
      throw new Error("Choose an approved complaint category and severity.");
    }
    if (!saved.current) {
      const storage = await api<{ available: boolean }>("/evidence/status", { signal })
        .catch(() => null);
      if (!storage?.available) {
        throw new Error("Private photo storage is unavailable. Your complaint has not been submitted. Please try again later.");
      }
    }
    const photoHash = scans.current.get(report.file);
    if (!photoHash) throw new Error("Scan the photo again before submitting.");
    const body = {
      photo_hash: photoHash,
      title: report.title.trim(), category_id: category.id, severity: report.severity,
      description: [report.description.trim(), report.notes.trim() && "Notes: " + report.notes.trim()].filter(Boolean).join("\n\n"),
      location_address: report.location.trim(), latitude: Number(report.lat), longitude: Number(report.lng),
    };
    const operation = await complaintOperation(owner, body);
    try {
      if (!saved.current) {
        saved.current = await api<Receipt>("/complaints", { method: "POST", body, key: operation.key, signal });
        onSaved();
      }
      const id = saved.current.id;
      const path = casePath(id);
      const evidenceKey = await evidenceOperation(owner, id, report.file);
      const form = new FormData();
      form.append("file", report.file);
      const evidence = await api<{ id: string }>(path + "/evidence", { method: "POST", body: form, key: evidenceKey, signal });
      const [record, confirmed] = await Promise.all([
        api<Receipt>(path, { signal }),
        api<{ id: string; evidence_type: string }[]>(path + "/evidence", { signal }),
      ]);
      if (record.id !== id || !confirmed.some(row => row.id === evidence.id && row.evidence_type === "initial_report")) {
        throw new Error("Private evidence could not be confirmed.");
      }
      saved.current = undefined;
      operation.clear();
      onSaved();
      return { reference: record.complaint_number, createdAt: record.created_at, trackingUrl: complaintUrl(id) };
    } catch (error) {
      if (!saved.current && error instanceof ClientApiError && error.status === 400) operation.clear();
      const message = saved.current
        ? "Complaint " + saved.current.complaint_number + " is saved. Retry to finish the private photo upload."
        : errorMessage(error);
      throw Object.assign(new Error(message), { partialSave: Boolean(saved.current) });
    }
  };

  return <>
    {catalogueError && <div role="alert" className="cp-card cp-stack">
      <p>{catalogueError}</p><button type="button" className="cp-secondary" onClick={() => {
        setCatalogueError(""); retryCatalogue(value => value + 1);
      }}>Retry Categories</button>
    </div>}
    <CivicConnectApp categories={categories} lookupLocation={lookupLocation}
      analyzeImage={analyzeImage}
      submitReport={submitReport} />
  </>;
}
