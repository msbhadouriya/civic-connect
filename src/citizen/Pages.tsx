import { useEffect, useRef, useState } from "react";
import { passwordHint, passwordIsStrong, safeAuthError, useAuth } from "../auth/AuthProvider";
import type { FormEvent } from "react";
import { Avatar, AvatarControls } from "./Avatar";
import { complaintUrl, formatDate } from "./mock";
import { api, errorMessage } from "./api";
import { casePath } from "./live";
import { evidenceOperation } from "./submission";
import type { Complaint, Notice, Profile } from "./mock";
import { PageHeading, ReportCard, ReportFilters, ReportList, StatusBadge, useReportFilters } from "./ui";

export function Overview({ profile,reports,nearby,notices }:{profile:Profile;reports:Complaint[];nearby?:Complaint;notices:Notice[]}) {
  return <>
    <PageHeading title={`Welcome, ${profile.name}`} description={`${profile.location} · Help improve your neighbourhood by recording and tracking civic issues.`} action={<a className="cp-button" href="#/citizen/report">Report an Issue</a>}/>
    <div className="cp-stats">{[
      ["Total reported",reports.length],
      ["Pending",reports.filter(r=>r.status==="Pending"||r.status==="Submitted").length],
      ["In progress",reports.filter(r=>r.status==="In Progress"||r.status==="Reopened").length],
      ["Resolved",reports.filter(r=>r.status==="Resolved").length],
    ].map(([label,count])=><div className="cp-card" key={label}><p>{label}</p><strong>{count}</strong></div>)}</div>
    <div className="cp-dashboard-grid">
      <section className="cp-stack"><h2>Recent complaints</h2><ReportList reports={reports.slice(0,3)}/></section>
      <div className="cp-stack">
        <section className="cp-stack"><h2>Nearby issues</h2>{nearby?<ReportCard report={nearby}/>:<p>No nearby issues yet.</p>}<a className="cp-secondary" href="#/citizen/map">View on Map</a></section>
        <section className="cp-card cp-stack"><h2>Recent activity</h2>{notices.length?notices.slice(0,3).map(n=><div key={n.id}><a className="cp-text-link" href={complaintUrl(n.complaintId)}>{n.detail}</a><p className="cp-meta">{formatDate(n.created)}</p></div>):<p>No recent activity.</p>}</section>
      </div>
    </div>
  </>;
}

export function Complaints({ reports, explore=false }: {reports:Complaint[];explore?:boolean}) {
  const filters=useReportFilters(reports);
  return <>
    <PageHeading title={explore?"Explore issues":"My complaints"} description={explore?"Browse reviewed public issues near Bhopal.":"Search your reports and follow each complaint’s progress."} action={<a className="cp-button" href="#/citizen/report">Report an Issue</a>}/>
    <ReportFilters filters={filters}/>
    <p className="cp-meta" aria-live="polite">{filters.filtered.length} {filters.filtered.length===1?"complaint":"complaints"}</p>
    <ReportList reports={filters.filtered}/>
  </>;
}

