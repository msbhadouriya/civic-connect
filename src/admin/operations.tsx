import { useState } from "react";
import { ArrowRight, CheckCircle2, ClipboardList, Clock3, Download, FileWarning, ImageIcon } from "lucide-react";
import sampleEvidence from "../../docs/civic-connect-demo-test-road.png";
import {
  ActivityTimeline, ConfirmationDialog, DataTable, DateRangeSelector, EmptyState, FilterBar, FormField, Modal,
  PageHeader, PriorityBadge, SearchInput, SectionCard, SelectField, StatCard, StatusBadge,
} from "./components";
import { previewLink, priorities, shortDate, statuses } from "./contracts";
import type { Complaint } from "./contracts";
import { audit, categories, complaints, departments, districts, history } from "./demo";

const colors = ["#345984", "#ad590f", "#2877b3", "#238055", "#735893", "#b23f46"];
const dateLimit = new Date(complaints[0].submitted).toISOString().slice(0, 10);
const within = (date: string, range: string) => range === "all" ||
  Date.parse(date.slice(0, 10)) >= Date.parse(dateLimit) - (Number(range) - 1) * 86400000;
const options = (values: readonly string[]) => values.map(value => [value, value] as [string, string]);
export function ComplaintTable({ rows, compact = false }: { rows: Complaint[]; compact?: boolean }) {
  return <DataTable rows={rows} rowKey={c => c.id} pageSize={compact ? 4 : 7} columns={[
    { heading: "Reference", render: c => <a className="ad-link ad-reference" href={previewLink("/complaints/" + c.id)}>{c.id}</a>, sortValue: c => c.id },
    { heading: "Complaint", render: c => <div className="ad-tabletitle"><strong>{c.title}</strong><small>{c.category}</small></div>, sortValue: c => c.title },
    { heading: "Status", render: c => <StatusBadge value={c.status} />, sortValue: c => statuses[c.status] },
    { heading: "Priority", render: c => <PriorityBadge value={c.priority} />, sortValue: c => Object.keys(priorities).indexOf(c.priority) },
    { heading: "Submitted", render: c => shortDate(c.submitted), sortValue: c => c.submitted },
    { heading: "Details", render: c => <a className="ad-iconbutton" aria-label={"View " + c.id}
      href={previewLink("/complaints/" + c.id)}><ArrowRight size={17} /></a> },
  ]} />;
}
function ChartContainer({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return <SectionCard title={title} description={description}>{children}</SectionCard>;
}
function Trends({ rows, range }: { rows: Complaint[]; range: string }) {
  const days = range === "all" ? 36 : Number(range);
  const groups = days <= 7 ? 7 : Math.ceil(days / 5);
  const width = Math.ceil(days / groups);
  const buckets = Array.from({ length: groups }, (_, i) => {
    const offset = (groups - 1 - i) * width;
    const last = Date.parse(dateLimit) - offset * 86400000;
    const first = Math.max(Date.parse(dateLimit) - (days - 1) * 86400000, last - (width - 1) * 86400000);
    return { label: new Date(first).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }),
      count: rows.filter(row => { const day = Date.parse(row.submitted.slice(0, 10)); return day >= first && day <= last; }).length };
  });
  const max = Math.max(4, Math.ceil(Math.max(...buckets.map(b => b.count)) / 4) * 4);
  const x = (i: number) => 29 + (i / (buckets.length - 1)) * 500;
  const y = (n: number) => 141 - n / max * 110;
  const points = buckets.map((b, i) => x(i) + "," + y(b.count)).join(" ");
  return <ChartContainer title="Complaint trends" description="Reports submitted during the selected period">
    {!rows.length ? <EmptyState /> : <svg className="ad-trend" viewBox="0 0 554 173" role="img"
      aria-label={"Report totals by interval. " + buckets.map(b => b.label + ": " + b.count).join(", ")}>
      {[0, 1, 2, 3, 4].map(tick => <g key={tick}><line x1="29" x2="529" y1={y(max * tick / 4)} y2={y(max * tick / 4)} stroke="#e2e8f0"/>
        <text x="7" y={y(max * tick / 4) + 4}>{max * tick / 4}</text></g>)}
      <polygon points={"29,141 " + points + " 529,141"} fill="#e9f1f9"/>
      <polyline points={points} fill="none" stroke="#345984" strokeWidth="3" strokeLinejoin="round"/>
      {buckets.map((b, i) => <g key={i}><circle cx={x(i)} cy={y(b.count)} r="4" fill="#345984"><title>{b.label}: {b.count}</title></circle>
        <text x={x(i)} y="166" textAnchor={i === 0 ? "start" : i === buckets.length - 1 ? "end" : "middle"}>{b.label}</text></g>)}
    </svg>}
  </ChartContainer>;
}
function StatusDistribution({ rows }: { rows: Complaint[] }) {
  let total = 0;
  const breakdown = Object.entries(statuses).map(([key, label], i) => {
    const count = rows.filter(c => c.status === key).length;
    const start = total;
    total += rows.length ? count / rows.length * 100 : 0;
    return { label, count, color: colors[i], start, end: total };
  });
  const segments = breakdown.filter(b => b.count).map(b => b.color + " " + b.start + "% " + b.end + "%");
  return <ChartContainer title="Status distribution" description="Current status of reports in this period">
    {!rows.length ? <EmptyState /> : <div className="ad-donutlayout">
      <div className="ad-donut" style={{ background: "conic-gradient(" + segments.join(",") + ")" }} aria-hidden="true">
        <div><strong>{rows.length}</strong><small>Total reports</small></div></div>
      <ul className="ad-legend">{breakdown.map(b => <li key={b.label}><i style={{ background: b.color }} aria-hidden="true"/><span>{b.label}</span><strong>{b.count}</strong></li>)}</ul>
    </div>}
  </ChartContainer>;
}
function CategoryDistribution({ rows, all }: { rows: Complaint[]; all: boolean }) {
  const breakdown = categories.map(label => ({ label, count: rows.filter(r => r.category === label).length }))
    .filter(r => r.count).sort((a, b) => b.count - a.count);
  const shown = all ? breakdown : breakdown.slice(0, 5);
  return <ChartContainer title="Category distribution" description={all ? "All categories with submitted reports" : "Top five categories by volume"}>
    {shown.length ? <ul className="ad-bars">{shown.map(b => <li key={b.label}><span>{b.label}</span>
      <progress value={b.count} max={breakdown[0].count} aria-label={b.label + ": " + b.count + " reports"} /><strong>{b.count}</strong></li>)}</ul> : <EmptyState />}
  </ChartContainer>;
}
export function Overview({ analytics = false }: { analytics?: boolean }) {
  const [range, setRange] = useState("30");
  const rows = complaints.filter(c => within(c.submitted, range));
  const pending = rows.filter(c => c.status === "submitted" || c.status === "pending");
  const resolved = rows.filter(c => c.status === "resolved");
  const avg = resolved.length ? Math.round(resolved.reduce((sum, c) => sum + (c.resolvedHours ?? 0), 0) / resolved.length) + " h" : "—";
  function download() {
    const data = ["sample_reference,title,category,status", ...rows.map(c => [c.id, c.title, c.category, statuses[c.status]]
      .map(value => '"' + value.replace(/"/g, '""') + '"').join(","))].join("\n");
    const url = URL.createObjectURL(new Blob([data], { type: "text/csv" }));
    const link = document.createElement("a"); link.href = url; link.download = "civic-connect-sample-report.csv"; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <>
    <PageHeader title={analytics ? "Analytics & Reports" : "Overview"} description={analytics ?
      "Explore complaint activity, resolution metrics and trends in the sample workspace." :
      "Monitor complaint activity, verification queues and resolution progress."}
      actions={<div className="ad-actions"><DateRangeSelector value={range} onChange={setRange}/>
        {analytics && <button className="ad-button ad-secondary" onClick={download}><Download size={16}/> Export sample CSV</button>}</div>}/>
    <div className="ad-kpis">
      <StatCard label="Total Complaints" value={rows.length} context="Submitted in this period" icon={<ClipboardList size={19}/>}/>
      <StatCard label={analytics ? "Resolution Rate" : "Pending Review"} value={analytics ? (rows.length ? Math.round(resolved.length / rows.length * 100) + "%" : "—") : pending.length}
        context={analytics ? "Resolved share of this period" : "Submitted or under review"} icon={<FileWarning size={19}/>}/>
      <StatCard label={analytics ? "Reopened Complaints" : "In Progress"} value={rows.filter(c => c.status === (analytics ? "reopened" : "in_progress")).length}
        context={analytics ? "Returned to the queue" : "Work underway"} icon={<Clock3 size={19}/>}/>
      <StatCard label={analytics ? "Average Resolution Time" : "Resolved Complaints"} value={analytics ? avg : resolved.length}
        context="Among resolved sample reports" icon={<CheckCircle2 size={19}/>}/>
    </div>
    <div className="ad-grid ad-charts"><Trends rows={rows} range={range}/><StatusDistribution rows={rows}/></div>
    <div className="ad-grid ad-charts"><CategoryDistribution rows={rows} all={analytics}/>
      {analytics ? <SectionCard title="Geographic distribution">{districts.map(d => <div className="ad-lineitem" key={d}>{d}<strong>{rows.filter(c => c.location === d).length}</strong></div>)}</SectionCard> :
        <SectionCard title="Pending verification" description={pending.length + " reports awaiting review"} actions={<a className="ad-link" href={previewLink("/verification")}>View queue <ArrowRight size={15}/></a>}>
          {pending.slice(0, 3).map(c => <a className="ad-lineitem" key={c.id} href={previewLink("/complaints/" + c.id)}>{c.title}<StatusBadge value={c.status}/></a>)}
        </SectionCard>}
    </div>
    {analytics ? <SectionCard title="Department performance" description="Sample assignments and resolved cases in this period">
      <DataTable rows={departments} rowKey={d => d} columns={[
        { heading: "Sample desk", render: d => d }, { heading: "Assigned", render: d => rows.filter(c => c.department === d).length },
        { heading: "Resolved", render: d => resolved.filter(c => c.department === d).length },
      ]}/>
    </SectionCard> : <div className="ad-grid ad-charts">
      <SectionCard title="Recent complaints" actions={<a className="ad-link" href={previewLink("/complaints")}>All complaints <ArrowRight size={15}/></a>}>
        <ComplaintTable rows={rows.slice(0, 4)} compact />
      </SectionCard>
      <SectionCard title="Recent administrative activity"><ActivityTimeline events={audit.filter(a => within(a.time, range)).slice(0, 3)}/></SectionCard>
    </div>}
  </>;
}

export function ComplaintsPage({ resolution = false }: { resolution?: boolean }) {
  const [query, setQuery] = useState(""), [category, setCategory] = useState(""), [status, setStatus] = useState("");
  const [priority, setPriority] = useState(""), [department, setDepartment] = useState(""), [range, setRange] = useState("all");
  const rows = complaints.filter(c => (!resolution || c.department) && (!category || c.category === category) &&
    (!status || c.status === status) && (!priority || c.priority === priority) && (!department || c.department === department) &&
    within(c.submitted, range) && (c.id + " " + c.title).toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    <PageHeader title={resolution ? "Resolution Management" : "All Complaints"} description={resolution ?
      "Review assigned sample complaints and their recorded progress." : "Browse, filter and review the demonstration complaint catalogue."}/>
    <SectionCard title={resolution ? "Assigned complaints" : "Complaint register"} description={rows.length + " matching complaints"}
      actions={<button className="ad-button ad-secondary" onClick={() => {
        setQuery(""); setCategory(""); setStatus(""); setPriority(""); setDepartment(""); setRange("all");
      }}>Clear filters</button>}>
      <FilterBar>
        <SearchInput value={query} onChange={setQuery} placeholder="Reference or complaint title" label="Search complaints"/>
        <SelectField label="Category" value={category} onChange={setCategory} options={options(categories)} empty="All categories"/>
        <SelectField label="Status" value={status} onChange={setStatus} options={Object.entries(statuses)} empty="All statuses"/>
        <SelectField label="Priority" value={priority} onChange={setPriority} options={Object.entries(priorities)} empty="All priorities"/>
        <SelectField label="Department" value={department} onChange={setDepartment} options={options(departments)} empty="All desks"/>
        <DateRangeSelector value={range} onChange={setRange}/>
      </FilterBar>
      <ComplaintTable rows={rows}/>
    </SectionCard>
  </>;
}

const images = [
  { label: "Original illustration", detail: "Synthetic road-surface illustration · PNG", zoom: false },
  { label: "Surface detail", detail: "Cropped view of the same synthetic illustration", zoom: true },
];
export function EvidenceViewer() {
  const [selected, setSelected] = useState(0), [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false), [failed, setFailed] = useState(false);
  const item = images[selected];
  return <div className="ad-evidence"><div className="ad-photo" data-zoom={item.zoom}>
    {failed ? <EmptyState title="Evidence unavailable" detail="The local sample image could not be loaded." /> :
      <><img src={sampleEvidence} alt={"Synthetic road-surface evidence: " + item.label} onLoad={() => setLoaded(true)} onError={() => setFailed(true)}/>
      {!loaded && <span role="status">Loading sample evidence…</span>}</>}
  </div><div className="ad-actions" aria-label="Evidence views">{images.map((image, i) =>
    <button key={image.label} className="ad-button ad-secondary" aria-pressed={i === selected} onClick={() => setSelected(i)}>{image.label}</button>)}
    <button className="ad-button ad-secondary" disabled={!loaded || failed} onClick={() => setOpen(true)}><ImageIcon size={16}/> Enlarge image</button>
  </div><p>{item.detail}</p>{open && <Modal title="Synthetic evidence" onClose={() => setOpen(false)}>
    <div className="ad-photo" data-zoom={item.zoom}><img src={sampleEvidence} alt={"Enlarged synthetic evidence: " + item.label}/></div><p>{item.detail}</p>
  </Modal>}</div>;
}
export function ComplaintDetails({ id }: { id: string }) {
  const c = complaints.find(item => item.id === id);
  if (!c) return <EmptyState title="Complaint unavailable" detail="This reference is outside the synthetic catalogue." />;
  return <>
    <PageHeader title={c.title} description={c.id + " · Submitted " + shortDate(c.submitted)}
      actions={<a className="ad-button ad-secondary" href={previewLink("/complaints")}>Back to Complaints</a>}/>
    <div className="ad-grid ad-detailgrid"><div>
      <SectionCard title="Complaint details" actions={<StatusBadge value={c.status}/>}>
        <p>{c.description}</p><dl className="ad-facts">
          <div><dt>Category</dt><dd>{c.category}</dd></div><div><dt>Priority</dt><dd><PriorityBadge value={c.priority}/></dd></div>
          <div><dt>Location</dt><dd>{c.location} · synthetic</dd></div><div><dt>Citizen</dt><dd>{c.citizen}</dd></div>
        </dl>
      </SectionCard>
      <SectionCard title="Submitted evidence" description="Shared synthetic placeholder for this preview"><EvidenceViewer/></SectionCard>
    </div><div>
      <SectionCard title="Department assignment"><p>{c.department || "Pending review"}</p><p className="ad-muted">Official mappings are unavailable in this preview.</p></SectionCard>
      <SectionCard title="Verification and resolution"><p>{c.resolvedHours ? "Sample resolution recorded after " + c.resolvedHours + " hours." : "No resolution recorded."}</p>
        <p className="ad-muted">Internal notes and Citizen-visible remarks are separate fields. No resolution image is attached.</p>
        <button className="ad-button" disabled>Update status</button></SectionCard>
      <SectionCard title="Activity timeline"><ActivityTimeline events={history(c)}/></SectionCard>
    </div></div>
  </>;
}
export function Verification() {
  const queue = complaints.filter(c => c.status === "submitted" || c.status === "pending");
  const [id, setId] = useState(queue[0].id);
  const [remarks, setRemarks] = useState("");
  const [reset, setReset] = useState(false);
  const c = queue.find(item => item.id === id)!;
  return <>
    <PageHeader title="Verification Centre" description="Review the sample queue and inspect evidence before recording a decision."/>
    <div className="ad-grid ad-detailgrid"><div>
      <SectionCard title="Pending verification" description={queue.length + " reports in the sample queue"}>
        <SelectField label="Select complaint" value={id} onChange={value => { setId(value); setRemarks(""); }}
          options={queue.map(row => [row.id, row.id + " · " + row.title])}/>
        <div className="ad-lineitem"><a className="ad-link" href={previewLink("/complaints/" + c.id)}>{c.title}</a><StatusBadge value={c.status}/></div>
      </SectionCard>
      <SectionCard title="Evidence preview"><EvidenceViewer/></SectionCard>
    </div><div>
      <SectionCard title="Assessment">
        {["Image quality: manual review required", "AI advisory: unavailable in preview", "Duplicate assessment: unavailable",
          "Jurisdiction: verified boundaries required"].map(line => <p className="ad-lineitem" key={line}>{line}</p>)}
      </SectionCard>
      <SectionCard title="Verification remarks" description="Local draft. Review decisions are unavailable in this preview.">
        <FormField label="Internal review notes"><textarea rows={4} value={remarks} onChange={e => setRemarks(e.target.value)}/></FormField>
        <div className="ad-actions"><button className="ad-button" disabled>Approve</button>
          <button className="ad-button ad-secondary" disabled>Request clarification</button><button className="ad-button ad-secondary" disabled>Reject</button>
          {remarks && <button className="ad-button ad-secondary" onClick={() => setReset(true)}>Clear draft</button>}
        </div>
      </SectionCard>
    </div></div>
    {reset && <ConfirmationDialog title="Clear review draft?" detail="The local remarks will be removed." onClose={() => setReset(false)}
      onConfirm={() => { setRemarks(""); setReset(false); }}/>}
  </>;
}
export function Departments() {
  const [query, setQuery] = useState(""), [state, setState] = useState(""), [selected, setSelected] = useState("");
  const list = departments.map((name, i) => ({ name, state: i === 2 ? "Inactive" : "Active" })).filter(row =>
    (!state || row.state === state) && row.name.toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    <PageHeader title="Departments" description="Review sample operational desks and assignment summaries."/>
    <SectionCard title="Sample department directory">
      <FilterBar><SearchInput value={query} onChange={setQuery} label="Search departments"/>
        <SelectField label="Status" value={state} onChange={setState} options={options(["Active", "Inactive"])} empty="All statuses"/></FilterBar>
      <DataTable rows={list} rowKey={row => row.name} columns={[
        { heading: "Department", render: row => <strong>{row.name}</strong>, sortValue: row => row.name },
        { heading: "Status", render: row => row.state },
        { heading: "Assigned complaints", render: row => complaints.filter(c => c.department === row.name).length },
        { heading: "Details", render: row => <button className="ad-button ad-secondary" onClick={() => setSelected(row.name)}>View desk</button> },
      ]}/>
    </SectionCard>
    {selected && <Modal title={selected} drawer onClose={() => setSelected("")}>
      <p>Demonstration entity. Official category mappings and jurisdiction are unavailable.</p>
      <ActivityTimeline events={complaints.filter(c => c.department === selected).slice(0, 4).map(c => ({
        title: c.title, detail: c.id, time: c.submitted, actor: "Sample assignment",
      }))}/>
    </Modal>}
  </>;
}
