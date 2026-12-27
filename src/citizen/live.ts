import { api } from "./api";
import { getSupabaseClient } from "../lib/supabase";
import type { Complaint, Coordinates, Notice, Status } from "./mock";

export type Category = { id: string; name: string };
type CaseStatus = "submitted" | "pending" | "in_progress" | "resolved" | "reopened" | "rejected";
const priorities = { low:"Low", medium:"Medium", high:"High", critical:"Critical" } as const;
type Summary = { id: string; complaint_number: string; title: string; category_id: string; status: CaseStatus; reported_at: string; priority: keyof typeof priorities;
  latitude: number | null; longitude: number | null; location_address: string | null };
type Detail = Summary & { description: string; category: Category | null };
type Timeline = { id: string; status: CaseStatus; previousStatus: CaseStatus | null; createdAt: string };
export const labels: Record<CaseStatus, Status> = {
  submitted: "Submitted", pending: "Pending", in_progress: "In Progress", resolved: "Resolved", reopened: "Reopened", rejected: "Rejected",
};
export const casePath = (id: string) => "/complaints/" + encodeURIComponent(id);
export const getCategories = (signal?: AbortSignal) => api<Category[]>("/complaint-categories", { signal });

export async function ownedReports(owner: string, signal: AbortSignal): Promise<Complaint[]> {
  const categories = new Map((await getCategories(signal).catch(() => [])).map(c => [c.id, c.name]));
  const reports: Complaint[] = [];
  for (let page = 1; page <= 5; page++) {
    const result = await api<{ items: Summary[]; pagination: { hasMore: boolean } }>("/complaints?limit=50&page=" + page, { signal });
    reports.push(...result.items.map((row): Complaint => ({ id: row.id, reference: row.complaint_number, title: row.title,
      category: categories.get(row.category_id) ?? "Category unavailable", status: labels[row.status], description: "",
      coordinates: row.latitude != null && row.longitude != null ? [row.latitude,row.longitude] : undefined,
      photo: "", location: row.location_address || "See complaint details", created: row.reported_at, department: "", priority: priorities[row.priority] ?? "Unavailable", owner, history: [] })));
    if (!result.pagination.hasMore) break;
  }
  return reports;
}

export async function publicReports(coords: Coordinates, signal: AbortSignal): Promise<Complaint[]> {
  const query = new URLSearchParams({ latitude: String(coords[0]), longitude: String(coords[1]), radiusMeters: "5000" });
  const [categories, result] = await Promise.all([getCategories(signal).catch(() => []),
    api<{ items: { id: string; title: string; categoryId: string; status: CaseStatus;
      location: { latitude: number; longitude: number } }[] }>("/geospatial/nearby?" + query, { signal })]);
  const names = new Map(categories.map(c => [c.id, c.name]));
  return result.items.map(row => ({
    id: row.id, title: row.title, category: names.get(row.categoryId) ?? "Category unavailable", status: labels[row.status],
    description: "", photo: "", location: "Approximate public location", created: "", priority: "Unavailable", department: "",
    coordinates: [row.location.latitude, row.location.longitude], history: [], public: true,
  }));
}

export async function notifications(owner: string, signal: AbortSignal): Promise<Notice[]> {
  const { items } = await api<{ items: { id: string; complaintId: string | null; message: string; createdAt: string; isRead: boolean }[] }>(
    "/notifications?limit=100", { signal });
  return items.map(n => ({ id: n.id, owner, complaintId: n.complaintId ?? "", detail: n.message, created: n.createdAt, read: n.isRead }));
}

export async function readReport(id: string, owner: string, signal: AbortSignal): Promise<Complaint> {
  const path = casePath(id);
  const row = await api<Detail>(path, { signal });
  const [timeline, tracking, review] = await Promise.allSettled([
    api<{ items: Timeline[] }>(path + "/status-history?limit=100", { signal }),
    api<{ department: { name: string } | null; routingState: string }>(path + "/tracking", { signal }),
    getSupabaseClient().rpc("civic_review_state", { case_id: id }).abortSignal(signal),
  ]);
  const state = review.status === "fulfilled" ? review.value.data as { verification:string; department:string|null; duplicate:boolean } | null : null;
  return {
    id, reference: row.complaint_number, title: row.title, owner, description: row.description, photo: "",
    category: row.category?.name ?? "Category unavailable", status: labels[row.status], priority: priorities[row.priority] ?? "Unavailable",
    coordinates: row.latitude != null && row.longitude != null ? [row.latitude, row.longitude] : undefined,
    location: row.location_address ?? "No address recorded", created: row.reported_at,
    verification: state?.duplicate ? "Duplicate" : state?.verification,
    department: state?.department ?? (tracking.status === "fulfilled" ? (tracking.value.department?.name ?? "Pending review") : "Routing temporarily unavailable"),
    history: timeline.status === "fulfilled" ? timeline.value.items.map(item => ({
      status: labels[item.status], at: item.createdAt, description: item.previousStatus ? "Status updated" : "Complaint submitted",
    })) : [],
  };
}
