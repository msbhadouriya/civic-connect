import { useEffect, useRef, useState } from "react";
import { Bell, ChevronDown, ShieldCheck, FileWarning, Search } from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import LoginDialog from "../components/LoginDialog";
import { getSupabaseClient } from "../lib/supabase";
import { AdminLayout, livePages } from "./AdminPreview";
import { DataTable, ErrorState, LoadingSkeleton, PageHeader, PriorityBadge, SectionCard,  StatusBadge } from "./components";
import { shortDate, statuses } from "./contracts";
import type { Priority, Status } from "./contracts";
import "./admin.css";
import "./liveTheme.css";
import LiveIssueMap from "./LiveIssueMap";
import ComplaintReview from "./ComplaintReview";

import LiveDashboard from "./LiveDashboard";
export type Summary = {
  reference: string;
  title: string;
  verification?:string; location?:string; lat?:number; lng?:number;
  category: string;
  status: Status;
  priority: Priority | null;
  submitted_at: string;
  duplicate_reference?: string | null;
  duplicate_reason?: string | null;
  reporter_count?: number;
};
type Results = { rows: Summary[] };
const pageSize = 25;

type Selection = Pick<Summary,"reference"|"duplicate_reference">;
function DuplicateGroups({ rows, open }: { rows: Summary[]; open: (row: Selection) => void }) {
  const byId = new Map(rows.map(row => [row.reference, row]));
  const groups = new Map<string, Summary[]>();
  for (const row of rows) {
    if (!row.duplicate_reference) continue;
    let original: string = row.duplicate_reference;
    const seen = new Set([row.reference]);
    while (!seen.has(original)) {
      seen.add(original);
      const next = byId.get(original)?.duplicate_reference;
      if (!next) break;
      original = next;
    }
    const group = groups.get(original) ?? [];
    group.push(row);
    groups.set(original, group);
  }
  if (!groups.size) return null;
  return <SectionCard title="Related reports on this page">
    {Array.from(groups, ([reference, matches]) => <div key={reference} className="ad-actions">
      <button className="ad-button ad-secondary" onClick={() => open(byId.get(reference) ?? { reference })}>
        Review original {reference}
      </button>
      {matches.map(row => <button className="ad-button ad-secondary" key={row.reference}
        onClick={()=>open(row)}>{row.reference} · {row.duplicate_reason}</button>)}
    </div>)}
  </SectionCard>;
}

function CommunitySignal({ count = 0 }: { count?: number }) {
  if (count < 2) return null;
  const level = count >= 6 ? "Critical" : count >= 4 ? "High" : "Elevated";
  return <strong className="ad-community-signal" data-level={level}>
    <FileWarning size={16} aria-hidden="true" />{count} citizens · {level} attention
  </strong>;
}

function ComplaintTable({ rows, open }: { rows: Summary[]; open: (row: Summary) => void }) {
  return <DataTable rows={rows} rowKey={row => row.reference} pageSize={pageSize} onRowClick={open} columns={[
    { heading: "ID", sortValue: row=>row.reference??"", render: row => <code>{row.reference}</code> },
    { heading: "Complaint", sortValue: row=>row.title??"", render: row => <div className="ad-tabletitle"><strong>{row.title}</strong><PriorityBadge value={row.priority ?? "unassessed"}/>{row.duplicate_reference&&<small>Possible match · {row.duplicate_reference} · {row.duplicate_reason}</small>}<CommunitySignal count={row.reporter_count}/></div> },
    { heading:"Locality",sortValue:r=>r.location??"",render:r=>r.location||"—" },
    { heading:"Category",sortValue:r=>r.category,render:r=>r.category },
    { heading: "Status", sortValue: row=>row.status??"", render: row => <StatusBadge value={row.status} /> },
    { heading: "Submitted", sortValue: row=>row.submitted_at??"", render: row => shortDate(row.submitted_at) },
    { heading:"Action",render:r=><button className="ad-button ad-secondary" onClick={e=>{e.stopPropagation();open(r)}}>Inspect</button> },
  ]} />;
}


