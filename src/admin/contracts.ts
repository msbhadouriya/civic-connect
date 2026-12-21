import type { Database } from "../lib/database.types";

export type Status = Database["public"]["Enums"]["complaint_status"];
export type Priority = Database["public"]["Enums"]["complaint_priority"] | "unassessed";
export const statuses: Record<Status, string> = {
  submitted: "Submitted", pending: "Under Review", in_progress: "In Progress",
  resolved: "Resolved", reopened: "Reopened", rejected: "Rejected",
};
export const priorities: Record<Priority, string> = {
  low: "Low", medium: "Medium", high: "High", critical: "Critical", unassessed: "Unassessed",
};
export interface Complaint {
  id: string;
  title: string;
  category: string;
  status: Status;
  priority: Priority;
  submitted: string;
  department: string;
  citizen: string;
  location: string;
  point: [number, number];
  description: string;
  resolvedHours?: number;
}
export interface Activity {
  title: string; time: string; actor: string; detail: string;
}
export interface Notice {
  id: string; title: string; category: string; time: string; detail: string; read: boolean;
}
export const shortDate = (date: string) => new Date(date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
export const previewLink = (path = "/") => "#/admin-preview" + (path === "/" ? "" : path);
