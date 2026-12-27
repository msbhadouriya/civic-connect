import { useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUp, LayoutGrid, Map as MapIcon, MapPin, Plus, Search } from "lucide-react";
import EvidencePhoto from "./EvidencePhoto";
import PersonalCard, { SummaryStrip } from "./PersonalCard";
import { getSupabaseClient } from "../lib/supabase";
import type { Database } from "../lib/database.types";
import { api, errorMessage } from "./api";
import IssueMap from "./IssueMap";
import { casePath, getCategories, labels } from "./live";
import type { Complaint } from "./mock";
import "./ExploreIssues.css";

type PublicRow = Database["public"]["Functions"]["civic_public_issues"]["Returns"][number];
type ExploreRow = Omit<PublicRow,"approximate_latitude"|"approximate_longitude"> & {
  approximate_latitude: number|null; approximate_longitude: number|null;
};
type Issue = { row: ExploreRow; category: string; supported: boolean; mapped: boolean; owned?: Complaint };
const perPage = 30;
const formatDate = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });

function mapReport(issue: Issue): Complaint {
  const { row } = issue;
  return {
    id: row.complaint_id, title: row.summary, category: issue.category, status: labels[row.status],
    coordinates: row.approximate_latitude!==null&&row.approximate_longitude!==null ?
      [row.approximate_latitude, row.approximate_longitude] : undefined, location: "Approximate public location",
    description: "", photo: "", created: row.reporting_date, department: "", priority: "Unavailable", history: [], public: true,
  };
}

