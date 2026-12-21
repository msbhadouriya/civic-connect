import { useEffect, useRef, useState } from "react";
import type { FormEvent, RefObject } from "react";
import { ArrowRight, Eye, EyeOff, X } from "lucide-react";
import emblem from "../assets/civic-connect-emblem.png";
import { callbackUrl, passwordHint, passwordIsStrong, safeAuthError, useAuth } from "../auth/AuthProvider";
import { getSupabaseClient, googleSignInAvailable } from "../lib/supabase";
import "./LoginDialog.css";

export type AuthMode = "sign-in" | "sign-up" | "forgot-password" | "reset-password";

export default function LoginDialog({ dialogRef, mode, onDismiss }: {
  dialogRef: RefObject<HTMLDialogElement | null>; mode: AuthMode; onDismiss: () => void;
}) {
  const { recovery, callbackError, updatePassword, logout }=useAuth();
  const [visible,setVisible]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [verification,setVerification]=useState("");
  const [submitted,setSubmitted]=useState(false);
  const [resendAt,setResendAt]=useState(0);
  const [clock,setClock]=useState(Date.now);
  const locked=useRef(false);
  const signup=mode==="sign-up";
  const reset=mode==="reset-password";
  const forgot=mode==="forgot-password";

  useEffect(()=>{
    if(!resendAt)return;
    const interval=window.setInterval(()=>setClock(Date.now()),1000);
    return ()=>window.clearInterval(interval);
  },[resendAt]);
  useEffect(()=>{dialogRef.current?.querySelector<HTMLInputElement>("form input")?.focus();},[mode,dialogRef]);

  async function run(action:()=>Promise<void>){
    if(locked.current)return;
    locked.current=true;setBusy(true);setError("");setSubmitted(true);
    try{await action();}
    catch(err){setError(safeAuthError(err));}
    finally{locked.current=false;setBusy(false);}
  }

  function startCooldown(){const now=Date.now();setClock(now);setResendAt(now+60000);}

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
        const {error}=await auth.resetPasswordForEmail(email,{redirectTo:callbackUrl("recovery")});
        if(error)throw error;
        setMessage("If an account exists, check your inbox for a reset link. Open it in this browser.");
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
        const {data,error}=await auth.signUp({email,password,options:{emailRedirectTo:callbackUrl("email"),data:{full_name:name,phone}}});
        if(error && !["email_exists","user_already_exists"].includes(error.code??"")) throw error;
        if(data.session){
          await logout();
          setError("Email verification is currently unavailable. Please try again later.");
          return;
        }
        setVerification(email);startCooldown();
        return;
      }
      const {data,error}=await auth.signInWithPassword({email,password});
      if(error){
        if(error.code==="email_not_confirmed"){setVerification(email);startCooldown();return;}
        throw error;
      }
      if(!data.user?.email_confirmed_at){await logout();setVerification(email);startCooldown();}
    });
  }

  const title=verification?"Verify your email":signup?"Create Account":reset?"Set New Password":forgot?"Reset Password":"Sign In";
  const seconds=Math.max(0,Math.ceil((resendAt-clock)/1000));
  const linkError=!submitted?callbackError:"";
  return <dialog ref={dialogRef} className="citizen-login" aria-labelledby="login-title" onClose={onDismiss}>
    <div className="citizen-login-layout">
      <button type="button" className="citizen-login-close" aria-label="Close sign-in" onClick={()=>dialogRef.current?.close()}><X size={20}/></button>
      <div className="citizen-login-intro">
        <div className="citizen-login-brand"><img src={emblem} alt=""/>Civic Connect</div>
        <p>Report Issues in <em>Seconds.</em><br/>Watch Your City <em>Respond.</em></p>
        <span>An AI-powered journey from citizen reporting to verified resolution in five simple steps.</span>
      </div>
      <div className="citizen-login-card">
        <h2 id="login-title">{title}</h2>
        {verification?<div className="citizen-login-actions">
          <p role="status">If this address needs confirmation, check your inbox and open the verification link in this browser.</p>
          <button type="button" className="citizen-login-submit" disabled={busy||seconds>0} onClick={()=>void run(async()=>{
            startCooldown();setMessage("");
            const {error}=await getSupabaseClient().auth.resend({type:"signup",email:verification,options:{emailRedirectTo:callbackUrl("email")}});
            if(error)throw error;
            setMessage("If a verification link is available, check your inbox.");
          })}>{seconds>0?`Resend in ${seconds}s`:"Resend Verification"}</button>
          <a href="#/sign-in" onClick={()=>{setVerification("");setError("");setMessage("");}}>Back to Sign In</a>
        </div>:reset&&(!recovery||message)?<div className="citizen-login-actions">
          {!message&&!linkError&&<p role="alert">Request a fresh password reset link to continue.</p>}
          <a href={message?"#/sign-in":"#/forgot-password"}>{message?"Return to Sign In":"Request a New Link"}</a>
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
          {signup&&<label className="citizen-login-agreement"><input type="checkbox" required/> I agree to the terms and privacy notice. Demo complaints remain in this browser.</label>}
          {!signup&&!forgot&&!reset&&<p className="citizen-login-options"><a href="#/forgot-password">Forgot password?</a></p>}
          <button className="citizen-login-submit" type="submit" disabled={busy}>{busy?"Please wait…":signup?"Create Account":reset?"Update Password":forgot?"Send Reset Link":"Continue"} <ArrowRight size={18} aria-hidden="true"/></button>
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
