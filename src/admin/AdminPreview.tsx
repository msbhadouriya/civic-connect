import { Component, lazy, Suspense, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  ArrowLeft, Bell, Building2, ChevronDown, ChevronRight, ClipboardList,
  FileCheck2, History, LayoutDashboard, MapPin, Menu, PanelsTopLeft, Settings, ShieldCheck,
} from "lucide-react";
import emblem from "../assets/civic-connect-emblem.png";
import { ErrorState, LoadingSkeleton, Modal, SearchInput } from "./components";
import { previewLink } from "./contracts";
import { complaints, demoNotices } from "./demo";
import { ComplaintDetails, ComplaintsPage, Departments, Overview, Verification } from "./operations";
import { AuditLogs, Notifications, SettingsPage } from "./management";
import "./admin.css";

const IssueMap = lazy(() => import("./IssueMap"));
const groups = [
  { heading: "Workspace", items: [
    ["/", "Overview", LayoutDashboard], ["/complaints", "All Complaints", ClipboardList], ["/verification", "Verification Centre", ShieldCheck],
  ] },
  { heading: "Operations", items: [
    ["/departments", "Departments", Building2], ["/map", "Issue Map", MapPin],
  ] },
  { heading: "Management", items: [
    ["/notifications", "Notifications", Bell], ["/audit-logs", "Audit Logs", History], ["/settings", "Settings", Settings],
  ] },
] as const;

const preferenceKey = "civic-connect.admin-preview.sidebar";
function readPreference() {
  try { return localStorage.getItem(preferenceKey) === "compact"; } catch { return false; }
}
export const livePages: Record<string,string> = {
  "/":"Dashboard", "/complaints":"All Complaints", "/verification":"Verification Centre",
  "/map":"Issue Map"
};
function AdminSidebar({ current, onNavigate, live, user, counts }: { counts?: Record<string,number>; current: string; onNavigate?: () => void; live?: boolean; user?: string }) {
  const navigation = live ? groups.map(group=>({...group,items:group.items.filter(([route])=>route in livePages)
    .sort(([a],[b])=>Object.keys(livePages).indexOf(a)-Object.keys(livePages).indexOf(b))})).filter(group=>group.items.length) : groups;
  const link = live ? (path = "/") => "#/admin" + (path === "/" ? "" : path) : previewLink;
  return <>
    <a className="ad-brand" href={link()} onClick={onNavigate} aria-label="Civic Connect Admin Overview">
      {live?<Building2 className="live-logo" size={34}/>:<img src={emblem} alt="" />}<span><strong>Civic Connect{live && <em>ADMIN</em>}</strong><small>{live?"Municipal Operations":"Admin Workspace"}</small></span>
    </a>
    <nav className="ad-nav" aria-label="Admin workspace">{navigation.map(group => <div key={group.heading} className="ad-navgroup">
      <p>{group.heading}</p>{group.items.map(([route, label, Icon]) => <a key={route} href={link(route)}
        title={label} aria-label={live?livePages[route]:label} aria-current={route === current ? "page" : undefined} onClick={onNavigate}>
        <Icon size={18} aria-hidden="true" /><span>{live?livePages[route]:label}</span>{counts?.[route]!=null&&<span className="live-count">{counts[route]}</span>}
      </a>)}</div>)}</nav>
    <div className="ad-sidefoot"><span className="ad-avatar" aria-hidden="true">{user?user.split(/ +/).slice(0,2).map(word=>word[0]).join("").toUpperCase():live ? "CC" : "DP"}</span><span><strong>{user || (live ? "Admin workspace" : "Design preview")}</strong>
      {user && <small>Administrator</small>}
      {!live && <a href="#/home" onClick={onNavigate}>Exit preview</a>}</span></div>
  </>;
}
function AdminBreadcrumbs({ title, detail }: { title: string; detail?: string }) {
  return <nav aria-label="Breadcrumbs" className="ad-breadcrumbs">
    <a href={previewLink()}>Workspace</a><ChevronRight size={13} aria-hidden="true" />
    {detail ? <><a href={previewLink("/complaints")}>All Complaints</a><ChevronRight size={13} aria-hidden="true" /><span aria-current="page">{detail}</span></> :
      <span aria-current="page">{title}</span>}
  </nav>;
}
function AdminHeader({ current, detail, unread, onToggle, collapsed }: {
  current: string; detail?: string; unread: number; onToggle: () => void; collapsed: boolean;
}) {
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const matches = query.trim() ? complaints.filter(c => (c.id + " " + c.title).toLowerCase().includes(query.trim().toLowerCase())).slice(0, 6) : [];
  return <header className="ad-top">
    <button className="ad-iconbutton" aria-label="Toggle sidebar" aria-expanded={!collapsed} onClick={event => {
      event.currentTarget.focus(); onToggle();
    }}><Menu size={20} /></button>
    <AdminBreadcrumbs title={current} detail={detail} />
    <div className="ad-topactions">
      <button className="ad-searchtrigger" onClick={() => { setQuery(""); setSearching(true); }}>
        <span aria-hidden="true">⌕</span><span>Search preview</span>
      </button>
      <a href={previewLink("/notifications")} className="ad-iconbutton ad-bell" aria-label={"Notifications, " + unread + " unread sample notices"}>
        <Bell size={19} />{unread > 0 && <i />}
      </a>
      <details className="ad-menu" onKeyDown={event => {
        if (event.key === "Escape") { event.currentTarget.open = false; event.currentTarget.querySelector("summary")?.focus(); }
      }}>
        <summary aria-label="Preview profile menu"><span className="ad-avatar">DP</span><ChevronDown size={13} /></summary>
        <div><a href={previewLink("/settings")} onClick={event => { event.currentTarget.closest("details")!.open = false; }}>Workspace settings</a>
          <a href="#/home">Exit preview</a></div>
      </details>
    </div>
    {searching && <Modal title="Search sample complaints" onClose={() => setSearching(false)}>
      <SearchInput value={query} onChange={setQuery} placeholder="Reference or complaint title" />
      {query.trim() && !matches.length && <p role="status">No sample complaints match.</p>}
      {matches.map(c => <a className="ad-result" key={c.id} href={previewLink("/complaints/" + c.id)}
        onClick={() => setSearching(false)}>{c.id} · {c.title}</a>)}
    </Modal>}
  </header>;
}

class PreviewBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <ErrorState retry={() => location.reload()} /> : this.props.children; }
}

export function AdminLayout({ path, active, title, detail, unread = 0, collapsed, onCompact, children, live, actions, user, toolbar, counts }: { counts?: Record<string,number>;
  user?: string; toolbar?: ReactNode;
  path: string; active: string; title: string; detail?: string; unread?: number; live?: boolean; actions?: ReactNode;
  collapsed: boolean; onCompact: (value: boolean) => void; children: ReactNode;
}) {
  const [mobile, setMobile] = useState(() => matchMedia("(max-width: 900px)").matches);
  const [drawer, setDrawer] = useState(false);
  const main = useRef<HTMLElement>(null);
  useEffect(() => {
    const media = matchMedia("(max-width: 900px)");
    const change = () => { setMobile(media.matches); setDrawer(false); };
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  useEffect(() => { main.current?.focus({ preventScroll: true }); window.scrollTo(0, 0); }, [path]);
  return <div className="ad-shell" data-compact={collapsed}>
    <a className="ad-skip" href="#admin-content" onClick={event => { event.preventDefault(); main.current?.focus(); }}>Skip to Admin content</a>
    {!mobile && <aside className="ad-sidebar"><AdminSidebar counts={counts} current={active} live={live} user={user} /></aside>}
    {mobile && drawer && <Modal title="Workspace navigation" drawer onClose={() => setDrawer(false)}>
      <AdminSidebar counts={counts} current={active} live={live} user={user} onNavigate={() => setDrawer(false)} />
    </Modal>}
    <div className="ad-workspace">
      {live ? <header className="ad-top">
        <button className="ad-iconbutton" aria-label="Toggle sidebar" aria-expanded={mobile ? drawer : !collapsed}
          onClick={() => mobile ? setDrawer(!drawer) : onCompact(!collapsed)}><Menu size={20} /></button>
        {toolbar ?? <AdminBreadcrumbs title={title} />}
        <div className="ad-topactions">{actions}</div>
      </header> : <AdminHeader current={title} detail={detail} unread={unread} collapsed={mobile ? !drawer : collapsed}
        onToggle={() => mobile ? setDrawer(!drawer) : onCompact(!collapsed)} />}
      <main id="admin-content" className="ad-main" ref={main} tabIndex={-1}>
        {!live && <div className="ad-previewnote"><FileCheck2 size={16} aria-hidden="true" /><strong>Admin Design Preview</strong><span>Synthetic data only</span></div>}
        {children}
      </main>
    </div>
  </div>;
}

export default function AdminPreview({ path }: { path: string }) {
  const [collapsed, setCollapsed] = useState(readPreference);
  const [readOverrides, setReadOverrides] = useState<Record<string, boolean>>({});
  const detail = /^\/complaints\/(DEMO-\d+)$/.exec(path)?.[1];
  const active = detail ? "/complaints" : path;
  const title = groups.map(group => group.items.find(item => item[0] === active)?.[1]).find(Boolean) ?? "Page unavailable";
  function setCompact(value: boolean) {
    setCollapsed(value);
    try { localStorage.setItem(preferenceKey, value ? "compact" : "expanded"); } catch { /* Preference remains local to this view. */ }
  }
  const notices = demoNotices.map(notice => ({ ...notice, read: readOverrides[notice.id] ?? notice.read }));
  const unread = notices.filter(n => !n.read).length;
  let page;
  if (detail) page = <ComplaintDetails id={detail} />;
  else switch (path) {
    case "/": page = <Overview />; break;
    case "/complaints": page = <ComplaintsPage />; break;
    case "/verification": page = <Verification />; break;
    case "/departments": page = <Departments />; break;
    case "/map": page = <IssueMap />; break;
    case "/notifications": page = <Notifications notices={notices} onRead={(id, read) => setReadOverrides(previous => ({ ...previous, [id]: read }))} />; break;
    case "/audit-logs": page = <AuditLogs />; break;
    case "/settings": page = <SettingsPage compact={collapsed} onChange={setCompact} />; break;
    default: page = <div className="ad-empty"><PanelsTopLeft aria-hidden="true"/><h1>Page unavailable</h1>
      <a className="ad-button" href={previewLink()}><ArrowLeft size={17} />Back to Overview</a></div>;
  }
  return <AdminLayout path={path} active={active} title={title} detail={detail} unread={unread}
    collapsed={collapsed} onCompact={setCompact}>
    <PreviewBoundary key={path}><Suspense fallback={<LoadingSkeleton />}>{page}</Suspense></PreviewBoundary>
  </AdminLayout>;
}

