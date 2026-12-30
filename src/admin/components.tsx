import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { AlertCircle, ChevronLeft, ChevronRight, Inbox, Search, X } from "lucide-react";
import { priorities, shortDate, statuses } from "./contracts";
import type { Activity, Priority, Status } from "./contracts";

export function PageHeader({ title, description, actions }: { title: string; description: string; actions?: ReactNode }) {
  return <div className="ad-pageheading"><div><h1>{title}</h1><p>{description}</p></div>{actions}</div>;
}
export function SectionCard({ title, description, actions, children }: {
  title: string; description?: string; actions?: ReactNode; children: ReactNode;
}) {
  return <section className="ad-card"><header className="ad-cardhead"><div><h2>{title}</h2>
    {description && <p>{description}</p>}</div>{actions}</header>{children}</section>;
}
export function StatCard({ label, value, context, icon, total }: { label: string; value: string | number; context: string; icon: ReactNode; total?: number }) {
  return <div className="ad-card ad-stat"><div className="ad-stathead"><p>{label}</p><span>{icon}</span></div>
    <strong>{value}</strong><small>{context}</small>
    {total !== undefined && <progress aria-label={label} max={total || 1} value={Number(value)} />}</div>;
}
export function StatusBadge({ value }: { value: Status }) {
  return <span className="ad-badge" data-tone={value}>{statuses[value]}</span>;
}
export function PriorityBadge({ value }: { value: Priority }) {
  return <span className="ad-priority" data-tone={value}><i aria-hidden="true" />{priorities[value]}</span>;
}
export function SearchInput({ value, onChange, label = "Search", placeholder = "Search records" }: {
  value: string; onChange: (value: string) => void; label?: string; placeholder?: string;
}) {
  return <label className="ad-search"><span className="ad-sr">{label}</span><Search size={17} aria-hidden="true" />
    <input type="search" value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)} /></label>;
}
export function FormField({ label, children }: { label: string; children: ReactNode }) {
  return <label className="ad-field"><span>{label}</span>{children}</label>;
}
export function SelectField({ label, value, onChange, options, empty }: {
  label: string; value: string; onChange: (value: string) => void; options: [string, string][]; empty?: string;
}) {
  return <FormField label={label}><select value={value} onChange={e => onChange(e.target.value)}>
    {empty && <option value="">{empty}</option>}
    {options.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
  </select></FormField>;
}
export function DateRangeSelector({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <SelectField label="Date range" value={value} onChange={onChange} options={[
    ["7", "Last 7 days"], ["30", "Last 30 days"], ["all", "All sample dates"],
  ]} />;
}
export function FilterBar({ children }: { children: ReactNode }) { return <div className="ad-filters">{children}</div>; }
export function EmptyState({ title = "No matching records", detail = "Try a different search or clear the filters." }: { title?: string; detail?: string }) {
  return <div className="ad-empty" role="status"><Inbox size={24} aria-hidden="true"/><strong>{title}</strong><p>{detail}</p></div>;
}
export function LoadingSkeleton() {
  return <div className="ad-empty" role="status"><span className="ad-skeleton" />Loading preview…</div>;
}
export function ErrorState({ retry }: { retry: () => void }) {
  return <div className="ad-empty" role="alert"><AlertCircle size={22} aria-hidden="true" /><p>Unable to load this view.</p>
    <button className="ad-button" onClick={retry}>Try again</button></div>;
}
export function ResponsiveTableContainer({ children }: { children: ReactNode }) {
  return <div className="ad-tablewrap" tabIndex={0} role="region" aria-label="Scrollable results table">{children}</div>;
}
export function Pagination({ page, pages, onChange, count, pageSize }: {
  page: number; pages: number; onChange: (page: number) => void; count: number; pageSize: number;
}) {
  return <nav className="ad-pagination" aria-label="Results pages"><span aria-live="polite">{count ?
    (page - 1) * pageSize + 1 + "–" + Math.min(page * pageSize, count) + " of " + count : "0 records"}</span>
    <div><button className="ad-iconbutton" aria-label="Previous page" disabled={page <= 1} onClick={() => onChange(page - 1)}><ChevronLeft size={16}/></button>
      <span>Page {page} of {pages}</span>
      <button className="ad-iconbutton" aria-label="Next page" disabled={page >= pages} onClick={() => onChange(page + 1)}><ChevronRight size={16}/></button></div>
  </nav>;
}
type Column<T> = { heading: string; render: (row: T) => ReactNode; sortValue?: (row: T) => string | number };
export function DataTable<T>({ rows, columns, rowKey, pageSize = 8, onRowClick }: { onRowClick?: (row:T)=>void;
  rows: readonly T[]; columns: Column<T>[]; rowKey: (row: T) => string; pageSize?: number;
}) {
  const [sort, setSort] = useState<{ column: number; ascending: boolean }>();
  const [requestedPage, setPage] = useState(1);
  useEffect(() => setPage(1), [rows]);
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = Math.min(requestedPage, pages);
  if (!rows.length) return <EmptyState />;
  const order = sort && columns[sort.column].sortValue;
  const sorted = order ? [...rows].sort((a, b) => {
    const lhs = order(a), rhs = order(b);
    const delta = typeof lhs === "number" && typeof rhs === "number" ? lhs - rhs : String(lhs).localeCompare(String(rhs));
    return sort.ascending ? delta : -delta;
  }) : rows;
  return <><ResponsiveTableContainer><table><thead><tr>{columns.map((column, i) => <th key={column.heading} scope="col"
    aria-sort={sort?.column === i ? (sort.ascending ? "ascending" : "descending") : undefined}>
    {column.sortValue ? <button onClick={() => {
      setSort({ column: i, ascending: sort?.column === i ? !sort.ascending : true }); setPage(1);
    }}>{column.heading}<span aria-hidden="true"> {sort?.column === i ? (sort.ascending ? "↑" : "↓") : "↕"}</span></button> : column.heading}</th>)}</tr></thead>
    <tbody>{sorted.slice((page - 1) * pageSize, page * pageSize).map(row => <tr key={rowKey(row)} onClick={onRowClick?()=>onRowClick(row):undefined}>
      {columns.map(column => <td key={column.heading}>{column.render(row)}</td>)}</tr>)}</tbody></table></ResponsiveTableContainer>
    {rows.length > pageSize && <Pagination page={page} pages={pages} count={rows.length} pageSize={pageSize} onChange={setPage} />}</>;
}
export function Modal({ title, children, onClose, drawer = false }: {
  title: string; children: ReactNode; onClose: () => void; drawer?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    const trigger = document.activeElement;
    dialog?.showModal();
    return () => { dialog?.close(); if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus(); };
  }, []);
  return <dialog ref={ref} className={"ad-dialog" + (drawer ? " ad-drawer" : "")} aria-label={title}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="ad-dialogbody"><header className="ad-cardhead"><h2>{title}</h2>
      <button className="ad-iconbutton" autoFocus onClick={onClose} aria-label={"Close " + title}><X size={20}/></button></header>{children}</div>
  </dialog>;
}
export function ConfirmationDialog({ title, detail, onClose, onConfirm }: {
  title: string; detail: string; onClose: () => void; onConfirm: () => void;
}) {
  return <Modal title={title} onClose={onClose}><p>{detail}</p><div className="ad-actions">
    <button className="ad-button ad-secondary" onClick={onClose}>Cancel</button>
    <button className="ad-button" onClick={onConfirm}>Confirm</button></div></Modal>;
}
export function ActivityTimeline({ events }: { events: Activity[] }) {
  if (!events.length) return <EmptyState title="No activity" detail="This time range has no sample events." />;
  return <ol className="ad-timeline">{events.map((event, i) => <li key={event.time + i}>
    <strong>{event.title}</strong><p>{event.detail}</p><small><time dateTime={event.time}>{shortDate(event.time)}</time> · {event.actor}</small>
  </li>)}</ol>;
}
