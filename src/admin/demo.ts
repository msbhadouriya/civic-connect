import type { Activity, Complaint, Notice, Priority, Status } from "./contracts";

export const categories = [
  "Roads & Potholes", "Garbage & Waste Management", "Streetlights", "Water Supply", "Drainage & Sewage",
  "Public Infrastructure", "Traffic & Road Safety", "Sanitation & Public Hygiene", "Parks & Public Spaces",
  "Electrical Infrastructure", "Environmental Issues", "Other Civic Issues",
] as const;
const titles = [
  "Road surface damage near North Junction", "Waste collection overflow at Market Square",
  "Streetlight outage along Linden Walk", "Water leak near West Court", "Drain blocked at Garden Lane",
  "Damaged public walkway", "Loose traffic sign at East Circle", "Public washroom needs cleaning",
  "Damaged bench at Meadow Park", "Bent pole at South Crossing", "Litter on the canal bank",
  "Damaged notice board in River Quarter",
];
const workflow: Status[] = ["submitted", "pending", "in_progress", "resolved", "reopened", "rejected"];
const urgency: Priority[] = ["high", "medium", "low", "medium", "critical", "unassessed"];
const offsets = [0,0,0,1,2,2,3,4,5,6,7,8,10,10,11,14,15,15,16,16,17,18,19,19,20,22,23,24,25,27,29,30,31,33,34,35];
const subjects = [0,1,2,0,3,4,5,1,0,6,7,2,8,0,9,1,3,4,10,0,2,5,11,1,4,7,0,8,2,6,0,9,3,4,1,2];
export const departments = ["Public Spaces Desk", "Surface Works Desk", "Utilities Desk"];
export const districts = ["North Quarter", "West Quarter", "East Quarter", "South Quarter"];
export const complaints: Complaint[] = offsets.map((offset, i) => {
  const status = workflow[[0,1,2,2,3,3,3,0,1,2,4,5][i % 12]];
  const date = new Date(Date.UTC(2026, 11, 10 - offset, 12 - i % 8));
  const location = districts[i % districts.length];
  return {
    id: "DEMO-" + String(1042 - i), title: titles[subjects[i]], category: categories[subjects[i]],
    status, priority: urgency[(i + Math.floor(i / 5)) % urgency.length], submitted: date.toISOString(),
    citizen: "Sample Citizen " + (1 + i % 8), location,
    department: status === "submitted" || status === "pending" || status === "rejected" ? "" : departments[i % departments.length],
    point: [25 + (i * 13 % 68), 25 + (i * 23 % 104)],
    description: "Synthetic fixture for reviewing the complaint workflow and its evidence interface.",
    resolvedHours: status === "resolved" ? 18 + i : undefined,
  };
});
export const citizens = Array.from({ length: 8 }, (_, i) => ({
  id: "C-" + (i + 1), name: "Sample Citizen " + (i + 1), state: i === 6 ? "Suspended" : i === 7 ? "Disabled" : "Active",
  date: new Date(Date.UTC(2026, 9, 2 + i * 3)).toISOString(),
}));
export const audit: (Activity & { target: string; outcome: string })[] = complaints.slice(0, 19).map((c, i) => ({
  title: ["Complaint recorded", "Evidence reviewed", "Queue checked"][i % 3], time: c.submitted, target: c.id,
  actor: ["Preview system", "Sample reviewer", "Sample coordinator"][i % 3],
  outcome: i % 5 === 4 ? "Flagged" : "Recorded",
  detail: "Illustrative activity for " + c.id + ".",
}));
export const demoNotices: Notice[] = complaints.slice(0, 7).map((c, i) => ({
  id: c.id, title: c.title, time: c.submitted, category: i % 2 ? "Queue" : "Complaint",
  detail: "Sample update for " + c.id + ".", read: i >= 3,
}));
export const history = (c: Complaint): Activity[] => [{
  title: "Complaint submitted", time: c.submitted, actor: c.citizen, detail: "Synthetic report entered the review queue.",
}, ...(c.status === "submitted" ? [] : [{
  title: "Status updated", time: new Date(Date.parse(c.submitted) + (c.resolvedHours ?? 2) * 3600000).toISOString(),
  actor: "Sample reviewer", detail: "Submitted → " + c.status.replace(/_/g, " "),
}])];