const waiting=(r:Summary)=>["submitted","pending","reopened"].includes(r.status);
function useReports(admin?:string){
  const [attempt,retry]=useState(0);
  const [result,setResult]=useState<{owner:string;rows?:Summary[]}>();
  const [places,setPlaces]=useState<Record<string,Partial<Summary>>>({});
  useEffect(()=>{
    if(!admin){setResult(undefined);setPlaces({});}
    if(!admin)return;
    const controller=new AbortController(),signal=controller.signal;
    void (async()=>{
      const records=new Map<string,Summary>();
      for(let offset=0;!signal.aborted;offset+=pageSize){
        const {data,error}=await getSupabaseClient().rpc("civic_admin_complaint_preview",{
          overview:false,page_offset:offset,search_query:"",status_filter:null
        }).abortSignal(signal);
        if(error||!data)throw Error();
        const page=(data as Results).rows;
        for(const row of page)records.set(row.reference,row);
        if(page.length<=pageSize)break;
      }
      if(!signal.aborted)setResult({owner:admin,rows:[...records.values()]});
    })().catch(()=>{if(!signal.aborted)setResult({owner:admin})});
    return ()=>controller.abort();
  },[admin,attempt]);
  const rows=result?.owner===admin?result?.rows:undefined;
  useEffect(()=>{
    if(!rows)return;
    setPlaces({});
    const controller=new AbortController(),signal=controller.signal;
    // The summary RPC omits addresses. Keep only location fields from authorized reads.
    let index=0;
    async function worker(){
      while(!signal.aborted&&index<rows!.length){
        const {reference}=rows![index++];
        let place:Partial<Summary>={};
        try{
          const {data,error}=await getSupabaseClient().rpc("civic_admin_review",{reference,operation:"read"}).abortSignal(signal);
          if(!error&&data){
            const {location,lat,lng,verification}=data as Partial<Summary>;
            place={verification,location:location?.trim(),lat,lng};
          }
        }catch{/* A missing location must not block the register. */}
        if(!signal.aborted)setPlaces(prev=>({...prev,[reference]:place}));
      }
    }
    for(let i=0;i<3;i++)void worker();
    return ()=>controller.abort();
  },[rows]);
  return {rows:rows?.map(r=>({...r,...places[r.reference]})),locating:!!rows&&Object.keys(places).length<rows.length,
    failed:!!result&&result.owner===admin&&!rows,refresh:()=>retry(n=>n+1)};
}

