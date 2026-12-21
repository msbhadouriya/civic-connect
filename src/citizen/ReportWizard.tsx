import { useEffect, useRef, useState } from "react";
import { Camera, Check, LocateFixed } from "lucide-react";
import { complaintUrl, requestLocation } from "./mock";
import { api, ClientApiError, errorMessage } from "./api";
import { casePath, getCategories } from "./live";
import type { Category } from "./live";
import { complaintOperation, evidenceOperation } from "./submission";
import { PageHeading } from "./ui";

type Receipt = { id:string; complaint_number:string; status:string; created_at:string };
type Advice = { observations:string[]; titleSuggestion:string|null; descriptionSuggestion:string|null;
  categorySuggestion:Category|null; severitySuggestion:string; qualityAssessment:{status:string;warnings:string[]};
  authenticityAssessment:{status:string} };

const steps=["Report Issue","Image Analysis","Duplication & Jurisdiction Check","Department Routing","Report Submission"];

function CameraCapture({ photo, onCapture }: {photo:string;onCapture:(value:string)=>void}) {
  const video=useRef<HTMLVideoElement>(null);
  const stream=useRef<MediaStream|null>(null);
  const request=useRef(0);
  const [state,setState]=useState<"idle"|"request"|"live"|"error">("idle");
  const [ready,setReady]=useState(false);
  const [error,setError]=useState("");

  function stop() {stream.current?.getTracks().forEach(track=>track.stop());stream.current=null;}
  useEffect(()=>()=>{request.current++;stop();},[]);
  useEffect(()=>{
    if(state==="live"&&video.current&&stream.current) video.current.srcObject=stream.current;
  },[state]);

  async function open() {
    const attempt=++request.current;
    setError("");setReady(false);setState("request");
    try {
      if(!navigator.mediaDevices?.getUserMedia) throw new Error("unavailable");
      const result=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}},audio:false});
      if(attempt!==request.current){result.getTracks().forEach(track=>track.stop());return;}
      stream.current=result;setState("live");
    } catch (err) {
      if(attempt!==request.current)return;
      setState("error");
      setError(err instanceof DOMException&&err.name==="NotAllowedError"?"Camera permission denied. Allow camera access in your browser, then retry.":"Camera unavailable. Connect a camera and open Civic Connect on localhost or HTTPS.");
    }
  }
  function capture() {
    const frame=video.current;
    if(!frame?.videoWidth)return;
    const canvas=document.createElement("canvas");
    canvas.width=Math.min(800,frame.videoWidth);canvas.height=Math.round(frame.videoHeight*canvas.width/frame.videoWidth);
    const context=canvas.getContext("2d");
    if(!context){setError("The browser couldn’t capture this frame. Please try again.");return;}
    context.drawImage(frame,0,0,canvas.width,canvas.height);
    onCapture(canvas.toDataURL("image/jpeg",0.72));stop();setState("idle");
  }

  return <div className="cp-camera">
    {photo?<img src={photo} alt="Captured issue"/>:state==="live"?<video ref={video} autoPlay playsInline muted onCanPlay={()=>setReady(true)} aria-label="Live camera preview"/>:
      <div className="cp-camera-placeholder"><Camera size={35} aria-hidden="true"/><p>Capture a clear photograph of the issue.</p></div>}
    {error&&<p role="alert" className="cp-error">{error}</p>}
    {photo?<button type="button" className="cp-secondary" onClick={()=>{onCapture("");void open();}}>Retake Photograph</button>:
      state==="live"?<button type="button" className="cp-button" disabled={!ready} onClick={capture}>Capture Photograph</button>:
      <button type="button" className="cp-secondary" disabled={state==="request"} onClick={()=>void open()}>{state==="request"?"Waiting for camera permission…":state==="error"?"Retry Camera":"Enable Camera"}</button>}
  </div>;
}

