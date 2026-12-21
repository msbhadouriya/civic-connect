import { useState } from "react";
import type { ReactNode } from "react";
import { ArrowUpRight, MapPin } from "lucide-react";
import { complaintUrl, formatDate, statuses } from "./mock";
import type { Complaint } from "./mock";
import { api, errorMessage } from "./api";
import { casePath } from "./live";

export function PageHeading({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <div className="cp-heading"><div><h1>{title}</h1><p>{description}</p></div>{action}</div>;
}

export function StatusBadge({ status }: { status: Complaint["status"] }) {
  return <span className="cp-badge" data-status={status}>{status}</span>;
}

export function ReportCard({ report }: { report: Complaint }) {
  const [support,setSupport]=useState<{ supportCount:number; supported:boolean }>();
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  async function updateSupport(){
    setBusy(true);setError("");
    try{
      setSupport(await api(casePath(report.id)+"/support",{method:!support?"GET":support.supported?"DELETE":"POST"}));
    }catch(error){setError(errorMessage(error));}finally{setBusy(false);}
  }
  return <article className="cp-card cp-report-card" data-photo={Boolean(report.photo)}>
    {report.photo&&<img src={report.photo} alt="" loading="lazy" />}
    <div>
      <div className="cp-row cp-between"><span className="cp-meta">{report.reference?report.reference+" · ":""}{report.category}</span><StatusBadge status={report.status} /></div>
      <h3>{report.title}</h3>
      <p className="cp-row"><MapPin size={15} aria-hidden="true"/>{report.location}</p>
      {report.created&&<p className="cp-meta">{formatDate(report.created)}</p>}
      {report.public?<div className="cp-row">
        <button className="cp-secondary" disabled={busy} onClick={()=>void updateSupport()}>{!support?"View Support":support.supported?"Remove Support":"Support Issue"}</button>
        {support&&<span>{support.supportCount} supporting</span>}
        {error&&<p className="cp-error" role="alert">{error}</p>}
      </div>:<a className="cp-text-link" href={complaintUrl(report.id)} aria-label={`View details for ${report.title}`}>View Details <ArrowUpRight size={15} aria-hidden="true" /></a>}
    </div>
  </article>;
}

export function ReportList({ reports }: { reports: Complaint[] }) {
  return reports.length ? <div className="cp-report-list">{reports.map(report=><ReportCard key={report.id} report={report}/>)}</div> :
    <div className="cp-card cp-empty"><h3>No complaints found</h3><p>Try changing the filters or report a new issue.</p></div>;
}

export function useReportFilters(reports:Complaint[]) {
  const [query,setQuery]=useState("");
  const [category,setCategory]=useState("");
  const [status,setStatus]=useState("");
  const [order,setOrder]=useState("newest");
  const filtered=reports.filter(report=>(
    (!category||report.category===category)&&(!status||report.status===status)&&
    [report.title,report.location,report.reference??report.id,report.description].some(value=>value.toLowerCase().includes(query.trim().toLowerCase()))
  )).sort((a,b)=>order==="newest"?b.created.localeCompare(a.created):a.created.localeCompare(b.created));
  const categories=[...new Set(reports.map(report=>report.category))].sort();
  return {query,setQuery,category,setCategory,status,setStatus,order,setOrder,filtered,categories};
}
export type Filters = ReturnType<typeof useReportFilters>;

export function ReportFilters({ filters, map=false }: { filters: Filters; map?: boolean }) {
  return <div className="cp-card cp-filters">
    <label>{map?"Location search":"Search"}<input type="search" value={filters.query} onChange={e=>filters.setQuery(e.target.value)} placeholder={map?"Search Bhopal locations":"Title, location or complaint ID"}/></label>
    <label>Category<select value={filters.category} onChange={e=>filters.setCategory(e.target.value)}><option value="">All categories</option>{filters.categories.map(c=><option key={c}>{c}</option>)}</select></label>
    <label>Status<select value={filters.status} onChange={e=>filters.setStatus(e.target.value)}><option value="">All statuses</option>{statuses.map(s=><option key={s}>{s}</option>)}</select></label>
    {!map&&<label>Date order<select value={filters.order} onChange={e=>filters.setOrder(e.target.value)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label>}
  </div>;
}
