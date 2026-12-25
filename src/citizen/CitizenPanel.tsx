import { useEffect, useRef, useState } from "react";
import { bhopal } from "./mock";
import type { Complaint, Coordinates, Notice } from "./mock";
import { api, errorMessage } from "./api";
import { notifications, ownedReports, publicReports, readReport } from "./live";
import { clearPendingOperations } from "./submission";
import { safeAuthError, useAuth } from "../auth/AuthProvider";
import ReportWizard from "./ReportWizard";
import IssueMap from "./IssueMap";
import ExploreIssues from "./ExploreIssues";
import { CitizenProfile, Details, Notifications, Overview } from "./Pages";
import { PageHeading } from "./ui";
import "./citizen.css";

export default function CitizenPanel({route,owner,avatar,onUnread}:{route:string;owner:string;avatar?:string;onUnread:(count:number)=>void}) {
  const [reports,setReports]=useState<Complaint[]>([]);
  const [visible,setVisible]=useState<Complaint[]>([]);
  const [notices,setNotices]=useState<Notice[]>([]);
  const [detail,setDetail]=useState<Complaint>();
  const [detailState,setDetailState]=useState("");
  const [errors,setErrors]=useState<string[]>([]);
  const [loading,setLoading]=useState(true);
  const [version,setVersion]=useState(0);
  const [center,setCenter]=useState<Coordinates>(bhopal);
  const auth=useAuth();
  const account=auth.profile!;
  const profile={
    name:account.full_name ?? auth.session?.user.email?.split("@")[0] ?? "Citizen",
    email:auth.session?.user.email ?? account.email ?? "",
    mobile:account.phone ?? "",
    address:account.address ?? "",
    location:account.city ?? "Location not set",
    notifications:typeof account.notification_preferences==="object" && account.notification_preferences!==null &&
      !Array.isArray(account.notification_preferences) ? account.notification_preferences.complaint_updates!==false : true,
  };
  const [authError,setAuthError]=useState("");
  const page=route.slice("/citizen".length);
  useEffect(()=>{
    if(page!=="/notifications") return;
    const request=new AbortController();
    const timer=window.setInterval(()=>{
      void notifications(owner,request.signal).then(items=>{
        if(!request.signal.aborted)setNotices(items);
      }).catch(()=>{ /* Keep the last list until the next refresh. */ });
    },30000);
    return ()=>{clearInterval(timer);request.abort();};
  },[page,owner,version]);
  const content=useRef<HTMLElement>(null);
  const previous=useRef("");
  useEffect(()=>{
    const controller=new AbortController();
    const {signal}=controller;
    setLoading(true);
    const jobs=[
      ownedReports(owner,signal).then(data=>{if(!signal.aborted)setReports(data);}),
      notifications(owner,signal).then(data=>{if(!signal.aborted)setNotices(data);}),
      api<{unreadCount:number}>("/notifications/unread-count",{signal}).then(data=>{if(!signal.aborted)onUnread(data.unreadCount);}),
      publicReports(center,signal).then(data=>{if(!signal.aborted)setVisible(data);}),
    ];
    void Promise.allSettled(jobs).then(results=>{
      if(signal.aborted)return;
      const labels=["Complaints","Notifications","Unread count","Nearby issues"];
      setErrors(results.flatMap((result,index)=>result.status==="rejected"?[labels[index]+" unavailable. "+errorMessage(result.reason)]:[]));
      setLoading(false);
    });
    return ()=>controller.abort();
  },[owner,center,version,onUnread]);
  const id=page.match(/^\/complaints\/([0-9a-f-]{36})$/i)?.[1];
  useEffect(()=>{
    if(!id)return;
    const controller=new AbortController();
    setDetail(undefined);setDetailState("Loading complaint…");
    void readReport(id,owner,controller.signal).then(result=>{
      if(!controller.signal.aborted){setDetail(result);setDetailState("");}
    },error=>{if(!controller.signal.aborted)setDetailState(errorMessage(error));});
    return ()=>controller.abort();
  },[id,owner,version]);
  useEffect(()=>{
    if(previous.current!==route){
      previous.current=route;
      content.current?.focus({preventScroll:true});
    }
  },[route]);
  async function logout(){
    try { await auth.logout(); clearPendingOperations(owner); location.replace("#/home"); }
    catch(error){setAuthError(safeAuthError(error));}
  }
  const reload=()=>setVersion(n=>n+1);
  async function markRead(id?:string){
    await api(id?"/notifications/"+encodeURIComponent(id)+"/read":"/notifications/read-all",{method:"PATCH"});
    reload();
  }
  let view;
  if(page==="") view=<Overview profile={profile} reports={reports} nearby={visible.find(item=>item.owner!==owner)} notices={notices}/>;
  else if(page==="/report") view=<ReportWizard owner={owner} onSaved={reload}/>;
  else if(page==="/explore"||page==="/explore/mine"||page==="/complaints")
    view=<ExploreIssues key={page} owner={owner} scope={page==="/explore"?"community":"mine"} owned={reports} ownedLoading={loading}/>;
  else if(page==="/map") {
    const own = reports.filter(item=>item.owner===owner && item.coordinates);
    const ids = new Set(own.map(item=>item.id));
    view=<IssueMap reports={[...own,...visible.filter(item=>!ids.has(item.id))]} onLocation={setCenter}/>;
  }
  else if(page==="/notifications") view=<Notifications notices={notices} markRead={markRead}/>;
  else if(page==="/profile") view=<CitizenProfile profile={profile} avatar={avatar} logout={logout}/>;
  else {
    view=detail&&detail.id===id?<Details key={detail.id} report={detail} onChange={reload}/>:<PageHeading title="Complaint" description={detailState||"This page or complaint is unavailable."} action={<a className="cp-button" href="#/citizen/explore/mine">Back to My Complaints</a>}/>;
  }
  return <div className="cp-shell">
    <a className="cp-skip" href="#citizen-content" onClick={event=>{event.preventDefault();content.current?.focus();}}>Skip to content</a>
    <div className="cp-layout cp-layout-unified">
      <main id="citizen-content" className="cp-main cp-stack" tabIndex={-1} ref={content}>
        {loading&&<p className="cp-note" role="status">Loading Citizen services…</p>}
        {errors.length>0&&<div className="cp-note" role="status">{errors.map(error=><p key={error}>{error}</p>)}<button className="cp-secondary" onClick={reload}>Retry</button></div>}
        {authError&&<p className="cp-error" role="alert">{authError}</p>}
        {view}
      </main>
    </div>
  </div>;
}

