import { useEffect, useRef, useState } from "react";
import { CheckCircle2, ClipboardList, Clock3, FileWarning } from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import LoginDialog from "../components/LoginDialog";
import { getSupabaseClient } from "../lib/supabase";
import { AdminLayout } from "./AdminPreview";
import { DataTable, ErrorState, LoadingSkeleton, PageHeader, PriorityBadge, SectionCard, SelectField, StatCard, StatusBadge } from "./components";
import { shortDate, statuses } from "./contracts";
import type { Priority, Status } from "./contracts";
import "./admin.css";

type Summary = {
  reference: string;
  title: string;
  category: string;
  status: Status;
  priority: Priority | null;
  submitted_at: string;
};
type Results = {
  rows: Summary[];
  statuses?: Partial<Record<Status, number>>;
  categories?: { category: string; total: number }[];
};
const pageSize = 25;

function ComplaintTable({ rows }: { rows: Summary[] }) {
  return <DataTable rows={rows} rowKey={row => row.reference} pageSize={pageSize} columns={[
    { heading: "Reference", render: row => row.reference },
    { heading: "Complaint", render: row => <div className="ad-tabletitle"><strong>{row.title}</strong><small>{row.category}</small></div> },
    { heading: "Status", render: row => <StatusBadge value={row.status} /> },
    { heading: "Priority", render: row => <PriorityBadge value={row.priority ?? "unassessed"} /> },
    { heading: "Submitted", render: row => shortDate(row.submitted_at) },
  ]} />;
}

function ComplaintData({ register }: { register: boolean }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(0);
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: Results }>();
  const key = JSON.stringify([query, status, page, attempt]);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const { data, error } = await getSupabaseClient().rpc("civic_admin_complaint_preview", {
          overview: !register, page_offset: page * pageSize, search_query: query, status_filter: status || null,
        }).abortSignal(controller.signal);
        if (error) throw error;
        if (!controller.signal.aborted) setResult({ key, data: data as Results });
      } catch {
        if (!controller.signal.aborted) setResult({ key });
      }
    })();
    return () => controller.abort();
  }, [register, key, page, query, status]);

  const data = result?.key === key ? result.data : undefined;
  const counts = data?.statuses ?? {};
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  return <>
    <PageHeader title={register ? "All Complaints" : "Overview"} description="Live Civic Connect complaints" />
    {register && <form className="ad-actions" onSubmit={event => {
      event.preventDefault();
      const value = new FormData(event.currentTarget).get("search");
      setQuery(String(value ?? "").trim());
      setPage(0);
    }}>
      <label>Search complaints <input name="search" maxLength={120} placeholder="Reference or title" /></label>
      <button className="ad-button ad-secondary" type="submit">Search</button>
      <SelectField label="Status" value={status} options={Object.entries(statuses)} empty="All statuses"
        onChange={value => { setStatus(value); setPage(0); }} />
    </form>}
    {result?.key !== key ? <LoadingSkeleton /> : !data ? <ErrorState retry={() => retry(value => value + 1)} /> : <>
      {!register && <>
        <div className="ad-kpis">
          <StatCard label="Total complaints" value={total} context="All reports" icon={<ClipboardList size={19}/>} />
          <StatCard label="Pending review" value={(counts.submitted ?? 0) + (counts.pending ?? 0)} context="Submitted or under review" icon={<FileWarning size={19}/>} />
          <StatCard label="In progress" value={counts.in_progress ?? 0} context="Work underway" icon={<Clock3 size={19}/>} />
          <StatCard label="Resolved" value={counts.resolved ?? 0} context="Completed reports" icon={<CheckCircle2 size={19}/>} />
        </div>
        <div className="ad-grid ad-charts">
          <SectionCard title="Status distribution">{Object.entries(statuses).map(([value, label]) =>
            <div key={value} className="ad-lineitem">{label}<strong>{counts[value as Status] ?? 0}</strong></div>)}</SectionCard>
          <SectionCard title="Category distribution">{data.categories?.length ? data.categories.map(category =>
            <div key={category.category} className="ad-lineitem">{category.category}<strong>{category.total}</strong></div>) : <p>No complaints by category yet.</p>}</SectionCard>
        </div>
      </>}
      <SectionCard title={register ? "Complaint register" : "Recent complaints"}>
        <ComplaintTable rows={data.rows.slice(0, register ? pageSize : 4)} />
        {register && (page > 0 || data.rows.length > pageSize) && <div className="ad-actions">
          <button className="ad-button ad-secondary" disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
          <span>Page {page + 1}</span>
          <button className="ad-button ad-secondary" disabled={data.rows.length <= pageSize} onClick={() => setPage(page + 1)}>Next</button>
        </div>}
      </SectionCard>
    </>}
  </>;
}

export default function LiveAdminPreview({ register }: { register: boolean }) {
  const { session, profile, loading, profileLoading, recovery, logout } = useAuth();
  const login = useRef<HTMLDialogElement>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [signOutError, setSignOutError] = useState(false);
  const eligible = session && !recovery && profile?.role === "admin" && profile.account_status === "active";
  const path = register ? "/complaints" : "/";
  return <AdminLayout path={path} active={path} title={register ? "All Complaints" : "Overview"} live
    collapsed={collapsed} onCompact={setCollapsed} actions={session && <button className="ad-button ad-secondary" onClick={() => {
        setSignOutError(false);
        void logout().catch(() => setSignOutError(true));
      }}>Sign out</button>}>
    {signOutError && <p role="alert">Sign-out failed. Please try again.</p>}
    {loading || profileLoading ? <LoadingSkeleton /> : eligible ?
      <ComplaintData key={session.user.id + ":" + register} register={register} /> :
      <SectionCard title="Admin sign-in required">
        <p>{session ? "This account does not have active administrator access." : "Sign in with an authorized Civic Connect admin account."}</p>
        {!session && <button className="ad-button" onClick={() => login.current?.showModal()}>Sign in</button>}
        <a className="ad-link" href="#/home">Return home</a>
      </SectionCard>}
    {!session && !loading && <LoginDialog dialogRef={login} mode="sign-in" onDismiss={() => {}} />}
  </AdminLayout>;
}
