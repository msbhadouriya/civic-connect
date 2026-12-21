import { useId, useState } from "react";
import { Bell, ExternalLink } from "lucide-react";
import { ActivityTimeline, DataTable, EmptyState, FilterBar, FormField, Modal, PageHeader, SearchInput, SectionCard, SelectField } from "./components";
import { previewLink, shortDate } from "./contracts";
import type { Notice } from "./contracts";
import { audit, citizens, complaints, history } from "./demo";

const choices = (values: string[]) => values.map(value => [value, value] as [string, string]);
export function Citizens() {
  const [query, setQuery] = useState(""), [state, setState] = useState("");
  const [selected, setSelected] = useState<typeof citizens[number]>();
  const rows = citizens.filter(c => (!state || c.state === state) && c.name.toLowerCase().includes(query.trim().toLowerCase()));
  const count = (name: string) => complaints.filter(r => r.citizen === name).length;
  return <>
    <PageHeader title="Citizen Management" description="Review fictional accounts and their sample reporting activity."/>
    <SectionCard title="Sample Citizen directory">
      <FilterBar><SearchInput value={query} onChange={setQuery} label="Search sample Citizens" />
        <SelectField label="Account status" value={state} onChange={setState} options={choices(["Active", "Suspended", "Disabled"])} empty="All statuses" /></FilterBar>
      <DataTable rows={rows} rowKey={c => c.id} pageSize={6} columns={[
        { heading: "Citizen", render: c => <strong>{c.name}</strong>, sortValue: c => c.name },
        { heading: "Status", render: c => c.state },
        { heading: "Registered", render: c => shortDate(c.date), sortValue: c => c.date },
        { heading: "Complaints", render: c => count(c.name), sortValue: c => count(c.name) },
        { heading: "Details", render: c => <button className="ad-button ad-secondary" onClick={() => setSelected(c)}>View account</button> },
      ]}/>
    </SectionCard>
    {selected && <Modal title={selected.name} drawer onClose={() => setSelected(undefined)}>
      <p>{selected.state} · {count(selected.name)} sample complaints</p>
      <ActivityTimeline events={complaints.filter(c => c.citizen === selected.name).slice(0, 3).flatMap(history)}/>
      <p className="ad-muted">Restrictions require an authorized administration service.</p>
      <button className="ad-button" disabled>Restrict account</button>
    </Modal>}
  </>;
}

function NotificationItem({ item, onRead }: { item: Notice; onRead: (read: boolean) => void }) {
  return <article className="ad-notice" data-unread={!item.read}>
    <span className="ad-noticeicon"><Bell size={17} aria-hidden="true"/></span>
    <div><a className="ad-link" href={previewLink("/complaints/" + item.id)}>{item.title}</a><p>{item.detail}</p>
      <small>{item.category} · {shortDate(item.time)} · {item.read ? "Read" : "Unread"}</small></div>
    <button className="ad-button ad-secondary" onClick={() => onRead(!item.read)}>{item.read ? "Mark unread" : "Mark read"}</button>
  </article>;
}
export function Notifications({ notices, onRead }: { notices: Notice[]; onRead: (id: string, read: boolean) => void }) {
  const [query, setQuery] = useState(""), [category, setCategory] = useState(""), [unread, setUnread] = useState(false);
  const tabId = useId();
  const rows = notices.filter(n => (!unread || !n.read) && (!category || n.category === category) &&
    (n.title + " " + n.detail).toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    <PageHeader title="Notifications" description="Read and organize notifications in this preview session." />
    <SectionCard title="Sample inbox" description={notices.filter(n => !n.read).length + " unread sample notices"}
      actions={<button className="ad-button ad-secondary" disabled={!notices.some(n => !n.read)}
        onClick={() => notices.filter(n => !n.read).forEach(n => onRead(n.id, true))}>Mark all read</button>}>
      <FilterBar><SearchInput value={query} onChange={setQuery} label="Search notifications"/>
        <SelectField label="Category" value={category} onChange={setCategory} options={choices(["Complaint", "Queue"])} empty="All categories"/></FilterBar>
      <div className="ad-tabs" role="group" aria-label="Notification view">
        <button aria-pressed={!unread} aria-controls={tabId} onClick={() => setUnread(false)}>All updates</button>
        <button aria-pressed={unread} aria-controls={tabId} onClick={() => setUnread(true)}>Unread</button>
      </div>
      <div id={tabId}>{rows.length ? rows.map(item => <NotificationItem key={item.id} item={item} onRead={read => onRead(item.id, read)}/>) : <EmptyState/>}</div>
    </SectionCard>
  </>;
}

export function AuditLogs() {
  const [query, setQuery] = useState(""), [outcome, setOutcome] = useState("");
  const [selected, setSelected] = useState<typeof audit[number]>();
  const rows = audit.filter(a => (!outcome || a.outcome === outcome) &&
    [a.target, a.title, a.actor].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    <PageHeader title="Audit Logs" description="Inspect synthetic administrative activity and its outcome."/>
    <SectionCard title="Sample activity log">
      <FilterBar><SearchInput value={query} onChange={setQuery} label="Search audit records"/>
        <SelectField label="Outcome" value={outcome} onChange={setOutcome} options={choices(["Recorded", "Flagged"])} empty="All outcomes"/></FilterBar>
      <DataTable rows={rows} rowKey={a => a.target} columns={[
        { heading: "Timestamp", render: a => shortDate(a.time), sortValue: a => a.time },
        { heading: "Actor", render: a => a.actor, sortValue: a => a.actor },
        { heading: "Action", render: a => a.title, sortValue: a => a.title },
        { heading: "Target", render: a => <a className="ad-link" href={previewLink("/complaints/" + a.target)}>{a.target}</a> },
        { heading: "Outcome", render: a => a.outcome },
        { heading: "Details", render: a => <button className="ad-button ad-secondary" onClick={() => setSelected(a)}>View event</button> },
      ]}/>
    </SectionCard>
    {selected && <Modal title={selected.title} onClose={() => setSelected(undefined)}>
      <p>{selected.detail}</p><p className="ad-muted">{selected.actor} · {shortDate(selected.time)} · {selected.outcome}</p>
    </Modal>}
  </>;
}

export function SettingsPage({ compact, onChange }: { compact: boolean; onChange: (compact: boolean) => void }) {
  return <>
    <PageHeader title="Settings" description="Manage local appearance and inspect preview account capabilities." />
    <div className="ad-grid ad-detailgrid"><div>
      <SectionCard title="Workspace appearance" description="These controls affect this browser only.">
        <FormField label="Desktop sidebar"><select value={compact ? "compact" : "expanded"} onChange={event => onChange(event.target.value === "compact")}>
          <option value="expanded">Expanded</option><option value="compact">Compact</option></select></FormField>
        <p className="ad-lineitem">Theme <strong>Civic Professional</strong></p>
      </SectionCard>
      <SectionCard title="Notification preferences"><p>Sample inbox read state stays in this preview session. Delivery preferences are unavailable.</p></SectionCard>
    </div><div>
      <SectionCard title="Preview profile"><p>Design preview · synthetic workspace</p>
        <a className="ad-link" href="#/home">Exit preview <ExternalLink size={14}/></a></SectionCard>
      <SectionCard title="Account security"><p>Account and role controls require authenticated Admin access.</p></SectionCard>
    </div></div>
  </>;
}
