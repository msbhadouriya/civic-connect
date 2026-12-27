import { ArrowUpRight, MapPin } from "lucide-react";
import { complaintUrl, formatDate, type Complaint } from "./mock";
import { urgent } from "./presentation";
import EvidencePhoto from "./EvidencePhoto";

function tone(item: Complaint) {
  if (urgent(item)) return "urgent";
  if (item.status === "Resolved") return "resolved";
  if (item.status === "Submitted") return "submitted";
  return ["Pending","In Progress"].includes(item.status) ? "pending" : "other";
}

export function SummaryStrip({ reports }: { reports: Complaint[] }) {
  const counts = new Map<string,{ count:number; color:string }>();
  for (const item of reports) {
    const label = urgent(item) ? "Urgent" : item.status;
    counts.set(label,{ count:(counts.get(label)?.count ?? 0)+1, color:tone(item) });
  }
  return <div className="mine-count flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4" aria-live="polite">
    <strong>Total: <b>{reports.length}</b></strong>
    {[...counts].map(([label,{ count,color }])=><span key={label} className={"mine-badge "+color}>{label}: {count}</span>)}
  </div>;
}

export default function PersonalCard({ item }: { item: Complaint }) {
  const stages = ["Rejected","Reopened"].includes(item.status)
    ? ["Submitted",item.status] : ["Submitted","Pending","In Progress","Resolved"];
  return <article className={"mine-card "+tone(item)}>
    <header className="flex flex-wrap items-center justify-between gap-2">
      <span><strong>{item.reference ?? item.id}</strong> · {item.category}</span>
      <span className="mine-badge">{urgent(item)?"Urgent · ":""}{item.status}</span>
    </header>
    <EvidencePhoto complaintId={item.id} alt={"Your photo for "+item.title}/>
    <h2>{item.title}</h2>
    <div className="flex items-center gap-1"><MapPin size={15}/>{item.location}</div>
    <time dateTime={item.created}>{formatDate(item.created)}</time>
    <ol aria-label="Complaint progress">{stages.map((stage,index)=><li key={stage}
      aria-current={item.status===stage?"step":undefined} className={index<=stages.indexOf(item.status)?"reached":""}>{stage}</li>)}</ol>
    <a href={complaintUrl(item.id)}>View Details <ArrowUpRight size={16}/></a>
  </article>;
}
