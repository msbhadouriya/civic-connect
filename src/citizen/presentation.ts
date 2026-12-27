import type { Complaint } from "./mock";
export function urgent(item: Complaint) {
  return item.priority === "Critical" && !["Rejected","Resolved"].includes(item.status);
}