function Register({rows,path,open,refresh,initial,period,clear,target}:{target?:string;period?:number;clear:()=>void;rows:Summary[];path:string;open:(row:Selection)=>void;refresh:()=>void;initial:string}){
  const queue=path==="/verification";
  const [filter,setFilter]=useState(initial);
  const [selection,select]=useState(target??"");
  useEffect(()=>{if(target)select(target)},[target]);
  const list=rows;
  const visible=filter?list.filter(r=>r.status===filter):list;
  const current=rows.find(r=>r.reference===selection);
  if(queue&&selection)return <ComplaintReview inline key={selection} reference={selection} match={current?.duplicate_reference} close={()=>{select("");clear()}} refresh={refresh}/>;
  return <>
    <PageHeader title={livePages[path]} description={queue?"Inspect evidence, assign field work and verify completed repairs.":"Search and review Civic Connect complaints."}/>
    {period&&<div><button className="ad-button ad-secondary" onClick={()=>{setFilter("");clear()}}>Since {new Date(period).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata"})} ×</button></div>}
    <div className="live-tabs">{["",...Object.keys(statuses)].map(k=>
      <button key={k} aria-pressed={filter===k} onClick={()=>setFilter(k)}>{statuses[k as Status]??"All"} · {k?list.filter(r=>r.status===k).length:list.length}</button>)}</div>
    {queue?<SectionCard title="Complaints Queue" actions={<b>{visible.length}</b>}>
      <DataTable rows={visible} rowKey={r=>r.reference} pageSize={pageSize} onRowClick={r=>select(r.reference)} columns={[
        {heading:"ID",render:r=><code>{r.reference}</code>},
        {heading:"Complaint",render:r=><div className="ad-tabletitle"><strong>{r.title}</strong><small>{r.category}</small><CommunitySignal count={r.reporter_count}/></div>},
        {heading:"Submitted",render:r=>shortDate(r.submitted_at)},
        {heading:"Status",render:r=>r.status==="pending"&&r.verification==="verified"?<strong>Verified</strong>:<StatusBadge value={r.status}/>},
        {heading:"Action",render:r=>{
          const closed=["rejected","resolved"].includes(r.status);
          const action=r.status==="in_progress"||r.status==="pending"&&r.verification==="verified";
          return <button className="ad-button ad-secondary" onClick={()=>select(r.reference)}>{closed?"View":action?"Open Action":"Inspect"}</button>
        }}
      ]}/>
    </SectionCard>:<SectionCard title="Complaint register" actions={<b>{visible.length}</b>}><ComplaintTable rows={visible} open={open}/></SectionCard>}
    {!queue&&<DuplicateGroups rows={visible} open={open}/>}
  </>
}

export default function LiveAdminPreview({path}:{path:string}) {
  const { session, profile, loading, profileLoading, recovery, logout } = useAuth();
  const login = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [signOutError, setSignOutError] = useState(false);
  const [query,setQuery]=useState("");
  const eligible = session && !recovery && profile?.role === "admin" && profile.account_status === "active";
  const {rows,failed,refresh,locating}=useReports(eligible?session.user.id:undefined);
  const [selected,select]=useState<Selection>();
  const [menu,setMenu]=useState("");
  const [target,setTarget]=useState<string>();
  const [initial,setInitial]=useState("");
  const [period,setPeriod]=useState<number>();
  const [seen,setSeen]=useState("");
  const pending=rows?.filter(waiting)??[];
  const visible=rows?.filter(r=>(path!=="/complaints"||!period||Date.parse(r.submitted_at)>=period)&&[r.reference,r.title,r.category,statuses[r.status],r.location].join(" ").toLowerCase().includes(query.toLowerCase()));
  const current=query&&path==="/"?"/complaints":path;
  const name=profile?.full_name||"Admin";
  const signout=<button className="ad-button ad-secondary" onClick={async()=>{
    setMenu("");
    setSignOutError(false);
    try {
      await logout();
      window.location.replace("#/home");
    } catch {
      setSignOutError(true);
    }
  }}>Sign out</button>;
  useEffect(()=>{
    const dismiss=(e:Event)=>{if(!(e.target as Element)?.closest?.(".ad-topactions"))setMenu("")};
    const escape=(e:KeyboardEvent)=>{if(e.key==="Escape")setMenu("")};
    document.addEventListener("pointerdown",dismiss);document.addEventListener("keydown",escape);
    return ()=>{document.removeEventListener("pointerdown",dismiss);document.removeEventListener("keydown",escape)};
  },[]);
  useEffect(()=>{
    const focus=(e:KeyboardEvent)=>{
      if(search.current && (e.ctrlKey||e.metaKey) && e.key.toLowerCase()==="k" && !document.querySelector("dialog[open]")){
        e.preventDefault();search.current.focus();
      }
    };
    window.addEventListener("keydown",focus);return ()=>window.removeEventListener("keydown",focus);
  },[]);
  useEffect(()=>{setQuery("");select(undefined);setMenu("");if(path!=="/verification")setTarget(undefined);if(path!=="/complaints"){setInitial("");setPeriod(undefined)}if(search.current)search.current.value=""},[path,session?.user.id]);
  return <div className="live-admin" data-mode="light">
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Urbanist:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap" />
    <AdminLayout path={path} active={current} counts={rows?{"/complaints":rows.length,"/verification":pending.length}:undefined} title={livePages[path]} live user={eligible?profile.full_name||"Admin":undefined}
      toolbar={eligible?<form className="live-search" onSubmit={e=>{
        e.preventDefault();setQuery(search.current?.value.trim()??"");
      }}><Search size={16}/><input type="search" ref={search} maxLength={120} aria-label="Search complaints" placeholder="Search complaints, IDs, areas…" onChange={e=>{setQuery(e.target.value.trim());setInitial("")}}/><kbd>Ctrl K</kbd></form>:undefined}
      collapsed={collapsed} onCompact={setCollapsed} actions={eligible?<>
          <a className="ad-button live-shortcut" aria-label="Verification Centre" href="#/admin/verification"><ShieldCheck size={17}/><span>Verification Centre</span></a>
          <button className="ad-iconbutton live-bell" aria-label="Notifications" aria-expanded={menu==="alerts"} onClick={()=>{setMenu(menu==="alerts"?"":"alerts");setSeen(pending[0]?.reference??"")}}><Bell size={18}/>{pending.length>0&&pending[0].reference!==seen&&<i/>}</button>
          <button className="live-person" aria-label="Account menu" aria-expanded={menu==="profile"} onClick={()=>setMenu(menu==="profile"?"":"profile")}><span className="ad-avatar">{name.split(/ +/).slice(0,2).map(n=>n[0]).join("").toUpperCase()}</span><span>{name}</span><ChevronDown size={16}/></button>
          {menu&&<div className="ad-card live-pop">{menu==="profile"?<><strong>{name}</strong><p>Administrator</p>{signout}</>:<><strong>Awaiting review · {pending.length}</strong>{pending.slice(0,6).map(r=><button className="live-feed" key={r.reference} onClick={()=>{select(r);setMenu("")}}>{r.reference} · {r.title}</button>)}<a href="#/admin/verification" onClick={()=>setMenu("")}>Verification Centre →</a></>}</div>}
        </>:session&&signout}>
      {signOutError && <p role="alert">Sign-out failed. Please try again.</p>}
      {loading || profileLoading ? <LoadingSkeleton /> : eligible ?
        <>
        {selected&&<ComplaintReview inspect={()=>{
          setTarget(selected.reference);
          setQuery("");
          setPeriod(undefined);
          setInitial("");
          select(undefined);
          window.location.hash="/admin/verification";
        }} key={session.user.id+selected.reference} reference={selected.reference} match={selected.duplicate_reference} close={()=>select(undefined)} refresh={refresh}/>}
        {failed?<ErrorState retry={refresh}/>:!visible?<LoadingSkeleton/>:current==="/"?<LiveDashboard rows={visible} locating={locating} open={select} filter={(key,start)=>{setPeriod(start);setInitial(key)}}/>:
        current==="/map"?<><PageHeader title="Issue Map" description="Bhopal · Explore complaints by location."/><LiveIssueMap rows={visible} open={select} locating={locating}/></>:
        <Register target={current==="/verification"?target:undefined} key={session.user.id+current+initial} period={period} clear={()=>{setTarget(undefined);setPeriod(undefined);setInitial("")}} initial={initial} rows={visible} path={current} open={select} refresh={refresh}/>}
        </> :
        <SectionCard title="Admin sign-in required">
          <p>{session ? "This account does not have active administrator access." : "Sign in with an authorized Civic Connect admin account."}</p>
          {!session && <button className="ad-button" onClick={() => login.current?.showModal()}>Sign in</button>}
          <a className="ad-link" href="#/home">Return home</a>
        </SectionCard>}
      {!session && !loading && <LoginDialog dialogRef={login} mode="sign-in" onDismiss={() => {}} />}
    </AdminLayout>
  </div>;
}