export default function ExploreIssues({ owner, scope, owned, ownedLoading }: {
  owner: string; scope: "community"|"mine"; owned: Complaint[]; ownedLoading: boolean;
}) {
  const [publicIssues, setIssues] = useState<Issue[]>([]);
  const [hasCommunity, setHasCommunity] = useState(false);
  useEffect(()=>{
    if(scope!=="mine") return;
    const controller=new AbortController();
    void getSupabaseClient().rpc("civic_public_issues",{p_limit:1,p_offset:0})
      .abortSignal(controller.signal).then(({data})=>{
        if(!controller.signal.aborted)setHasCommunity(Boolean(data?.length));
      });
    return ()=>controller.abort();
  },[scope,owner]);
  const [query, setQuery] = useState(""), [category, setCategory] = useState("");
  const [status, setStatus] = useState(""), [location, setLocation] = useState("");
  const [sort, setSort] = useState("newest"), [view, setView] = useState<"grid"|"map">("grid");
  const [offset, setOffset] = useState(0), [hasMore, setHasMore] = useState(false);
  const [attempt, retry] = useState(0), [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(""), [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState<string[]>([]);
  const voting = useRef(new Map<string, AbortController>());

  useEffect(() => () => { voting.current.forEach(controller => controller.abort()); voting.current.clear(); }, [owner]);
  useEffect(() => {
    if(scope==="mine")return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]);
    setLoading(true); setLoadError("");
    void (async () => {
      try {
        const client = getSupabaseClient();
        const [catalogue, reports] = await Promise.all([
          getCategories(signal),
          client.rpc("civic_public_issues", { p_limit: perPage + 1, p_offset: offset }).abortSignal(signal),
        ]);
        if (reports.error) throw reports.error;
        const rows = reports.data.slice(0, perPage);
        const selected = rows.length ? await client.from("complaint_supports").select("complaint_id")
          .in("complaint_id", rows.map(row => row.complaint_id)).abortSignal(signal) : { data: [], error: null };
        if (selected.error) throw selected.error;
        const names = new Map(catalogue.map(item => [item.id, item.name]));
        const votes = new Set(selected.data?.map(item => item.complaint_id));
        const page = rows.map(row => ({ row, category: names.get(row.category_id) ?? "Category unavailable",
          supported: votes.has(row.complaint_id),
          mapped: Number.isFinite(row.approximate_latitude) && Number.isFinite(row.approximate_longitude) }));
        if (controller.signal.aborted) return;
        setIssues(previous => offset ? [...new Map([...previous, ...page].map(item => [item.row.complaint_id, item])).values()] : page);
        setHasMore(reports.data.length > perPage);
      } catch {
        if (!controller.signal.aborted) setLoadError("Public reports are temporarily unavailable.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [owner, scope, offset, attempt]);

  async function upvote(issue: Issue) {
    const id = issue.row.complaint_id;
    if (voting.current.has(id)) return;
    const controller = new AbortController();
    voting.current.set(id, controller);
    setBusy(current => [...current, id]); setActionError("");
    try {
      const result = await api<{ supportCount: number; supported: boolean }>(casePath(id) + "/support", {
        method: issue.supported ? "DELETE" : "POST", signal: controller.signal,
      });
      if (!controller.signal.aborted) setIssues(current => current.map(item => item.row.complaint_id !== id ? item :
        { ...item, supported: result.supported, row: { ...item.row, support_count: result.supportCount } }));
    } catch (error) {
      if (!controller.signal.aborted) setActionError(errorMessage(error));
    } finally {
      if (voting.current.get(id) === controller) voting.current.delete(id);
      if (!controller.signal.aborted) setBusy(current => current.filter(item => item !== id));
    }
  }

  const mine=scope==="mine";
  const [visible,setVisible]=useState(4);
  const ownIds = new Set(owned.filter(report => report.owner === owner).map(report => report.id));
  const issues: Issue[]=mine ? owned.map(report=>{
    const current=Object.keys(labels).find(key=>labels[key as PublicRow["status"]]===report.status) as PublicRow["status"]|undefined;
    return {
      owned:report, category:report.category, supported:false, mapped:Boolean(report.coordinates),
      row:{complaint_id:report.id,category_id:report.category,status:current??"submitted",summary:report.title,
        reporting_date:report.created,support_count:0,
        approximate_latitude:report.coordinates?.[0]??null,approximate_longitude:report.coordinates?.[1]??null},
    };
  }) : publicIssues;
  const pending=mine?ownedLoading:loading;
  const search = query.trim().toLowerCase();
  const narrowed = issues.filter(issue => (!status || issue.row.status === status) &&
    (!location || (location === "mapped") === issue.mapped) &&
    (!search || [issue.row.summary, issue.category, issue.row.complaint_id, issue.owned?.reference, issue.owned?.location]
      .join(" ").toLowerCase().includes(search)));
  const categories = new Map<string, string>();
  const counts = new Map<string, number>();
  for (const issue of issues) categories.set(issue.row.category_id, issue.category);
  for (const issue of narrowed) counts.set(issue.row.category_id, (counts.get(issue.row.category_id) ?? 0) + 1);
  const options = [...categories.entries()].sort((a,b) => a[1].localeCompare(b[1]));
  const statuses = [...new Set(issues.map(issue => issue.row.status))];
  const filtered = narrowed.filter(issue => !category || issue.row.category_id === category).sort((a,b) => {
    const order = b.row.reporting_date.localeCompare(a.row.reporting_date);
    return sort === "oldest" ? -order : sort === "supported" ? b.row.support_count - a.row.support_count || order : order;
  });
  const mapped = filtered.filter(issue => issue.mapped);

  return <section className={mine?"explore-issues mine-page":"explore-issues"} aria-labelledby="explore-title">
    <header className="explore-header">
      <div><h1 id="explore-title">{mine?"My Complaints":"Explore Issues"}</h1><p>{mine?"Review your submitted complaints and follow their progress.":"Browse reviewed public reports and see where issues are being reported in Bhopal."}</p></div>
      <div className="explore-actions">
        <a className="explore-primary" href="#/citizen/report"><Plus size={18} aria-hidden="true"/> Report an Issue</a>
        <div className="explore-toggle" role="group" aria-label="Issue view">
          <button type="button" aria-pressed={view==="map"} onClick={()=>setView("map")}><MapIcon size={16} aria-hidden="true"/> Map View</button>
          <button type="button" aria-label="Grid view" aria-pressed={view==="grid"} onClick={()=>setView("grid")}><LayoutGrid size={16} aria-hidden="true"/></button>
        </div>
      </div>
    </header>
    {(!mine||hasCommunity)&&<nav className="explore-toggle explore-scope" aria-label="Report scope">
      <a href="#/citizen/explore" aria-current={!mine?"page":undefined}>All Community Issues</a>
      <a href="#/citizen/explore/mine" aria-current={mine?"page":undefined}>My Complaints</a>
    </nav>}

    <section className="explore-filter" aria-label="Filter public issues">
      <div className="explore-filter-grid">
        <label>Search<span className="explore-search"><Search size={17} aria-hidden="true"/>
          <input type="search" placeholder="Search issues or IDs" value={query} onChange={e=>setQuery(e.target.value)}/></span></label>
        <label>Category<select value={category} onChange={e=>setCategory(e.target.value)}>
          <option value="">All categories</option>{options.map(([id,name])=><option key={id} value={id}>{name}</option>)}
        </select></label>
        <label>Status<select value={status} onChange={e=>setStatus(e.target.value)}>
          <option value="">All statuses</option>{statuses.map(value=><option key={value} value={value}>{labels[value]}</option>)}
        </select></label>
        <label>Location<select value={location} onChange={e=>setLocation(e.target.value)}>
          <option value="">All locations</option><option value="mapped">On the map</option><option value="unmapped">Location unpublished</option>
        </select></label>
        <label>Sort<select value={sort} onChange={e=>setSort(e.target.value)}>
          <option value="newest">Newest first</option><option value="oldest">Oldest first</option>{!mine&&<option value="supported">Most upvoted</option>}
        </select></label>
      </div>
      <div className="explore-chips" aria-label="Categories">
        <button type="button" aria-pressed={!category} onClick={()=>setCategory("")}>All categories <span>{narrowed.length}</span></button>
        {options.map(([id,name])=><button type="button" key={id} aria-pressed={category===id} onClick={()=>setCategory(category===id?"":id)}>
          {name} <span>{counts.get(id)??0}</span>
        </button>)}
      </div>
    </section>

    {mine ? <SummaryStrip reports={filtered.map(issue=>issue.owned!)} /> : <section className="explore-map-strip" aria-labelledby="explore-map-title">
      <span className="explore-map-icon"><MapIcon size={24} aria-hidden="true"/></span>
      <div><h2 id="explore-map-title"><i className="explore-pulse" aria-hidden="true"/> Interactive Civic Issue Map</h2>
        <p>{loadError&&!issues.length ? "Report counts unavailable" : pending&&!issues.length ? "Loading reports…" :
          <><strong>{filtered.length}</strong> shown · <strong>{mapped.length}</strong> on the map</>}</p>
      </div>
      <a href="#/citizen/map">Open Full Map <ArrowRight size={16} aria-hidden="true"/></a>
    </section>}

    {loadError&&<div className="explore-empty" role="alert"><p>{loadError}</p><button type="button" onClick={()=>retry(value=>value+1)}>Retry</button></div>}
    {actionError&&<p className="explore-feedback" role="alert">{actionError}</p>}
    {view==="map" ? <IssueMap reports={mapped.map(issue=>issue.owned??mapReport(issue))} embedded/> :
      filtered.length ? <div className="explore-grid">{filtered.slice(0,mine?visible:undefined).map(issue=>{
        if(mine && issue.owned) return <PersonalCard key={issue.owned.id} item={issue.owned}/>;
        const { row }=issue;
        const firstSentence=row.summary.match(/^.{1,100}?[.!?](?=\s|$)/)?.[0] ?? row.summary.slice(0,100);
        const title=firstSentence.length<row.summary.length && !/[.!?]$/.test(firstSentence) ? firstSentence+"…" : firstSentence;
        return <article className="explore-card" key={row.complaint_id}>
          <header><div className="explore-card-meta"><span className="explore-issue-id">{issue.owned?.reference??"#"+row.complaint_id.slice(0,8)}</span> <span>· {issue.category}</span>
            <small><MapPin size={14} aria-hidden="true"/> {issue.owned?.location??(issue.mapped?"Approximate public location":"Location unpublished")}</small></div>
            <span className="explore-status" data-status={row.status}>
              {row.status==="in_progress"&&<i className="explore-pulse" aria-hidden="true"/>}{labels[row.status]}
            </span>
          </header>
          {ownIds.has(row.complaint_id) &&
            <EvidencePhoto complaintId={row.complaint_id} alt={"Your photo for " + title} />}
          <div className="explore-card-body"><h2>{title}</h2>
            {title!==row.summary&&<p className="explore-summary">{row.summary}</p>}
            <time dateTime={row.reporting_date}>{formatDate.format(new Date(row.reporting_date))}</time>
          </div>
          <footer>
            {issue.owned?<a className="explore-details-link" href={"#/citizen"+casePath(row.complaint_id)}>View details <ArrowRight size={15} aria-hidden="true"/></a>:<>
            <button type="button" aria-pressed={issue.supported} aria-label={issue.supported?"Remove upvote":"Upvote"}
              disabled={busy.includes(row.complaint_id)} onClick={()=>void upvote(issue)}>
              <ArrowUp size={15} aria-hidden="true"/> {issue.supported?"Upvoted":"Upvote"} ({row.support_count})
            </button>
            <details><summary>View details <ArrowRight size={15} aria-hidden="true"/></summary>
              <p>{row.summary}</p>
              <p className="explore-public-id">Public ID: {row.complaint_id}</p>
              {issue.mapped&&<p>Approximate coordinates: {row.approximate_latitude}, {row.approximate_longitude}</p>}
            </details></>}
          </footer>
        </article>;
      })}</div> : !loadError&&<div className="explore-empty" role="status">
        {pending?"Loading reports…":issues.length?"No reports match these filters.":mine?"You haven’t submitted a complaint yet.":"No reviewed public reports are available yet."}
      </div>}
    {mine&&view==="grid"&&filtered.length>visible&&<button className="explore-more" onClick={()=>setVisible(value=>value+4)}>Load more complaints</button>}
    {!mine&&hasMore&&!loadError&&<button className="explore-more" type="button" disabled={loading}
      onClick={()=>setOffset(value=>value+perPage)}>{loading?"Loading…":"Load More Reports"}</button>}
  </section>;
}
