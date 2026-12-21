import { useEffect, useRef, useState } from "react";
import { Bell, ChevronDown, ClipboardList, Compass, House, MapPin, PlusCircle, UserRound } from "lucide-react";
import emblem from "../assets/civic-connect-emblem.png";
import { bhopal } from "./mock";
import type { Complaint, Coordinates, Notice } from "./mock";
import { api, errorMessage } from "./api";
import { notifications, ownedReports, publicReports, readReport } from "./live";
import { clearPendingOperations } from "./submission";
import { safeAuthError, useAuth } from "../auth/AuthProvider";
import ReportWizard from "./ReportWizard";
import IssueMap from "./IssueMap";
import { CitizenProfile, Complaints, Details, Notifications, Overview } from "./Pages";
import { PageHeading } from "./ui";
import { Avatar, useAvatar } from "./Avatar";
import "./citizen.css";

const destinations = [
  ["", "Overview", House, "Home"],
  ["/report", "Report Issue", PlusCircle, "Report"],
  ["/complaints", "My Complaints", ClipboardList, "My Complaints"],
  ["/explore", "Explore Issues", Compass, ""],
  ["/map", "Issue Map", MapPin, "Map"],
  ["/notifications", "Notifications", Bell, ""],
  ["/profile", "Profile", UserRound, "Profile"],
] as const;

export default function CitizenPanel({route,owner}:{route:string;owner:string}) {
  const [reports,setReports]=useState<Complaint[]>([]);
  const [visible,setVisible]=useState<Complaint[]>([]);
  const [notices,setNotices]=useState<Notice[]>([]);
  const [unreadCount,setUnreadCount]=useState(0);
  const [detail,setDetail]=useState<Complaint>();
  const [detailState,setDetailState]=useState("");
  const [errors,setErrors]=useState<string[]>([]);
  const [loading,setLoading]=useState(true);
  const [version,setVersion]=useState(0);
  const [center,setCenter]=useState<Coordinates>(bhopal);
  const auth=useAuth();
  const account=auth.profile!;
  const avatar=useAvatar(owner,account.avatar_path);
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
  const unread=profile.notifications?unreadCount:0;
  const page=route.slice("/citizen".length);
  const [profileMenu,setProfileMenu]=useState(false);
  const trigger=useRef<HTMLButtonElement>(null);
  const content=useRef<HTMLElement>(null);
  const previous=useRef("");
  useEffect(()=>{
    const controller=new AbortController();
    const {signal}=controller;
    setLoading(true);
    const jobs=[
      ownedReports(owner,signal).then(data=>{if(!signal.aborted)setReports(data);}),
      notifications(owner,signal).then(data=>{if(!signal.aborted)setNotices(data);}),
      api<{unreadCount:number}>("/notifications/unread-count",{signal}).then(data=>{if(!signal.aborted)setUnreadCount(data.unreadCount);}),
      publicReports(center,signal).then(data=>{if(!signal.aborted)setVisible(data);}),
    ];
    void Promise.allSettled(jobs).then(results=>{
      if(signal.aborted)return;
      const labels=["Complaints","Notifications","Unread count","Nearby issues"];
      setErrors(results.flatMap((result,index)=>result.status==="rejected"?[labels[index]+" unavailable. "+errorMessage(result.reason)]:[]));
      setLoading(false);
    });
    return ()=>controller.abort();
  },[owner,center,version]);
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
    try { await auth.logout(); clearPendingOperations(owner); location.replace("#/sign-in"); }
    catch(error){setAuthError(safeAuthError(error));}
  }
  const prefs=<div className="cp-profile-menu">
    <button ref={trigger} type="button" className="cp-profile-toggle" aria-expanded={profileMenu} aria-controls="cp-account-menu" onClick={()=>setProfileMenu(!profileMenu)} onKeyDown={event=>{if(event.key==="Escape")setProfileMenu(false);}}>
      <Avatar name={profile.name} source={avatar}/><span>{profile.name}</span><ChevronDown size={15} aria-hidden="true"/>
    </button>
    {profileMenu&&<div className="cp-account-menu" id="cp-account-menu" onKeyDown={event=>{if(event.key==="Escape"){setProfileMenu(false);trigger.current?.focus();}}}>
      <a href="#/citizen/profile" onClick={()=>setProfileMenu(false)}>Profile</a>
      <a href="#/citizen/explore" onClick={()=>setProfileMenu(false)}>Explore Issues</a>
      <button onClick={logout}>Log Out</button>
    </div>}
  </div>;
  const nav=(mobile:boolean)=>destinations.filter(([, , ,short])=>!mobile||short).map(([slug,label,Icon,short])=>
    <a key={slug} href={"#/citizen"+slug} aria-current={page===slug||(slug==="/complaints"&&page.startsWith("/complaints/"))?"page":undefined}>
      <Icon size={19} aria-hidden="true"/><span>{mobile?short:label}</span>
      {slug==="/notifications"&&unread>0&&<small className="cp-counter">{unread}</small>}
    </a>);
  const reload=()=>setVersion(n=>n+1);
  async function markRead(id?:string){
    await api(id?"/notifications/"+encodeURIComponent(id)+"/read":"/notifications/read-all",{method:"PATCH"});
    reload();
  }
  let view;
  if(page==="") view=<Overview profile={profile} reports={reports} nearby={visible.find(item=>item.owner!==owner)} notices={notices}/>;
  else if(page==="/report") view=<ReportWizard owner={owner} onSaved={reload}/>;
  else if(page==="/complaints") view=<Complaints key="mine" reports={reports}/>;
  else if(page==="/explore") view=<Complaints key="explore" reports={visible} explore/>;
  else if(page==="/map") view=<IssueMap reports={visible} onLocation={setCenter}/>;
  else if(page==="/notifications") view=<Notifications notices={notices} markRead={markRead}/>;
  else if(page==="/profile") view=<CitizenProfile profile={profile} avatar={avatar} logout={logout}/>;
  else {
    view=detail&&detail.id===id?<Details key={detail.id} report={detail} onChange={reload}/>:<PageHeading title="Complaint" description={detailState||"This page or complaint is unavailable."} action={<a className="cp-button" href="#/citizen/complaints">Back to My Complaints</a>}/>;
  }
  return <div className="cp-shell">
    <a className="cp-skip" href="#citizen-content" onClick={event=>{event.preventDefault();content.current?.focus();}}>Skip to content</a>
    <header className="cp-top">
      <a className="cp-brand" href="#/citizen"><img src={emblem} alt="" width={45} height={45}/><span>Civic Connect</span></a>
      <div className="cp-row"><a className="cp-bell" aria-label={unread?`Notifications, ${unread} unread`:"Notifications"} href="#/citizen/notifications"><Bell size={21}/>{unread>0&&<i/>}</a>{prefs}</div>
    </header>
    <div className="cp-layout">
      <nav className="cp-sidebar" aria-label="Citizen navigation">{nav(false)}</nav>
      <main id="citizen-content" className="cp-main cp-stack" tabIndex={-1} ref={content}>
        {loading&&<p className="cp-note" role="status">Loading Citizen services…</p>}
        {errors.length>0&&<div className="cp-note" role="status">{errors.map(error=><p key={error}>{error}</p>)}<button className="cp-secondary" onClick={reload}>Retry</button></div>}
        {authError&&<p className="cp-error" role="alert">{authError}</p>}
        {view}
      </main>
    </div>
    <nav className="cp-mobile" aria-label="Mobile citizen navigation">{nav(true)}</nav>
  </div>;
}

