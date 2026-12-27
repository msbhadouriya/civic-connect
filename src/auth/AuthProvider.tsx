import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import type { Database } from "../lib/database.types";
import { getSupabaseClient } from "../lib/supabase";

type Profile = Database["public"]["Tables"]["profiles"]["Row"];
export type ProfileChanges = Pick<Profile, "full_name" | "phone" | "address" | "city" | "state" | "postal_code" | "preferred_latitude" | "preferred_longitude" | "notification_preferences">;
const recoveryKey = "civic-connect.auth.recovery";

export function callbackUrl(mode: "email" | "google" | "recovery") {
  return new URL("?auth_callback=" + mode, location.origin + location.pathname).href;
}

export function passwordIsStrong(value: string) {
  return value.length >= 10 && value.length <= 72 && /[a-z]/.test(value) && /[A-Z]/.test(value) && /[0-9]/.test(value);
}
export const passwordHint = "Use 10–72 characters, including uppercase, lowercase and a number.";

export function safeAuthError(error: unknown) {
  const code = typeof error === "object" && error && "code" in error ? error.code : "";
  const status = typeof error === "object" && error && "status" in error ? error.status : 0;
  if (code === "email_not_confirmed") return "Please verify your email before signing in.";
  if (code === "invalid_credentials") return "Email or password is incorrect.";
  if (code === "weak_password") return "Choose a stronger password.";
  if (code === "user_already_exists" || code === "email_exists") return "Use Sign In or request a password reset if you already have an account.";
  if (status === 429 || code === "over_email_send_rate_limit") return "Too many requests. Wait before trying again.";
  if (code === "provider_disabled" || code === "validation_failed") return "This sign-in method is currently unavailable.";
  if (status === 0 || error instanceof TypeError) return "Couldn’t reach the sign-in service. Check your connection and try again.";
  return "The request couldn’t be completed. Please try again.";
}

function recoveryStored(): string | null {
  try { return sessionStorage.getItem(recoveryKey); } catch { return null; }
}
function rememberRecovery(id?: string) {
  try { if (id) sessionStorage.setItem(recoveryKey,id); else sessionStorage.removeItem(recoveryKey); } catch { /* Current tab still has React state. */ }
}

type Callback = { session: Session | null; error: string; recovery: boolean };
let callbackRequest: Promise<Callback> | undefined;
function completeCallback(): Promise<Callback> {
  if (callbackRequest) return callbackRequest;
  const url = new URL(location.href);
  const mode = url.searchParams.get("auth_callback");
  const code = url.searchParams.get("code");
  // Preserve the SDK's request identifier before scrubbing the callback URL.
  const flowId = url.searchParams.get("sb_flow_id");
  const tokenHash = url.searchParams.get("token_hash");
  const hashError = new URLSearchParams(url.hash.slice(1)).has("error");
  if (!mode && !code && !tokenHash && !url.searchParams.has("error") && !hashError) return Promise.resolve({session:null,error:"",recovery:false});
  for (const key of ["auth_callback","code","token_hash","error","error_code","error_description","sb_flow_id"]) url.searchParams.delete(key);
  url.hash = mode === "recovery" ? "/reset-password" : "/sign-in";
  history.replaceState(null,"",url);
  window.dispatchEvent(new Event("hashchange"));
  return callbackRequest = (async () => {
    try {
      const {auth} = getSupabaseClient();
      if (mode !== "email" && mode !== "google" && mode !== "recovery") throw new Error("Invalid callback");
      if (!code && (!tokenHash || mode === "google")) throw new Error("Missing callback credential");
      const {data,error} = tokenHash && mode !== "google"
        ? await auth.verifyOtp({token_hash:tokenHash,type:mode==="recovery"?"recovery":"email"})
        : await auth.exchangeCodeForSession(code!, flowId === null ? undefined : { flowId });
      if (error && mode === "recovery") {
        const message = error.name === "AuthPKCECodeVerifierMissingError"
          ? "Open the reset email in the same browser profile where you requested it. If you cleared browser data, request a new link."
          : "The reset link could not be verified. Request a new link and open the latest email in this browser.";
        return {session:null,error:message,recovery:false};
      }
      if(error || !data.session?.user.email_confirmed_at) throw new Error("Invalid session");
      const recovery = tokenHash ? mode === "recovery" : "redirectType" in data && data.redirectType === "recovery";
      if(recovery !== (mode==="recovery")) throw new Error("Unexpected callback type");
      if(recovery) rememberRecovery(data.session.user.id);
      return {session:data.session,error:"",recovery};
    } catch {
      return {session:null,error:"This sign-in or email link could not be completed. Sign in again or request a fresh link.",recovery:false};
    }
  })();
}