export function Details({ report, onChange }: {report:Complaint;onChange:()=>void}) {
  const [feedback,setFeedback]=useState("");
  const [reason,setReason]=useState("");
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const [files,setFiles]=useState<{id:string; evidence_type:string}[]>();
  const [checks,setChecks]=useState<string[]>([]);
  const [retry,setRetry]=useState(0);
  const [file,setFile]=useState<File>();
  const operation=useRef<{reason:string;key:string}>(undefined);
  const uploadKey=useRef<string>(undefined);
  const lock=useRef(false);
  const path=casePath(report.id);
  useEffect(()=>{
    const controller=new AbortController(),{signal}=controller;
    const show=(error:unknown)=>{if(!signal.aborted)setMessage(errorMessage(error));};
    void api<{id:string;evidence_type:string}[]>(path+"/evidence",{signal}).then(data=>{if(!signal.aborted)setFiles(data);},show);
    const validations=[
      api<{status:string;candidates:unknown[]}>(path+"/ai-duplicate-assessment",{signal}).then(value=>
        value.status==="NO_AUTHORIZED_CANDIDATES"?"No reviewed public candidates found.":
        value.candidates.length?value.candidates.length+" possible public candidates. Visual comparison unavailable.":"Duplicate screening requires additional reference data."),
      api<{result:string;jurisdiction:{name?:string}|null}>(path+"/jurisdiction",{signal}).then(value=>
        value.jurisdiction?.name??"Jurisdiction pending verified boundaries and location."),
    ];
    void Promise.allSettled(validations).then(results=>{
      if(!signal.aborted)setChecks(results.map((result,index)=>result.status==="fulfilled"?result.value:
        (index===0?"Duplicate screening":"Jurisdiction check")+" temporarily unavailable."));
    });
    return ()=>controller.abort();
  },[path,retry]);
  async function action(operation:()=>Promise<void>){
    if(lock.current)return;
    lock.current=true;setBusy(true);setMessage("");
    try{await operation();}catch(error){setMessage(errorMessage(error));}finally{lock.current=false;setBusy(false);}
  }
  return <>
    <PageHeading title={report.title} description={report.reference??report.id} action={<a className="cp-secondary" href="#/citizen/complaints">Back to My Complaints</a>}/>
    <div className="cp-dashboard-grid">
      <section className="cp-card cp-stack">
        <div className="cp-row cp-between"><h2>Complaint details</h2><StatusBadge status={report.status}/></div>
        <p>{report.description}</p>
        <dl className="cp-facts">{Object.entries({Category:report.category,Location:report.location,"Reported on":formatDate(report.created),Department:report.department}).map(([key,value])=><div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
        {checks.map(item=><p key={item} className="cp-note">{item}</p>)}
        <h3>Private evidence</h3>
        {!files?<p>Evidence is loading or unavailable. <button className="cp-secondary" onClick={()=>setRetry(n=>n+1)}>Retry</button></p>:
          files.length?files.map(item=><button key={item.id} disabled={busy} className="cp-secondary" onClick={()=>void action(async()=>{
            const blob=await api<Blob>(path+"/evidence/"+encodeURIComponent(item.id)+"/download",{download:true});
            const url=URL.createObjectURL(blob), link=document.createElement("a");
            link.href=url;link.download="civic-evidence.webp";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
          })}>Download {item.evidence_type.replace(/_/g," ")}</button>):<p>No evidence recorded yet.</p>}
        {files&&!files.some(item=>item.evidence_type==="initial_report")&&report.status==="Submitted"&&<>
          <label>Attach missing report photo<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event=>{
            setFile(event.target.files?.[0]);uploadKey.current=undefined;
          }}/></label>
          <button className="cp-secondary" disabled={!file||busy} onClick={()=>void action(async()=>{
            if(!file)return;
            if(!["image/jpeg","image/png","image/webp"].includes(file.type)||!file.size||file.size>5*1024*1024){
              setMessage("Choose a JPEG, PNG or WebP image up to 5 MiB.");return;
            }
            const form=new FormData();form.append("file",file);
            uploadKey.current ??= await evidenceOperation(report.owner!,report.id,file);
            await api(path+"/evidence",{method:"POST",key:uploadKey.current,body:form});
            setFile(undefined);setRetry(n=>n+1);setMessage("Evidence uploaded.");
          })}>Upload Evidence</button>
        </>}
        {message&&<p role="status" className="cp-note">{message}</p>}
      </section>
      <div className="cp-stack">
        <section className="cp-card cp-stack"><h2>Status timeline</h2>{report.history.length?
          <ol className="cp-timeline">{report.history.map((update,index)=><li key={index}><strong>{update.status}</strong><p>{update.description}</p><small>{formatDate(update.at)}</small></li>)}</ol>:
          <p>Status history is unavailable.</p>}</section>
        {report.status==="Resolved"&&<section className="cp-card cp-stack"><h2>Citizen feedback</h2>
          <form className="cp-stack" onSubmit={event=>{
            event.preventDefault();const rating=Number(new FormData(event.currentTarget).get("rating"));
            void action(async()=>{await api(path+"/feedback",{method:"POST",body:{rating,comments:feedback.trim()}});setMessage("Feedback saved.");});
          }}>
            <label>Rating<select name="rating" defaultValue="5">{[1,2,3,4,5].map(n=><option key={n}>{n}</option>)}</select></label>
            <label>Your feedback<textarea value={feedback} onChange={e=>setFeedback(e.target.value)} maxLength={500} rows={3}/></label>
            <button className="cp-button" disabled={busy}>Save Feedback</button>
          </form>
          <label>Why should this complaint reopen?<textarea value={reason} onChange={e=>setReason(e.target.value)} maxLength={1000}/></label>
          <button className="cp-secondary" disabled={busy||reason.trim().length<5} onClick={()=>void action(async()=>{
            if(operation.current?.reason!==reason.trim())operation.current={reason:reason.trim(),key:crypto.randomUUID()};
            await api(path+"/reopen",{method:"POST",body:{reason:operation.current.reason},key:operation.current.key});onChange();
          })}>Reopen Complaint</button>
        </section>}
      </div>
    </div>
  </>;
}

export function Notifications({ notices,markRead }: {notices:Notice[];markRead:(id?:string)=>Promise<void>}) {
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  async function read(id?:string){
    if(lock.current)return;
    lock.current=true;setBusy(true);setError("");
    try{await markRead(id);}catch(error){setError(errorMessage(error));}finally{lock.current=false;setBusy(false);}
  }
  return <>
    <PageHeading title="Notifications" description="Follow submissions and changes to your complaints." action={<button className="cp-secondary" disabled={busy||!notices.some(n=>!n.read)} onClick={()=>void read()}>Mark All as Read</button>}/>
    {error&&<p className="cp-error" role="alert">{error}</p>}
    {notices.length?<div className="cp-stack">{notices.map(item=><article key={item.id} className="cp-card cp-row cp-between" data-unread={!item.read}>
      <div>{item.complaintId?<a className="cp-text-link" href={complaintUrl(item.complaintId)}>{item.detail}</a>:<p>{item.detail}</p>}<p className="cp-meta">{formatDate(item.created)} · {item.read?"Read":"Unread"}</p></div>
      {!item.read&&<button className="cp-secondary" disabled={busy} onClick={()=>void read(item.id)}>Mark as Read</button>}
    </article>)}</div>:<div className="cp-card cp-empty">You have no notifications yet.</div>}
  </>;
}

export function CitizenProfile({ profile,avatar,logout }: {profile:Profile;avatar?:string;logout:()=>void}) {
  const auth=useAuth();
  const account=auth.profile!;
  const [editing,setEditing]=useState(false);
  const [message,setMessage]=useState("");
  const [passwordMessage,setPasswordMessage]=useState("");
  const [saving,setSaving]=useState(false);
  const [passwordBusy,setPasswordBusy]=useState(false);
  const fields=[
    {key:"name",label:"Full name",value:profile.name,required:true},
    {key:"mobile",label:"Mobile number",value:profile.mobile,type:"tel"},
    {key:"address",label:"Address",value:profile.address},
    {key:"city",label:"City",value:account.city??""},
    {key:"state",label:"State",value:account.state??""},
    {key:"postal",label:"Postal code",value:account.postal_code??""},
    {key:"latitude",label:"Preferred latitude",value:account.preferred_latitude??"",type:"number",min:-90,max:90},
    {key:"longitude",label:"Preferred longitude",value:account.preferred_longitude??"",type:"number",min:-180,max:180},
  ];

  async function update(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(saving)return;
    const form=new FormData(event.currentTarget);
    const value=(key:string)=>String(form.get(key)??"").trim()||null;
    const name=value("name"), lat=value("latitude"), lng=value("longitude");
    if(!name || Boolean(lat)!==Boolean(lng)){setMessage("Enter your name and both coordinates, or leave both coordinates blank.");return;}
    const old=account.notification_preferences;
    const preferences=old&&typeof old==="object"&&!Array.isArray(old)?old:{};
    setSaving(true);setMessage("");
    try {
      await auth.saveProfile({full_name:name,phone:value("mobile"),address:value("address"),city:value("city"),state:value("state"),postal_code:value("postal"),
        preferred_latitude:lat===null?null:Number(lat),preferred_longitude:lng===null?null:Number(lng),
        notification_preferences:{...preferences,complaint_updates:form.has("notifications")}});
      setEditing(false);setMessage("Profile saved.");
    } catch {setMessage("Your profile couldn’t be saved. Try again.");}
    finally {setSaving(false);}
  }
  async function changePassword(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(passwordBusy)return;
    const element=event.currentTarget;
    const form=new FormData(element);
    const password=String(form.get("password"));
    if(!passwordIsStrong(password)){setPasswordMessage(passwordHint);return;}
    if(password!==form.get("confirm")){setPasswordMessage("Passwords must match.");return;}
    setPasswordBusy(true);setPasswordMessage("");
    try { await auth.updatePassword(password);element.reset();setPasswordMessage("Password updated."); }
    catch(error){setPasswordMessage(safeAuthError(error));}
    finally{setPasswordBusy(false);}
  }
  return <>
    <PageHeading title="Profile" description="Manage your contact information and notification preferences." action={<button className="cp-secondary" onClick={logout}>Log Out</button>}/>
    <div className="cp-dashboard-grid">
      <section className="cp-card cp-stack">
        <div className="cp-row"><Avatar name={profile.name} source={avatar}/><h2>{profile.name}</h2></div>
        <AvatarControls/>
        <form className="cp-stack" key={String(editing)} onSubmit={update}>
          <label>Email address<input value={profile.email} type="email" readOnly/></label>
          {fields.map(field=><label key={field.key}>{field.label}<input name={field.key} defaultValue={field.value} readOnly={!editing} required={field.required} type={field.type??"text"} maxLength={160} min={field.min} max={field.max} step={field.type==="number"?"any":undefined}/></label>)}
          <label className="cp-check"><input name="notifications" type="checkbox" defaultChecked={profile.notifications} disabled={!editing}/> Show complaint notification indicator</label>
          {editing?<div className="cp-row"><button className="cp-button" disabled={saving}>{saving?"Saving…":"Save Profile"}</button><button type="button" className="cp-secondary" disabled={saving} onClick={()=>setEditing(false)}>Cancel</button></div>:<button type="button" className="cp-secondary" onClick={()=>{setEditing(true);setMessage("");}}>Edit Profile</button>}
        </form>
        {message&&<p role="status" className="cp-note">{message}</p>}
      </section>
      <section className="cp-card cp-stack cp-align-start"><h2>Change password</h2>
        <form className="cp-stack" onSubmit={changePassword}>
          <label>New password<input name="password" type="password" autoComplete="new-password" minLength={10} required/></label>
          <label>Confirm password<input name="confirm" type="password" autoComplete="new-password" minLength={10} required/></label>
          <p className="cp-meta">{passwordHint}</p>
          <button className="cp-button" disabled={passwordBusy}>{passwordBusy?"Updating…":"Change Password"}</button>
          {passwordMessage&&<p role="status" className="cp-note">{passwordMessage}</p>}
        </form>
      </section>
    </div>
  </>;
}
