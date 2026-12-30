import { useEffect, useRef, useState } from "react";
import EvidencePhoto from "../citizen/EvidencePhoto";
import { getSupabaseClient } from "../lib/supabase";
import L from "leaflet";
import { ArrowLeft, CheckCircle2, MapPin, X } from "lucide-react";
import { StatusBadge } from "./components";
import type { Status } from "./contracts";

const supervisors=["Aarav Sharma","Neha Verma","Rohan Patel","Isha Singh"];
const desks=["Public Works","Drainage","Sanitation","Street Lighting","Water Works"];
function suggestedDesk(category:string){
  if(/drain|sewage/i.test(category))return desks[1];
  if(/waste|garbage|sanitation/i.test(category))return desks[2];
  if(/streetlight|lighting/i.test(category))return desks[3];
  if(/water/i.test(category))return desks[4];
  return /road|infrastructure/i.test(category)?desks[0]:"";
}
const dateTime=(value:string)=>new Date(value).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"});
type Review = {
  supervisor?:string; after_path?:string; checked_at?:string; before_id?:string;
  citizen?:string; submitted_at?:string; remarks?:string;
  id: string; title: string; description: string; category: string; priority: string;
  version: string; verification: string; status: Status; department: string | null;
  location: string | null; lat: number | null; lng: number | null; routed: boolean;
  original: string | null; photos: string[];
};

