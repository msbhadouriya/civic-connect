import { useEffect, useRef, useState } from "react";
import EvidencePhoto from "../citizen/EvidencePhoto";
import { getSupabaseClient } from "../lib/supabase";
import { Building2, Camera, ClipboardCheck, FileText, MapPin, ShieldCheck } from "lucide-react";
import { StatusBadge } from "./components";
import type { Status } from "./contracts";

type Review = {
  id: string; title: string; description: string; category: string; priority: string;
  version: string; verification: string; status: Status; department: string | null;
  location: string | null; lat: number | null; lng: number | null; routed: boolean;
  original: string | null; photos: string[];
};

export default function ComplaintReview({ reference, match, close, refresh }: {
  reference: string; match?: string | null; close: () => void; refresh: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [report, setReport] = useState<Review>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [department, setDepartment] = useState("");
  const [reason, setReason] = useState("");
  const [resolution, setResolution] = useState("");
  const [original, setOriginal] = useState(match ?? "");

  async function run(operation: string, detail?: string, signal?: AbortSignal) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await getSupabaseClient().rpc("civic_admin_review", {
        reference, operation, expected: report?.version, detail: detail?.trim(),
      }).abortSignal(signal ?? AbortSignal.timeout(20000));
      if (signal?.aborted) return;
      if (result.error || !result.data) {
        if (result.error?.code === "22023" && operation === "duplicate") {
          setNotice("Enter an earlier, non-rejected original complaint ID.");
          return;
        }
        throw new Error();
      }
      setReport(result.data as Review);
      setDepartment("");
      if (operation !== "read") {
        refresh();
        setNotice("Changes saved.");
      }
    } catch {
      if (!signal?.aborted) setError("Could not confirm the latest state. Reload before continuing.");
    } finally {
      if (!signal?.aborted) setBusy(false);
    }
  }

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    const controller = new AbortController();
    void run("read", undefined, controller.signal);
    return () => { controller.abort(); element.close(); };
  }, []);

  const verified = report?.verification === "verified" && report.status !== "reopened";
  return <dialog className="ad-review" ref={dialog} aria-labelledby="review-title"
    onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
    <div className="ad-review-head">
      <ClipboardCheck aria-hidden="true" />
      <h2 id="review-title">Complaint review <span>{reference}</span></h2>
      <button className="ad-button ad-secondary" disabled={busy} onClick={close}>Close</button>
    </div>
    {busy && <p role="status">Updating complaint…</p>}
    {error && <p role="alert">{error} <button className="ad-button" onClick={() => void run("read")}>Reload</button></p>}
    {report && <>
      <dl className="ad-review-fields">
        <div className="ad-review-wide"><dt><FileText />Complaint title</dt><dd className="ad-review-title">{report.title}</dd></div>
        <div className="ad-review-wide"><dt>Description</dt><dd>{report.description}</dd></div>
        <div><dt>Category</dt><dd>{report.category}</dd></div>
        <div><dt>Priority</dt><dd className="ad-review-value">{report.priority}</dd></div>
        <div><dt>Status</dt><dd><StatusBadge value={report.status}/></dd></div>
        <div><dt><ShieldCheck />Verification</dt><dd className="ad-review-value">{report.verification}</dd></div>
        <div><dt><MapPin />Location</dt><dd>{report.location || "Not provided"}</dd>
          {report.lat != null && report.lng != null && <><dt>Coordinates</dt><dd>{report.lat}, {report.lng}</dd></>}
        </div>
        <div><dt><Building2 />Department</dt><dd>{report.department ?? "Unassigned"}</dd></div>
        {report.original && <div className="ad-review-wide"><dt>Duplicate of</dt><dd>{report.original}</dd></div>}
      </dl>
      <section className="ad-review-evidence">
        <h3><Camera />Photo evidence</h3>
        {report.photos.length ? report.photos.map(id => <EvidencePhoto admin key={id} mediaId={id}
          complaintId={report.id} alt={"Complaint evidence for " + reference}/>) : <p>No photos attached.</p>}
      </section>
      {notice && <p role="status">{notice}</p>}
      {report.status !== "resolved" && report.status !== "rejected" &&
        <fieldset disabled={busy || !!error}>
          <legend>Review actions</legend>
          {!verified && <button className="ad-button" onClick={() => void run("verify")}>Verify complaint</button>}
          {verified && report.status === "pending" && <>
            {!report.routed && <div className="ad-actions">
              <label>Internal department<input value={department} maxLength={100} onChange={e => setDepartment(e.target.value)}/></label>
              <button className="ad-button" disabled={department.trim().length < 2} onClick={() => void run("assign", department)}>Assign department</button>
            </div>}
            {report.department && <button className="ad-button" onClick={() => void run("start")}>Mark In Progress</button>}
          </>}
          {verified && report.status === "in_progress" && <div className="ad-actions">
            <label>Resolution remarks for the citizen
              <textarea required maxLength={200} rows={3} value={resolution} onChange={e=>setResolution(e.target.value)}/>
            </label>
            <button className="ad-button" disabled={resolution.replace(/\s/g,"").length<5}
              onClick={() => { if (confirm("Mark " + reference + " resolved and notify the citizen?")) void run("resolve",resolution); }}>Mark Resolved</button>
          </div>}
          <details><summary>Reject or mark duplicate{match && " · Possible match " + match}</summary>
            <div className="ad-actions">
              <label>Reason sent to citizen<input maxLength={200} value={reason} onChange={e => setReason(e.target.value)}/></label>
              <button className="ad-button" disabled={!reason.trim()} onClick={() => {
                if (confirm("Reject " + reference + "?")) void run("reject", reason);
              }}>Reject</button>
            </div>
            <div className="ad-actions">
              <label>Original complaint ID<input maxLength={60} value={original} onChange={e => setOriginal(e.target.value)}/></label>
              <button className="ad-button" disabled={!original.trim()} onClick={() => {
                if (confirm("Close " + reference + " as a duplicate of " + original + "?")) void run("duplicate", original);
              }}>Mark duplicate</button>
            </div>
          </details>
        </fieldset>}
    </>}
  </dialog>;
}
