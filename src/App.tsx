import { useEffect, useRef, useState } from "react";
import Header from "./components/Header";
import { lazy, Suspense } from "react";
import Hero from "./components/Hero";
import LoginDialog from "./components/LoginDialog";
import type { AuthMode } from "./components/LoginDialog";
import Statistics from "./components/Statistics";
import About from "./components/About";
import HowItWorks from "./components/HowItWorks";
import RecentReports from "./components/RecentReports";
import Footer from "./components/Footer";
import CitizenPanel from "./citizen/CitizenPanel";
import IssueMap from "./citizen/IssueMap";
import { useAvatar } from "./citizen/Avatar";
import { api, ClientApiError, errorMessage } from "./citizen/api";
import { AuthProvider, useAuth, safeAuthError } from "./auth/AuthProvider";
import reportIssuesIntro from "./assets/report-issues-intro.png";

const AdminPreview = import.meta.env.DEV ? lazy(() => import("./admin/AdminPreview")) : null;
const LiveAdminPreview = lazy(() => import("./admin/LiveAdminPreview"));
const protectedDestination=/^\/citizen\/(?:report|complaints(?:\/[A-Za-z0-9-]+)?|explore(?:\/mine)?|notifications|profile)$/;
const loginDestinationKey="civic-connect.login-destination";