export default function ComplaintReview({ reference, match, close, refresh, inline, inspect }: { inspect?:()=>void; inline?: boolean;
  reference: string; match?: string | null; close: () => void; refresh: () => void;
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const rejection=useRef<HTMLDialogElement>(null);
  const [report,setReport]=useState<Review>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [department,setDepartment]=useState("");
  const [custom,setCustom]=useState(false);
  const [supervisor,setSupervisor]=useState("");
  const [rejectionNote,setRejectionNote]=useState("");
  const [manualSupervisor,setManualSupervisor]=useState(false);
  const [reason,setReason]=useState("");
  const [original,setOriginal]=useState(match??"");
  const [remarks,setRemarks]=useState("");
  const [confirmed,setConfirmed]=useState(false);
  const [beforeReady,setBeforeReady]=useState(false);
  const [before,setBefore]=useState("");
  const closed=report?.status==="resolved"||report?.status==="rejected";
  const working=report?.status==="in_progress";
  const stageTwo=working||report?.status==="pending"&&report.verification==="verified";
  const duplicate=reason==="Duplicate Complaint";
  async function run(operation:string,detail?:string,signal?:AbortSignal){
    if(!signal&&busy)return;
    setBusy(true);setError("");
    try{
      const {data,error}=await getSupabaseClient().rpc("civic_admin_field_review",{
        reference,operation,expected:report?.version,detail:detail?.trim(),
        notes:["reject","duplicate"].includes(operation)&&rejectionNote.trim()?rejectionNote.trim():undefined,
        supervisor_name:supervisor.trim()||undefined,
        photo_path:operation==="qa"?report?.after_path:undefined,
        before_id:operation==="qa"?before:undefined
      }).abortSignal(signal??AbortSignal.timeout(25000));
      if(signal?.aborted)return;
      if(error||!data){
        if(operation==="duplicate"&&error?.code==="22023"){
          setError("Enter an earlier, non-rejected complaint ID.");return;
        }
        throw Error();
      }
      const saved=data as Review;
      setReport(saved);
      setBefore(saved.before_id||saved.photos[0]||"");
      setSupervisor(saved.supervisor||"");
      const desk=saved.department||suggestedDesk(saved.category);
      setDepartment(desk);setCustom(!!desk&&!desks.includes(desk));
      setRejectionNote("");setConfirmed(false);
      rejection.current?.close();
      if(operation!=="read")refresh();
      if(operation!=="read" && (saved.status==="resolved"||saved.status==="rejected")){
        close();
        window.scrollTo(0,0);
        return;
      }
      if(inline&&["verify","dispatch"].includes(operation))window.scrollTo(0,0);
    }catch{
      if(!signal?.aborted)setError("Could not confirm the latest complaint state. Reload before continuing.");
    }finally{if(!signal?.aborted)setBusy(false)}
  }
  useEffect(()=>{
    const modal=dialog.current;
    modal?.showModal();
    const controller=new AbortController();
    void run("read",undefined,controller.signal);
    return ()=>{controller.abort();modal?.close()};
  },[]);
  const proof=report&&<section className="case-proof" aria-label="Photo evidence">
    {!inline&&<h3>Photo evidence</h3>}
    {report.photos.length?report.photos.map(id=><EvidencePhoto admin key={id} mediaId={id} complaintId={report.id} alt={"Complaint evidence for "+reference}/>):<p>No photos attached.</p>}
  </section>;
  const info=report&&<div className="work-info">
    <section><h3>Complaint Info</h3><h2>{report.title}</h2>{!inline&&<h4>Description</h4>}<p>{report.description}</p>
      <dl className="case-info">
        <dt>Category</dt><dd>{report.category}</dd><dt>Priority</dt><dd>{report.priority||"Unassessed"}</dd>
        <dt>Citizen</dt><dd>{report.citizen||"Not available"}</dd>
        {report.submitted_at&&<><dt>Submitted</dt><dd>{dateTime(report.submitted_at)}</dd></>}
        <dt>Last update</dt><dd>{dateTime(report.version)}</dd>
        <dt>Verification</dt><dd>{report.verification}</dd>
        <dt>Department</dt><dd>{report.department||"Unassigned"}</dd>
        {report.supervisor&&<><dt>Field Supervisor</dt><dd>{report.supervisor}</dd></>}
        {(report.original||match)&&<><dt>{report.original?"Duplicate of":"Possible match"}</dt><dd>{report.original||match}</dd></>}
      </dl>
    </section>
    <section><h3><MapPin size={17}/>Location Data</h3><p>{report.location||"Location unavailable"}</p>
      {report.lat!=null&&report.lng!=null?<><code>{report.lat}, {report.lng}</code><CaseMap lat={report.lat} lng={report.lng}/></>:<p>No coordinates saved.</p>}
    </section>
  </div>;
  const warning=error&&<p role="alert">{error} <button className="ad-button ad-secondary" disabled={busy} onClick={()=>void run("read")}>Reload</button></p>;
  const content=<>
    <header className="case-line">
      {inline&&<button className="ad-button ad-secondary" disabled={busy} onClick={close}><ArrowLeft size={16}/>Queue</button>}
      <h2 id="review-dialog-title">{reference}</h2>
      {report&&<StatusBadge value={report.status}/>}
      {!inline&&<button className="ad-iconbutton" aria-label="Close" onClick={close}><X size={19}/></button>}
    </header>
    {busy&&<p role="status">{report?"Saving…":"Loading complaint…"}</p>}
    {warning}
    {report&&(!inline?<>{info}{proof}<div className="case-actions"><button className="ad-button" onClick={inspect}>Open Verification Centre</button></div></>:<>
      <h2 className="case-title">{closed?"Complaint details":stageTwo?"Step 2 · Action & Resolution":"Step 1 · Inspection"}</h2>
      {!stageTwo&&!report.checked_at&&proof}
      {(working||report.checked_at)&&<section className="work-qa">
        <h3>QA Check</h3>
        <div className="case-proof">
            {before?<div onLoadCapture={e=>{if(e.target instanceof HTMLImageElement)setBeforeReady(true)}} onErrorCapture={()=>setBeforeReady(false)}>
              <EvidencePhoto admin key={before} complaintId={report.id} mediaId={before} alt="Original complaint evidence"/>
            </div>:<p>Original evidence unavailable. QA cannot proceed.</p>}
            {report.photos.length>1&&!closed&&!report.checked_at&&<select aria-label="Original complaint photo" value={before} onChange={e=>{setBeforeReady(false);setConfirmed(false);setBefore(e.target.value)}}>
              {report.photos.map((id,i)=><option key={id} value={id}>Photo {i+1}</option>)}
            </select>}
        </div>
        {report.checked_at?<p className="work-pass"><CheckCircle2 size={18}/>QA approved · {dateTime(report.checked_at)}</p>:working&&report.supervisor&&<>
          <label className="work-confirm"><input type="checkbox" checked={confirmed} disabled={!beforeReady||busy} onChange={e=>setConfirmed(e.target.checked)}/>I reviewed the original photo and verified the repair.</label>
          <button className="ad-button" disabled={!confirmed||busy||!beforeReady} onClick={()=>void run("qa")}>Approve QA</button>
        </>}
      </section>}
      {stageTwo&&!closed&&<fieldset disabled={busy}>
        <label>Assign Department
          <select disabled={report.routed||working} value={custom?"custom":department} onChange={e=>{setCustom(e.target.value==="custom");setDepartment(e.target.value==="custom"?"":e.target.value)}}>
            <option value="">Choose department</option>{desks.map(d=><option key={d}>{d}</option>)}<option value="custom">Other internal department</option>
          </select>
        </label>
        {custom&&<input aria-label="Internal department" disabled={report.routed||working} maxLength={100} value={department} onChange={e=>setDepartment(e.target.value)}/>}
        <label>Field Supervisor
          <select disabled={!!report.supervisor} value={report.supervisor||(manualSupervisor?"manual":supervisor)}
            onChange={e=>{
              const manual=e.target.value==="manual";
              setManualSupervisor(manual);
              setSupervisor(manual?"":e.target.value);
            }}>
            <option value="">Select a supervisor</option>
            {report.supervisor?<option value={report.supervisor}>{report.supervisor}</option>:<>
              <optgroup label="Demo supervisors">
                {supervisors.map(name=><option key={name} value={name+" (Demo)"}>{name}</option>)}
              </optgroup>
              <option value="manual">Enter another name</option>
            </>}
          </select>
        </label>
        {manualSupervisor&&!report.supervisor&&<label>Supervisor name<input value={supervisor} maxLength={100} onChange={e=>setSupervisor(e.target.value)}/></label>}
        {working&&!report.supervisor&&<button className="ad-button" disabled={supervisor.trim().length<2} onClick={()=>void run("supervisor")}>Assign supervisor</button>}
        {working&&<label>Resolution remarks for the citizen<textarea rows={3} maxLength={200} value={remarks} onChange={e=>setRemarks(e.target.value)}/></label>}
      </fieldset>}
      {stageTwo&&!working&&proof}
      {info}
      {!closed&&<>
        {working&&!report.checked_at&&<p>Approve QA before resolving this complaint.</p>}
        <footer className="work-bar">
          <button className="ad-button ad-secondary" disabled={busy} onClick={()=>rejection.current?.showModal()}>Reject</button>
          {!stageTwo?<button className="ad-button" disabled={busy||!report.photos.length} onClick={()=>void run("verify")}>Verify</button>:
            !working?<button className="ad-button" disabled={busy||department.trim().length<2||supervisor.trim().length<2} onClick={()=>void run("dispatch",department)}>Start In Progress</button>:
            <button className="ad-button" disabled={busy||!report.checked_at||remarks.replace(/\s/g,"").length<5} onClick={()=>{if(confirm("Resolve "+reference+" and notify the citizen?"))void run("resolve",remarks)}}>Mark as Resolved</button>}
        </footer>
        <dialog className="work-reject" ref={rejection} aria-label="Reject complaint" onCancel={e=>{if(busy)e.preventDefault()}}>
          <h2>Reject {reference}</h2>
          <label>Reason<select value={reason} onChange={e=>{setReason(e.target.value);setError("")}}>
            <option value="">Select a reason</option>{["Irrelevant Image","Blurry / Fake Photo","Duplicate Complaint","Wrong Location"].map(r=><option key={r}>{r}</option>)}
          </select></label>
          {duplicate&&<label>Original complaint ID<input placeholder="Optional" maxLength={60} value={original} onChange={e=>setOriginal(e.target.value)}/></label>}
          <label>Admin note (optional, private)<textarea rows={3} maxLength={500} value={rejectionNote} onChange={e=>setRejectionNote(e.target.value)}/></label>
          {warning}
          <div className="case-actions"><button className="ad-button ad-secondary" disabled={busy} onClick={()=>rejection.current?.close()}>Cancel</button>
          <button className="ad-button ad-secondary" disabled={!reason||busy} onClick={()=>duplicate&&original.trim()?void run("duplicate",original):void run("reject",reason)}>Confirm rejection</button></div>
        </dialog>
      </>}
    </>)}
  </>;
  return inline?<section className="case-review work-page">{content}</section>:<dialog className="ad-review case-review" ref={dialog} aria-labelledby="review-dialog-title" onCancel={e=>{e.preventDefault();close()}}>{content}</dialog>;
}

function CaseMap({lat,lng}:{lat:number;lng:number}){
  const node=useRef<HTMLDivElement>(null);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    const map=L.map(node.current!,{scrollWheelZoom:false}).setView([lat,lng],16);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{
      attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).on("tileerror",()=>setFailed(true)).addTo(map);
    L.circleMarker([lat,lng],{color:"#fff",fillColor:"#dc2626",fillOpacity:1,radius:9}).addTo(map);
    const observer=new ResizeObserver(()=>map.invalidateSize());
    observer.observe(node.current!);
    return ()=>{observer.disconnect();map.remove()};
  },[lat,lng]);
  return <><div className="work-map" ref={node}/>{failed&&<small>Map tiles unavailable. Use the coordinates above.</small>}</>;
}
