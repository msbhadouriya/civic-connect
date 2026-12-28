import { useEffect, useRef, useState } from "react";
import type { FormEvent, RefObject } from "react";
import { ArrowRight, Eye, EyeOff, X } from "lucide-react";
import emblem from "../assets/civic-connect-emblem.png";
import { callbackUrl, passwordHint, passwordIsStrong, safeAuthError, useAuth } from "../auth/AuthProvider";
import { getSupabaseClient, googleSignInAvailable } from "../lib/supabase";
import "./LoginDialog.css";

export type AuthMode = "sign-in" | "sign-up" | "forgot-password" | "reset-password";
const otpEnabled = import.meta.env.VITE_PASSWORD_RESET_OTP === "true";

export default function LoginDialog({ dialogRef, mode, onDismiss, required = false }: {
  dialogRef: RefObject<HTMLDialogElement | null>; mode: AuthMode; onDismiss: () => void; required?: boolean;
}) {
  const { recovery, callbackError, updatePassword, logout, setupRequired }=useAuth();
  const [visible,setVisible]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [submitted,setSubmitted]=useState(false);
  const locked=useRef(false);
  const signup=mode==="sign-up";
  const reset=mode==="reset-password";
  const forgot=mode==="forgot-password";
  const [recoveryEmail,setRecoveryEmail]=useState("");
  const [cooldown,setCooldown]=useState(0);
  const verifying=forgot && Boolean(recoveryEmail);
  useEffect(()=>{
    if(!cooldown)return;
    const tick=window.setTimeout(()=>setCooldown(value=>value-1),1000);
    return ()=>window.clearTimeout(tick);
  },[cooldown]);

  async function sendCode(email:string){
    const {error}=await getSupabaseClient().auth.resetPasswordForEmail(email,{redirectTo:callbackUrl("recovery")});
    if((error?.status ?? 0) >= 500){
      setError("The email service couldn’t send your password reset. Please contact the site administrator or try again later.");
      return;
    }
    if(error)throw error;
    setRecoveryEmail(email);
    setCooldown(60);
    setMessage(otpEnabled
      ? "If this account exists, check your inbox for the latest reset code."
      : "If this account exists, check your inbox for the reset link. Open it in this browser.");
  }

  useEffect(()=>{dialogRef.current?.querySelector<HTMLInputElement>("form input")?.focus();},[mode,dialogRef]);

  async function run(action:()=>Promise<void>){
    if(locked.current)return;
    locked.current=true;setBusy(true);setError("");setSubmitted(true);
    try{await action();}
    catch(err){setError(safeAuthError(err));}
    finally{locked.current=false;setBusy(false);}
  }


  function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const element=event.currentTarget;
    const form=new FormData(element);
    const email=String(form.get("email")??"").trim();
    const password=String(form.get("password")??"");
    setMessage("");
    void run(async()=>{
      const {auth}=getSupabaseClient();
      if(forgot){
        if(!verifying)return sendCode(email);
        const token=String(form.get("otp")??"").trim();
        if(!/^\d{8}$/.test(token)){setError("Enter all 8 digits.");return;}
        const {data,error}=await auth.verifyOtp({email:recoveryEmail,token,type:"recovery"});
        if(error?.code==="otp_expired" || error?.status===403){
          setError("This code is invalid or expired. Check the latest email or request another code.");
          return;
        }
        if(error)throw error;
        if(!data.session)setError("Verification failed. Request another code.");
        return;
      }
      if(signup || reset){
        if(!passwordIsStrong(password)){setError(passwordHint);return;}
        if(password!==form.get("confirm")){setError("Passwords must match.");return;}
      }
      if(reset){
        if(!recovery)return;
        await updatePassword(password);
        element.reset();
        await logout();
        setMessage("Password updated. Sign in again with your new password.");
        return;
      }
      if(signup){
        const name=String(form.get("name")??"").trim();
        const phone=String(form.get("mobile")??"").trim();
        if(!name || !/^[+0-9(). -]{7,20}$/.test(phone) || phone.replace(/\D/g,"").length<7){setError("Enter your full name and a valid mobile number.");return;}
        const {data,error}=await auth.signUp({email,password,options:{data:{full_name:name,phone}}});
        if(error)throw error;
        if(!data.session){
          setError("The sign-in service did not start a session. Contact support if this continues.");
        }
        return;
      }
      const {error}=await auth.signInWithPassword({email,password});
      if(error)throw error;
    });
  }

  const title=signup?"Create Account":reset?"Set New Password":verifying&&otpEnabled?"Verify Reset Code":forgot?"Reset Password":"Sign In";
  const linkError=!submitted?callbackError:"";
  return <dialog ref={dialogRef} className="citizen-login" aria-labelledby="login-title" onClose={onDismiss}
    onCancel={event=>{if(required)event.preventDefault();}}>
    <div className="citizen-login-layout">
      {!required&&<button type="button" className="citizen-login-close" aria-label="Close sign-in" onClick={()=>dialogRef.current?.close()}><X size={20}/></button>}
      <div className="citizen-login-intro">
        <div className="citizen-login-brand"><img src={emblem} alt=""/>Civic Connect</div>
        <p>Report Issues in <em>Seconds.</em><br/>Watch Your City <em>Respond.</em></p>
        <span>Report a local issue, track its progress and review updates from your dashboard.</span>
      </div>
      <div className="citizen-login-card">
        <h2 id="login-title">{title}</h2>
        {setupRequired?<div className="citizen-login-actions">
          <p role="alert" className="break-words">Sign-in needs Supabase setup. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local, then restart Vite.</p>
          <a href="#/home">Return home</a>
        </div>:verifying&&!otpEnabled?<div className="citizen-login-actions"><a href="#/sign-in">Return to Sign In</a></div>
        :verifying?<form onSubmit={submit}>
          <label className="break-all" htmlFor="reset-code">8-digit code for {recoveryEmail}</label>
          <input id="reset-code" name="otp" type="text" inputMode="numeric" autoComplete="one-time-code"
            pattern="[0-9]{8}" maxLength={8} required autoFocus />
          <button className="citizen-login-submit" disabled={busy} type="submit">{busy?"Please wait…":"Verify Code"}</button>
          <button className="citizen-login-google" type="button" disabled={busy||cooldown>0}
            onClick={()=>{setMessage("");void run(()=>sendCode(recoveryEmail));}}>
            {cooldown ? "Resend code in "+cooldown+"s" : "Resend Code"}
          </button>
          <button type="button" disabled={busy} onClick={()=>{setRecoveryEmail("");setMessage("");setError("");}}>Change email</button>
        </form>:reset&&(!recovery||message)?<div className="citizen-login-actions">
          {!message&&!linkError&&<p role="alert">Request a new password reset to continue.</p>}
          <a href={message?"#/sign-in":"#/forgot-password"}>{message?"Return to Sign In":otpEnabled?"Request a New Code":"Request a New Link"}</a>
        </div>:<form onSubmit={submit}>
          {signup&&<><label htmlFor="login-name">Full name</label><input id="login-name" name="name" autoComplete="name" maxLength={120} required/></>}
          {!reset&&<><label htmlFor="login-email">Email</label><input id="login-email" name="email" type="email" autoComplete="email" placeholder="you@example.com" required/></>}
          {signup&&<><label htmlFor="login-mobile">Mobile number</label><input id="login-mobile" name="mobile" type="tel" autoComplete="tel" required/></>}
          {!forgot&&<>
            <label htmlFor="login-password">{reset?"New password":"Password"}</label>
            <div className="citizen-login-password">
              <input id="login-password" name="password" type={visible?"text":"password"} autoComplete={signup||reset?"new-password":"current-password"} placeholder="••••••••" required minLength={signup||reset?10:undefined}/>
              <button type="button" aria-label={visible?"Hide password":"Show password"} onClick={()=>setVisible(!visible)}>{visible?<EyeOff size={18}/>:<Eye size={18}/>}</button>
            </div>
          </>}
          {(signup||reset)&&<><p className="citizen-login-demo">{passwordHint}</p><label htmlFor="login-confirm">Confirm password</label><input id="login-confirm" name="confirm" type={visible?"text":"password"} autoComplete="new-password" required/></>}
          {signup&&<label className="citizen-login-agreement"><input type="checkbox" required/> I agree to the terms and privacy notice.</label>}
          {!signup&&!forgot&&!reset&&<p className="citizen-login-options"><a href="#/forgot-password">Forgot password?</a></p>}
          <button className="citizen-login-submit" type="submit" disabled={busy}>{busy?"Please wait…":signup?"Create Account":reset?"Update Password":forgot?(otpEnabled?"Send Reset Code":"Send Reset Link"):"Continue"} <ArrowRight size={18} aria-hidden="true"/></button>
          {!signup&&!forgot&&!reset&&<button className="citizen-login-google" type="button" disabled={busy} onClick={()=>void run(async()=>{
            if(!await googleSignInAvailable()){
              setError("Google sign-in is currently unavailable. Use email and password.");
              return;
            }
            const {data,error}=await getSupabaseClient().auth.signInWithOAuth({provider:"google",options:{redirectTo:callbackUrl("google"),skipBrowserRedirect:true}});
            if(error)throw error;
            if(data.url)location.assign(data.url);
          })}>Continue with Google</button>}
          <p className="citizen-login-register">{!signup&&!forgot&&!reset?<>New to Civic Connect? <a href="#/sign-up">Create account</a></>:<a href="#/sign-in">Back to Sign In</a>}</p>
        </form>}
        {(error||linkError)&&<p className="citizen-login-message" role="alert">{error||linkError}</p>}
        {message&&<p className="citizen-login-message" role="status">{message}</p>}
      </div>
    </div>
  </dialog>;
}