export default function App() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const sync = () => setHash(location.hash);
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  if (/^#\/admin(?:\/(?:complaints|verification|map))?\/?$/.test(hash) ||
      /^#\/admin-preview(?:\/complaints)?\/?$/.test(hash)) {
    return <AuthProvider><Suspense fallback={<main role="status">Loading admin workspace…</main>}>
      <LiveAdminPreview path={hash.replace(/^#\/admin(?:-preview)?/, "").replace(/\/$/, "") || "/"} />
    </Suspense></AuthProvider>;
  }
  if (AdminPreview && /^#\/admin-preview(?:\/|$)/.test(hash)) {
    return <Suspense fallback={<main role="status">Loading design preview…</main>}>
      <AdminPreview path={hash.slice(15) || "/"} />
    </Suspense>;
  }
  return <AuthProvider><AppRoutes /></AuthProvider>;
}

function AppRoutes() {
  const login = useRef<HTMLDialogElement>(null);
  const destination = useRef("/home");
  const [route,setRoute]=useState(location.hash.slice(1));
  const {session,profile,loading,profileLoading,recovery,refreshProfile,logout}=useAuth();
  const owner=session?.user.email_confirmed_at ? session.user.id : null;
  const [status,setStatus]=useState("");
  const [verified,setVerified]=useState<string>();
  const [identityError,setIdentityError]=useState("");
  const [identityRetry,setIdentityRetry]=useState(0);
  const [identityStatus,setIdentityStatus]=useState("Checking your Citizen account…");
  const [unread,setUnread]=useState(0);
  const citizen=route.startsWith("/citizen/");
  const guestMap=route==="/citizen/map"&&!owner;
  const protectedPage=citizen&&route!=="/citizen/map";
  const admin=profile?.role==="admin" && profile.account_status==="active";
  const citizenEligible=profile?.role==="citizen" && profile.account_status==="active";
  const auth=["/sign-in","/sign-up","/forgot-password","/reset-password"].includes(route);
  const mode=(auth ? route.slice(1) : "sign-in") as AuthMode;
  const avatar=useAvatar(owner??"",profile?.avatar_path??null);
  const allowBadge=typeof profile?.notification_preferences==="object" && profile.notification_preferences!==null &&
    !Array.isArray(profile.notification_preferences) ? profile.notification_preferences.complaint_updates!==false : true;

  useEffect(()=>{
    if(!owner||!citizenEligible||auth)return;
    const request=new AbortController();
    const refresh=()=>void api<{unreadCount:number}>("/notifications/unread-count",{signal:request.signal})
      .then(data=>{if(!request.signal.aborted)setUnread(data.unreadCount);},()=>{});
    if(!citizen) refresh();
    const timer=window.setInterval(refresh,30000);
    return ()=>{clearInterval(timer);request.abort();};
  },[owner,citizenEligible,citizen,auth]);

  useEffect(()=>{
    if(!citizen||!owner||recovery||!citizenEligible)return;
    const controller=new AbortController();
    setVerified(undefined);setIdentityError("");
    const {signal}=controller;
    let retryTimer:number|undefined;
    let slowTimer:number|undefined;
    async function verify(attempt:number) {
      setIdentityStatus(attempt ? "Reconnecting to the server…" : "Checking your Citizen account…");
      slowTimer=window.setTimeout(()=>setIdentityStatus("Still connecting. The server may take a minute to wake up…"),5000);
      try {
        const {user}=await api<{user:{id:string;role:string;accountStatus:string}}>("/auth/me",{signal});
        if(signal.aborted)return;
        if(user.id===owner&&user.role==="citizen"&&user.accountStatus==="active")setVerified(owner);
        else setIdentityError("This account is ineligible for Citizen services.");
      } catch(error) {
        if(signal.aborted)return;
        const transient=error instanceof ClientApiError ? [408,502,503,504].includes(error.status) && error.code!=="API_CONFIG"
          : error instanceof TypeError || (error instanceof DOMException && error.name==="TimeoutError");
        if(transient && attempt===0) {
          setIdentityStatus("Connection interrupted. Retrying automatically…");
          retryTimer=window.setTimeout(()=>void verify(1),2000);
        } else {
          setIdentityError(transient ? "Could not verify your account after two attempts. Check your connection and retry." : errorMessage(error));
        }
      } finally {
        window.clearTimeout(slowTimer);
      }
    }
    void verify(0);
    return ()=>{
      controller.abort();
      window.clearTimeout(slowTimer);
      window.clearTimeout(retryTimer);
    };
  },[citizen,owner,recovery,citizenEligible,identityRetry]);

  useEffect(()=>{
    const sync=()=>setRoute(location.hash.slice(1));
    window.addEventListener("hashchange",sync);
    return ()=>window.removeEventListener("hashchange",sync);
  },[]);

  useEffect(()=>{
    if(loading)return;
    if(recovery && route!=="/reset-password"){location.replace("#/reset-password");return;}
    if(owner && admin && !recovery && (citizen || (auth && route!=="/reset-password"))){
      location.replace("#/admin");
      return;
    }
    if(!owner && protectedPage){
      destination.current=protectedDestination.test(route)?route:"/home";
      try{sessionStorage.setItem(loginDestinationKey,destination.current);}catch{/* Retain the current-tab destination. */}
      location.replace("#/sign-in");
      return;
    }
    if(auth && owner && !recovery && route!=="/reset-password"){
      if(profileLoading)return;
      let target=destination.current;
      try {
        const saved=sessionStorage.getItem(loginDestinationKey);
        if(saved&&protectedDestination.test(saved))target=saved;
        sessionStorage.removeItem(loginDestinationKey);
      }catch{/* Use the current-tab destination. */}
      location.replace("#"+target);
      return;
    }
    if(route==="/citizen"){
      location.replace("#/home");
      return;
    }
    if(owner&&route==="/citizen/complaints"){location.replace("#/citizen/explore/mine");return;}
    if(auth && login.current && !login.current.open){
      login.current?.showModal();
      login.current?.querySelector<HTMLInputElement>("form input")?.focus();
    }
    if(!auth && login.current?.open)login.current.close();
    if(!auth){
      destination.current="/home";
      if(!protectedPage)try{sessionStorage.removeItem(loginDestinationKey);}catch{/* Storage is optional. */}
      const section=["top","about","how-it-works","recent-reports","site-footer"].includes(route) ? document.getElementById(route) : undefined;
      if(section){section.scrollIntoView({behavior:"instant"});return;}
      window.scrollTo({top:0,behavior:"instant"});
    }
  },[admin,auth,citizen,protectedPage,route,owner,recovery,loading,profileLoading]);

  async function leave(){
    try{await logout();location.replace("#/home");}
    catch(error){setStatus(safeAuthError(error));}
  }

  if(loading || (owner&&auth&&!recovery&&route!=="/reset-password")){
    return <main className="cp-main" role="status">Checking your session…</main>;
  }
  if(auth || (!owner&&protectedPage) || recovery){
    return <div className="min-h-screen bg-[#f5f3ef]">
      <LoginDialog key={mode} dialogRef={login} mode={mode} required={recovery} onDismiss={()=>{
        if(!recovery&&location.hash==="#"+route){
          destination.current="/home";
          try{sessionStorage.removeItem(loginDestinationKey);}catch{/* Storage may be unavailable. */}
          location.replace("#/home");
        }
      }}/>
    </div>;
  }
  const header=<Header route={route} name={owner?(profile?.full_name??session?.user.email?.split("@")[0]??"Citizen"):undefined}
    avatar={avatar} unread={owner&&allowBadge?unread:0}/>;
  if(guestMap) return <>{header}<div className="cp-shell"><main className="cp-main cp-stack">
    <IssueMap reports={[]} guest/>
  </main></div></>;
  if(citizen){
    if(loading||!owner||(profileLoading&&!profile)||recovery) return <main className="cp-main" role="status">Checking your session…</main>;
    if(admin) return <main className="cp-main cp-stack">
      <h1>Administrator account</h1>
      <a className="cp-button" href="#/admin">Open Admin Panel</a>
      <button className="cp-secondary" onClick={()=>void leave()}>Log Out</button>
    </main>;
    if(!profile||profile.account_status!=="active") return <main className="cp-main cp-stack">
      <h1>{profile?"Account unavailable":"Profile unavailable"}</h1>
      <p role="status">{status || (profile?"This account is currently inactive.":"Your profile could not be loaded.")}</p>
      {!profile&&<button className="cp-secondary" onClick={()=>void refreshProfile().catch(error=>setStatus(safeAuthError(error)))}>Retry</button>}
      <button className="cp-button" onClick={()=>void leave()}>Log Out</button>
    </main>;
    if(verified!==owner) return <main className="cp-main cp-stack" role="status">
      <p>{identityError||identityStatus}</p>
      {!identityError&&<progress aria-label="Verifying Citizen account" />}
      {identityError&&<><button className="cp-secondary" onClick={()=>setIdentityRetry(n=>n+1)}>Retry</button>
        <button className="cp-button" onClick={()=>void leave()}>Log Out</button></>}
    </main>;
    return <>{header}<CitizenPanel key={owner} route={route} owner={owner} avatar={avatar} onUnread={setUnread}/></>;
  }

  return (
    <div className="min-h-screen bg-white">
      {header}
      <main>
        <Hero onReport={()=>{location.hash="/citizen/report";}} />
        <Statistics />
        <About />
        <img
          id="report-issues-intro"
          className="block h-auto w-full scroll-mt-[83px]"
          src={reportIssuesIntro}
          alt="Report Issues in Seconds. Watch Your City Respond. An AI-powered journey from citizen reporting to verified resolution in five simple steps."
          width={1344}
          height={756}
        />
        <HowItWorks />
        <RecentReports onViewReports={()=>{location.hash="/citizen/explore/mine";}} />
      </main>
      <Footer />
    </div>
  );
}