export default function ReportWizard({ owner,onSaved }: {owner:string;onSaved:()=>void}) {
  const [step,setStep]=useState(0),[photo,setPhoto]=useState(""),[file,setFile]=useState<File>();
  const [description,setDescription]=useState(""),[title,setTitle]=useState(""),[location,setLocation]=useState("");
  const [latitude,setLatitude]=useState(""),[longitude,setLongitude]=useState("");
  const [categories,setCategories]=useState<Category[]>(),[category,setCategory]=useState("");
  const [analysis,setAnalysis]=useState<Advice>(),[availability,setAvailability]=useState("");
  const [candidateMessage,setCandidateMessage]=useState("");
  const [consent,setConsent]=useState(false),[confirmed,setConfirmed]=useState(false);
  const [error,setError]=useState(""),[loadingError,setLoadingError]=useState(""),[busy,setBusy]=useState(false),[locating,setLocating]=useState(false);
  const [receipt,setReceipt]=useState<Receipt>(),[done,setDone]=useState(false);
  const [loadAttempt,reload]=useState(0);
  const pending=useRef<{createKey:string; evidenceKey?:string; body:object; clear:()=>void}>(undefined);
  const running=useRef(false), request=useRef<AbortController>(undefined);
  const heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>()=>request.current?.abort(),[]);
  useEffect(()=>{if(step>0)heading.current?.focus({preventScroll:true});},[step]);
  useEffect(()=>{
    const controller=new AbortController();
    getCategories(controller.signal).then(setCategories,error=>{if(!controller.signal.aborted)setLoadingError(errorMessage(error));});
    api<{status:string}>("/ai/status",{signal:controller.signal}).then(x=>setAvailability(x.status),()=>{});
    return ()=>controller.abort();
  },[loadAttempt]);
  useEffect(()=>{
    if(step!==2||!latitude.trim()||!longitude.trim()){setCandidateMessage("");return;}
    const controller=new AbortController();
    const query=new URLSearchParams({latitude,longitude,radiusMeters:"300",limit:"10"});
    setCandidateMessage("Checking nearby public reports…");
    void api<{items:{categoryId:string;title:string}[]}>("/geospatial/nearby?"+query,{signal:controller.signal}).then(result=>{
      if(controller.signal.aborted)return;
      const matches=result.items.filter(row=>row.categoryId===category).slice(0,3);
      setCandidateMessage(matches.length?"Possible public reports nearby: "+matches.map(row=>row.title).join(" · "):
        "No matching results in the nearby reviewed public reports.");
    },()=>{if(!controller.signal.aborted)setCandidateMessage("Nearby public reports are temporarily unavailable.");});
    return ()=>controller.abort();
  },[step,category,latitude,longitude]);
  useEffect(()=>{
    if(!file)return;
    const url=URL.createObjectURL(file);
    setPhoto(url);
    return ()=>URL.revokeObjectURL(url);
  },[file]);
  function go(next:number){setError("");setStep(next);}
  function choose(next:File|undefined){
    setError("");setAnalysis(undefined);setConsent(false);setPhoto(""); setFile(undefined);
    if(!next)return;
    if(!["image/jpeg","image/png","image/webp"].includes(next.type)||next.size===0||next.size>5*1024*1024){
      setError("Choose a JPEG, PNG or WebP image up to 5 MiB.");return;
    }
    setFile(next);
  }
  function point(){
    if(!latitude.trim()&&!longitude.trim())return undefined;
    const lat=Number(latitude),lng=Number(longitude);
    if(!latitude.trim()||!longitude.trim()||!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180)return null;
    return {latitude:lat,longitude:lng};
  }
  async function analyze(){
    if(!file||!consent||running.current)return;
    const form=new FormData();form.append("file",file);form.append("consent","true");
    running.current=true;setBusy(true);setError("");
    const controller=new AbortController();request.current=controller;
    try{setAnalysis(await api<Advice>("/ai/analyze-image",{method:"POST",body:form,signal:controller.signal}));}
    catch(error){if(!controller.signal.aborted)setError(errorMessage(error)+" You can continue manually.");}
    finally{running.current=false;setBusy(false);}
  }
  async function submit(){
    if(running.current||!confirmed||!file)return;
    if(!receipt&&!categories?.some(item=>item.id===category)){
      setError("Choose an approved category before submitting.");
      return;
    }
    const coords=point();
    if(coords===null){setError("Enter both valid coordinates or leave them blank.");return;}
    running.current=true;setBusy(true);setError("");
    const controller=new AbortController();request.current=controller;
    let saved=receipt;
    try{
      if(!pending.current){
        const body={title:title.trim(),description:description.trim(),category_id:category,location_address:location.trim(),...coords};
        const {key,clear}=await complaintOperation(owner,body);
        pending.current={body,createKey:key,clear};
      }
      const operation=pending.current;
      if(!saved){
        saved=await api<Receipt>("/complaints",{method:"POST",body:operation.body,key:operation.createKey,signal:controller.signal});
        setReceipt(saved);onSaved();
      }
      const form=new FormData();form.append("file",file);
      const path=casePath(saved.id);
      operation.evidenceKey ??= await evidenceOperation(owner,saved.id,file);
      const evidence=await api<{id:string}>(path+"/evidence",{method:"POST",body:form,key:operation.evidenceKey,signal:controller.signal});
      const [record,files]=await Promise.all([
        api<Receipt>(path,{signal:controller.signal}),
        api<{id:string; evidence_type:string}[]>(path+"/evidence",{signal:controller.signal}),
      ]);
      if(record.id!==saved.id||!files.some(row=>row.id===evidence.id&&row.evidence_type==="initial_report")){
        throw new Error("Evidence could not be confirmed.");
      }
      setReceipt(record);
      operation.clear();
      setDone(true);onSaved();
    }catch(error){
      if(!saved&&error instanceof ClientApiError&&error.status===400) pending.current=undefined;
      if(!controller.signal.aborted)setError((saved?"Complaint saved. Evidence is still unconfirmed. ":"")+errorMessage(error));
    }finally{running.current=false;setBusy(false);}
  }
  const categoryName=categories?.find(item=>item.id===category)?.name;
  const aiAvailable=availability==="AVAILABLE"||availability==="CONFIGURED_UNVERIFIED";
  if(done&&receipt)return <>
    <PageHeading title="Complaint submitted" description="Your complaint and evidence were saved in Civic Connect."/>
    <section className="cp-card cp-stack"><Check size={30}/><h2>{receipt.complaint_number}</h2>
      <p>{title} · {categoryName} · {location}</p>
      <p>Recorded {new Date(receipt.created_at).toLocaleString("en-IN")} · {receipt.status.replace(/_/g," ")} · Evidence confirmed</p>
      <p>Routing is subject to verified jurisdiction and department records. No government forwarding occurred.</p>
      <div className="cp-row"><a className="cp-button" href={complaintUrl(receipt.id)}>View Complaint</a><a className="cp-secondary" href="#/citizen">Return to Dashboard</a></div>
    </section>
  </>;
  return <>
    <PageHeading title="Report an issue" description="Capture the issue and review the five steps before submitting a complaint."/>
    <ol className="cp-steps" aria-label="Report progress">{steps.map((label,index)=><li key={label} aria-current={index===step?"step":undefined} data-done={index<step}><span>{String(index+1).padStart(2,"0")}</span>{label}</li>)}</ol>
    <section className="cp-card cp-stack">
      <h2 ref={heading} tabIndex={-1}>{steps[step]}</h2>
      {step===0&&<>
        <CameraCapture photo={photo} onCapture={value=>{
          if(!value){choose(undefined);return;}
          const data=atob(value.split(",")[1]);
          choose(new File([Uint8Array.from(data,ch=>ch.charCodeAt(0))],"capture.jpg",{type:"image/jpeg"}));
        }}/>
        <label>Choose a photo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>choose(e.target.files?.[0])}/></label>
        <label>Issue title<input value={title} maxLength={120} onChange={e=>setTitle(e.target.value)}/></label>
        <label>Issue description<textarea rows={4} maxLength={600} value={description} onChange={e=>setDescription(e.target.value)}/></label>
        <label>Location<input value={location} maxLength={160} placeholder="Enter a street or landmark" onChange={e=>setLocation(e.target.value)}/></label>
        <div className="cp-row"><button type="button" className="cp-secondary" disabled={locating} onClick={()=>{
          setLocating(true);setError("");requestLocation(([lat,lng])=>{
            setLatitude(String(lat));setLongitude(String(lng));setLocation(current=>current||[lat,lng].map(n=>n.toFixed(5)).join(", "));setLocating(false);
          },message=>{setError(message);setLocating(false);});
        }}><LocateFixed size={17}/> {locating?"Detecting location…":"Detect Location"}</button></div>
        <div className="cp-row"><label>Latitude (optional)<input type="number" min="-90" max="90" step="any" value={latitude} onChange={e=>setLatitude(e.target.value)}/></label>
        <label>Longitude (optional)<input type="number" min="-180" max="180" step="any" value={longitude} onChange={e=>setLongitude(e.target.value)}/></label></div>
      </>}
      {step===1&&<>
        <img className="cp-evidence" src={photo} alt="Captured issue"/>
        {aiAvailable?<><label className="cp-check"><input type="checkbox" checked={consent} disabled={busy} onChange={e=>setConsent(e.target.checked)}/> I agree to send this photo to Google Gemini for optional analysis. Avoid photos with faces, plates or other personal details.</label>
          <button className="cp-secondary" disabled={!consent||busy} onClick={()=>void analyze()}>{busy?"Analyzing…":"Analyze Image"}</button></>:<p className="cp-note">AI is currently unavailable. Enter the details manually.</p>}
        {analysis&&<div className="cp-card cp-stack"><p className="cp-note">Advisory suggestions. Review before applying.</p>
          <p>{analysis.observations.join(" · ")}</p><p>Suggested severity: {analysis.severitySuggestion}</p>
          <p>Quality: {analysis.qualityAssessment.status} {analysis.qualityAssessment.warnings.join(", ")}</p>
          <p>Visual review: {analysis.authenticityAssessment.status.replace(/_/g," ")}</p>
          <button className="cp-secondary" onClick={()=>{
            if(analysis.titleSuggestion)setTitle(analysis.titleSuggestion.slice(0,120));
            if(analysis.descriptionSuggestion)setDescription(analysis.descriptionSuggestion.slice(0,600));
            if(categories?.some(c=>c.id===analysis.categorySuggestion?.id))setCategory(analysis.categorySuggestion!.id);
          }}>Apply Suggestions</button></div>}
        <label>Category<select value={category} disabled={!categories?.length} onChange={e=>setCategory(e.target.value)}>
          <option value="">Choose a category</option>{categories?.map(item=><option value={item.id} key={item.id}>{item.name}</option>)}
        </select></label>
        {loadingError ? <><p className="cp-error">{loadingError}</p><button className="cp-secondary" onClick={()=>{setLoadingError("");reload(n=>n+1);}}>Retry Categories</button></> :
          !categories ? <p role="status">Loading categories…</p> :
          !categories.length && <p className="cp-note">No approved categories are available. Your complaint cannot be submitted until the catalogue is configured.</p>}
      </>}
      {step===2&&<><p className="cp-note">Duplicate and jurisdiction checks are available from the saved complaint when the required location and reference data are available.</p>{candidateMessage&&<p role="status">{candidateMessage}</p>}</>}
      {step===3&&<><p className="cp-note">Pending review. Routing requires verified department and jurisdiction information.</p><dl className="cp-facts"><div><dt>Category</dt><dd>{categoryName}</dd></div><div><dt>Location</dt><dd>{location}</dd></div></dl></>}
      {step===4&&<>
        <img className="cp-evidence" src={photo} alt="Captured issue"/>
        <h3>{title}</h3><p>{description}</p>
        <dl className="cp-facts"><div><dt>Category</dt><dd>{categoryName}</dd></div><div><dt>Location</dt><dd>{location}</dd></div></dl>
        <label className="cp-check"><input type="checkbox" checked={confirmed} disabled={busy||Boolean(pending.current)} onChange={e=>setConfirmed(e.target.checked)}/> I confirm the details and understand this submits a complaint to Civic Connect.</label>
        {receipt&&<a className="cp-secondary" href={complaintUrl(receipt.id)}>Open saved complaint {receipt.complaint_number}</a>}
      </>}
      {error&&<p role="alert" className="cp-error">{error}</p>}
      <div className="cp-row">
        {step>0&&!pending.current&&<button className="cp-secondary" disabled={busy} onClick={()=>go(step-1)}>Back</button>}
        {step===4?<button className="cp-button" disabled={!confirmed||busy} onClick={()=>void submit()}>{busy?"Saving…":receipt?"Retry Evidence Upload":pending.current?"Retry Submission":"Submit Report"}</button>:
          <button className="cp-button" disabled={busy||(step===1&&!categoryName)} onClick={()=>{
            if(step===0&&(!file||!title.trim()||!description.trim()||!location.trim()||point()===null)){setError("Add a supported photo, title, description and location. If entering coordinates, provide both.");return;}
            go(step+1);
          }}>{step===2?"Continue with New Complaint":"Continue"}</button>}
      </div>
    </section>
  </>;
}
