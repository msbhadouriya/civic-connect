import { randomUUID } from "node:crypto";
import { loadEnv } from "vite";

const ref = "kvkucyelmhucimsklnrl";
const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } =
  loadEnv("development", process.cwd(), "VITE_");
if (new URL(url).origin !== `https://${ref}.supabase.co` || !key?.startsWith("sb_publishable_")) {
  throw new Error("Expected the linked Civic Connect URL and a publishable key.");
}

const id = randomUUID();
const point = { p_latitude: 23.26, p_longitude: 77.41 };
const rpc = {
  civic_public_issues: {},
  civic_public_nearby_issues: point,
  calculate_distance_meters: {
    p_first_latitude: 0, p_first_longitude: 0, p_second_latitude: 1, p_second_longitude: 1,
  },
  find_nearby_complaints: point,
  find_duplicate_candidates: { ...point, p_category_id: id },
  identify_jurisdiction: point,
  civic_mark_notifications_read: { p_notification_id: id },
  civic_submit_feedback: { p_complaint_id: id, p_rating: 4 },
  civic_submit_feedback_once: { p_complaint_id: id, p_rating: 4 },
  civic_citizen_support: { case_id: id },
  civic_reopen_once: { case_id: id, reason: "Synthetic authorization probe", operation: id },
  civic_reopen_complaint: { p_complaint_id: id, p_reason: "Synthetic authorization probe" },
  civic_set_complaint_support: { p_complaint_id: id, p_supported: true },
  civic_transition_complaint: { p_complaint_id: id, p_expected: "submitted", p_next: "in_progress" },
  civic_set_avatar: { expected_path: null, new_path: null },
  civic_create_complaint: {
    p_idempotency_key: randomUUID(), p_title: "Authorization probe",
    p_description: "Synthetic expected-denial request", p_category_id: id,
  },
  civic_reserve_evidence: {
    actor_id: id, case_id: id, request_key: randomUUID(), kind: "initial_report",
    source_hash: "a".repeat(64), derivative_hash: "a".repeat(64), source_mime: "image/png",
    source_size: 1, source_width: 1, source_height: 1, derivative_size: 1, out_width: 1, out_height: 1,
  },
  civic_finalize_evidence: { actor_id: id, case_id: id, operation: id, confirmed_hash: "a".repeat(64) },
  civic_flag_evidence_recovery: { actor_id: id, case_id: id, operation: id },
  civic_inspect_evidence_recovery: { max_rows: 1 },
  civic_resolve_evidence_download: { actor_id: id, case_id: id, media: id },
  civic_geo_distance: { origin_lat: 0, origin_lng: 0, destination_lat: 0, destination_lng: 1 },
  civic_geo_public_candidates: { case_id: id },
  civic_geo_complaint_jurisdiction: { case_id: id },
  civic_department_directory: { p_limit: 1 },
  civic_complaint_routing: { case_id: id },
  civic_complaint_routing_history: { case_id: id, p_limit: 1 },
};
const tables = [
  "profiles", "complaints", "complaint_media", "complaint_status_history",
  "notifications", "feedback", "complaint_supports", "ai_analysis_logs",
];

async function probe(path, body) {
  const res = await fetch(new URL(path, url), {
    headers: { apikey: key, "content-type": "application/json" },
    method: body === undefined ? "GET" : "POST",
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  const result = await res.json().catch(() => ({}));
  return { status: res.status, code: result.code ?? result.error ?? result.statusCode ?? "unknown", result };
}

async function expectDenied(path, body, label) {
  const { status, code } = await probe(path, body);
  const denied = code === "42501" && [401, 403].includes(status);
  console.log(JSON.stringify({ label, status, code, denied }));
  if (!denied) process.exitCode = 1;
}

for (const table of tables) {
  await expectDenied(`/rest/v1/${table}?select=id&limit=1`, undefined, table);
}
for (const [name, body] of Object.entries(rpc)) {
  await expectDenied(`/rest/v1/rpc/${name}`, body, name);
}
for (const bucket of ["avatars", "complaint-evidence", "additional-evidence", "resolution-evidence"]) {
  const fixture = `${bucket}/${id}/${randomUUID()}.png`;
  for (const [operation, path, body] of [
    ["download", `/storage/v1/object/authenticated/${fixture}`, undefined],
    ["sign", `/storage/v1/object/sign/${fixture}`, { expiresIn: 60 }],
    ["signed upload", `/storage/v1/object/upload/sign/${fixture}`, {}],
  ]) {
    const { status, code } = await probe(path, body);
    const denied = code === "AccessDenied" && [400, 401, 403].includes(status);
    const absent = operation !== "signed upload" && code === "NoSuchKey" && [400, 404].includes(status);
    console.log(JSON.stringify({ label: `${bucket} ${operation}`, status, code, denied, absent }));
    if (!denied && !absent) process.exitCode = 1;
  }
}
const { status, result: settings } = await probe("/auth/v1/settings");
const confirmationRequired = status === 200 && settings.mailer_autoconfirm === false;
console.log(JSON.stringify({ label: "Auth settings", status, confirmationRequired, googleEnabled: settings.external?.google === true }));
if (!confirmationRequired) process.exitCode = 1;