type AuthState = {
  setupRequired: boolean;
  session: Session | null; profile: Profile | null; loading: boolean; profileLoading: boolean; recovery: boolean; callbackError: string;
  refreshProfile: () => Promise<void>; saveProfile: (changes: ProfileChanges)=>Promise<void>;
  logout: () => Promise<void>; updatePassword: (password: string) => Promise<void>;
};
const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session,setSession]=useState<Session|null>(null);
  const [profile,setProfile]=useState<Profile|null>(null);
  const [loading,setLoading]=useState(true);
  const [profileLoading,setProfileLoading]=useState(false);
  const [profileFor,setProfileFor]=useState<string>();
  const [recoveryId,setRecoveryId]=useState<string|null>(recoveryStored);
  const [callbackError,setCallbackError]=useState("");
  const [setupRequired,setSetupRequired]=useState(false);

  useEffect(()=>{
    let auth: ReturnType<typeof getSupabaseClient>["auth"];
    try {
      auth=getSupabaseClient().auth;
    } catch {
      // A fresh checkout can still serve public pages without an auth client.
      setSetupRequired(true);
      setLoading(false);
      return;
    }
    let active=true;
    const {data:{subscription}}=auth.onAuthStateChange((event,next)=>{
      if (!active || event==="INITIAL_SESSION") return;
      setSession(next);
      if(event==="PASSWORD_RECOVERY" && next){rememberRecovery(next.user.id);setRecoveryId(next.user.id);}
      if(event==="SIGNED_OUT") { rememberRecovery();setRecoveryId(null); }
    });
    void (async()=>{
      const callback=await completeCallback();
      const {data}=await auth.getSession();
      if(!active) return;
      setSession(data.session);
      setCallbackError(callback.error);
      if(callback.recovery && callback.session) setRecoveryId(callback.session.user.id);
      setLoading(false);
    })().catch(()=>{
      if(active){setCallbackError("Sign-in is currently unavailable.");setLoading(false);}
    });
    return ()=>{active=false;subscription.unsubscribe();};
  },[]);

  const userId=session?.user.email_confirmed_at ? session.user.id : undefined;
  async function fetchProfile(id:string) {
    const {data,error}=await getSupabaseClient().from("profiles").select("*").eq("id",id).single();
    if(error) throw error;
    return data;
  }
  useEffect(()=>{
    let current=true;
    setProfile(null);
    setProfileLoading(Boolean(userId));
    if(userId) void fetchProfile(userId).then(data=>{if(current)setProfile(data);}).catch(()=>{}).finally(()=>{
      if(current){setProfileFor(userId);setProfileLoading(false);}
    });
    return ()=>{current=false;};
  },[userId]);

  async function refreshProfile(){
    if(!userId)return;
    setProfileLoading(true);
    try{setProfile(await fetchProfile(userId));}
    finally{setProfileLoading(false);}
  }
  async function saveProfile(changes:ProfileChanges){
    if(!userId || recoveryId===userId) throw new Error("Session unavailable");
    const {data,error}=await getSupabaseClient().from("profiles").update(changes).eq("id",userId).select("*").single();
    if(error) throw error;
    setProfile(data);
  }
  async function logout(){
    const {error}=await getSupabaseClient().auth.signOut({scope:"local"});
    if(error) throw error;
    rememberRecovery();setRecoveryId(null);setSession(null);setProfile(null);setCallbackError("");
  }
  async function updatePassword(password:string){
    if(!passwordIsStrong(password)) throw new Error("Weak password");
    const {error}=await getSupabaseClient().auth.updateUser({password});
    if(error) throw error;
  }

  return <AuthContext.Provider value={{setupRequired,session,profile:profile?.id===userId?profile:null,loading,profileLoading:profileLoading||Boolean(userId&&profileFor!==userId),recovery:Boolean(userId&&recoveryId===userId),callbackError,refreshProfile,saveProfile,logout,updatePassword}}>{children}</AuthContext.Provider>;
}

export function useAuth(){
  const value=useContext(AuthContext);
  if(!value) throw new Error("AuthProvider is missing");
  return value;
}
