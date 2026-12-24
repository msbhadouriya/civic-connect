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
import { api, errorMessage } from "./citizen/api";
import { AuthProvider, useAuth, safeAuthError } from "./auth/AuthProvider";
import reportIssuesIntro from "./assets/report-issues-intro.png";

const AdminPreview = import.meta.env.DEV ? lazy(() => import("./admin/AdminPreview")) : null;
const LiveAdminPreview = import.meta.env.DEV ? lazy(() => import("./admin/LiveAdminPreview")) : null;

export default function App() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const sync = () => setHash(location.hash);
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  if (LiveAdminPreview && /^#\/admin-preview(?:\/complaints)?\/?$/.test(hash)) {
    return <AuthProvider><Suspense fallback={<main role="status">Loading admin workspace…</main>}>
      <LiveAdminPreview register={hash.includes("/complaints")} />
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
  const returnHash = useRef("");
  const destination = useRef("/citizen");
  const [route,setRoute]=useState(location.hash.slice(1));
  const {session,profile,loading,profileLoading,recovery,refreshProfile,logout}=useAuth();
  const owner=session?.user.email_confirmed_at ? session.user.id : null;
  const [status,setStatus]=useState("");
  const [verified,setVerified]=useState<string>();
  const [identityError,setIdentityError]=useState("");
  const [identityRetry,setIdentityRetry]=useState(0);
  const citizen=route==="/citizen" || route.startsWith("/citizen/");
  const admin=profile?.role==="admin" && profile.account_status==="active";
  const citizenEligible=profile?.role==="citizen" && profile.account_status==="active";
  const auth=["/sign-in","/sign-up","/forgot-password","/reset-password"].includes(route);
  const mode=(auth ? route.slice(1) : "sign-in") as AuthMode;

  useEffect(()=>{
    if(!citizen||!owner||recovery||!citizenEligible)return;
    const controller=new AbortController();
    setVerified(undefined);setIdentityError("");
    void api<{user:{id:string;role:string;accountStatus:string}}>("/auth/me",{signal:controller.signal}).then(({user})=>{
      if(controller.signal.aborted)return;
      if(user.id===owner&&user.role==="citizen"&&user.accountStatus==="active")setVerified(owner);
      else setIdentityError("This account is ineligible for Citizen services.");
    },error=>{if(!controller.signal.aborted)setIdentityError(errorMessage(error));});
    return ()=>controller.abort();
  },[citizen,owner,recovery,citizenEligible,identityRetry]);

  useEffect(()=>{
    const sync=()=>setRoute(location.hash.slice(1));
    window.addEventListener("hashchange",sync);
    return ()=>window.removeEventListener("hashchange",sync);
  },[]);

  useEffect(()=>{
    if(loading)return;
    if(recovery && route!=="/reset-password"){location.replace("#/reset-password");return;}
    if(import.meta.env.DEV && owner && admin && !recovery && (citizen || (auth && route!=="/reset-password"))){
      location.replace("#/admin-preview");
      return;
    }
    if(citizen && !owner){
      destination.current=/^\/citizen(?:\/(?:report|complaints(?:\/[A-Za-z0-9-]+)?|explore|map|notifications|profile))?$/.test(route)?route:"/citizen";
      location.replace("#/sign-in");
      return;
    }
    if(auth && owner && !recovery && route!=="/reset-password"){
      if(profileLoading)return;
      location.replace("#"+destination.current);
      return;
    }
    if(auth && !login.current?.open){
      login.current?.showModal();
      login.current?.querySelector<HTMLInputElement>("form input")?.focus();
    }
    if(!auth && login.current?.open)login.current.close();
    if(citizen && owner){
      destination.current="/citizen";
      window.scrollTo({top:0,behavior:"instant"});
    }
  },[admin,auth,citizen,route,owner,recovery,loading,profileLoading]);

  function enter(target="/citizen", form:AuthMode="sign-in") {
    returnHash.current=location.hash;
    destination.current=target;
    location.hash=owner?target:"/"+form;
  }

  async function leave(){
    try{await logout();location.replace("#/sign-in");}
    catch(error){setStatus(safeAuthError(error));}
  }

  if(citizen){
    if(loading||!owner||(profileLoading&&!profile)||recovery) return <main className="cp-main" role="status">Checking your session…</main>;
    if(admin) return <main className="cp-main cp-stack">
      <h1>Administrator account</h1>
      {import.meta.env.DEV && <a className="cp-button" href="#/admin-preview">Open Admin Preview</a>}
      <button className="cp-secondary" onClick={()=>void leave()}>Log Out</button>
    </main>;
    if(!profile||profile.account_status!=="active") return <main className="cp-main cp-stack">
      <h1>{profile?"Account unavailable":"Profile unavailable"}</h1>
      <p role="status">{status || (profile?"This account is currently inactive.":"Your profile could not be loaded.")}</p>
      {!profile&&<button className="cp-secondary" onClick={()=>void refreshProfile().catch(error=>setStatus(safeAuthError(error)))}>Retry</button>}
      <button className="cp-button" onClick={()=>void leave()}>Log Out</button>
    </main>;
    if(verified!==owner) return <main className="cp-main cp-stack" role="status">
      <p>{identityError||"Checking your Citizen account…"}</p>
      {identityError&&<><button className="cp-secondary" onClick={()=>setIdentityRetry(n=>n+1)}>Retry</button>
        <button className="cp-button" onClick={()=>void leave()}>Log Out</button></>}
    </main>;
    return <CitizenPanel key={owner} route={route} owner={owner}/>;
  }

  return (
    <div className="min-h-screen bg-white">
      <Header onLogin={()=>enter()} onGetStarted={()=>enter("/citizen","sign-up")} />
      <main>
        <Hero onReport={()=>enter("/citizen/report")} />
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
        <RecentReports />
      </main>
      <Footer />
      <LoginDialog key={auth ? mode : "closed"} dialogRef={login} mode={mode} onDismiss={()=>{
        if (recovery) { void leave(); return; }
        if (["#/sign-in","#/sign-up","#/forgot-password","#/reset-password"].includes(location.hash)) location.hash=returnHash.current;
      }} />
    </div>
  );
}

