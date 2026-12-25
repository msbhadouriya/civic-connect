import { useEffect, useRef, useState } from "react";
import { Camera, Check, LockKeyhole, Printer, TriangleAlert, Upload } from "lucide-react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

const steps = ["Add a Photo", "Image Analysis", "Review & Submit", "Complaint Confirmed"];
const groups = [
  ["Title", ["title"]], ["Category", ["category"]], ["Description", ["description"]],
  ["Severity", ["severity"]], ["Location with Coordinates", ["location", "lat", "lng"]],
  ["Notes / Description", ["notes"]],
];
const labels = { location: "Location", lat: "Latitude", lng: "Longitude" };
const empty = { title: "", category: "", description: "", severity: "", location: "", lat: "", lng: "", notes: "" };
const phases = [["cc-focus-lock", 23], ["cc-flash-sweep", 52], ["cc-photo-stamp", 83], ["cc-spring-detent", 100]];
const subduedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const ist = new Intl.DateTimeFormat("en-IN", {dateStyle:"medium",timeStyle:"medium",timeZone:"Asia/Kolkata"});

function coordinates({ lat, lng }) {
  if (!String(lat ?? "").trim() || !String(lng ?? "").trim()) return "";
  const [a, b] = [Number(lat), Number(lng)];
  return Math.abs(a) <= 90 && Math.abs(b) <= 180 ? a.toFixed(5) + ", " + b.toFixed(5) : "";
}

// Optional JPEG metadata. Invalid or missing EXIF never prevents image staging.
async function metadata(file) {
  if (file.type !== "image/jpeg") return {};
  try {
    const view = new DataView(await file.arrayBuffer());
    if (view.getUint16(0) !== 0xffd8) return {};
    for (let at = 2; at + 10 <= view.byteLength;) {
      const mark = view.getUint16(at), size = view.getUint16(at + 2), end = at + 2 + size;
      if ((mark >> 8) !== 255 || mark === 0xffda || size < 2 || end > view.byteLength) break;
      if (mark === 0xffe1 && size >= 16 && view.getUint32(at + 4) === 0x45786966 && view.getUint16(at + 8) === 0) {
        const base = at + 10, order = view.getUint16(base), little = order === 0x4949;
        const valid = (p, n) => { if (p < base || p + n > end) throw Error("EXIF bounds"); };
        const u16 = p => { valid(p, 2); return view.getUint16(p, little); };
        const u32 = p => { valid(p, 4); return view.getUint32(p, little); };
        if ((!little && order !== 0x4d4d) || u16(base + 2) !== 42) return {};
        const directory = offset => {
          const p = base + offset, count = u16(p), tags = {};
          valid(p + 2, count * 12);
          for (let i = 0; i < count; i++) {
            const item = p + 2 + i * 12;
            tags[u16(item)] = [u16(item + 2), u32(item + 4), item + 8];
          }
          return tags;
        };
        const nested = tag => tag?.[0] === 4 && tag[1] === 1 ? directory(u32(tag[2])) : {};
        const text = tag => {
          if (tag?.[0] !== 2 || !tag[1] || tag[1] > 64) return "";
          const start = tag[1] > 4 ? base + u32(tag[2]) : tag[2];
          valid(start, tag[1]);
          return new TextDecoder().decode(new Uint8Array(view.buffer, start, tag[1])).split("\0")[0].trim();
        };
        const number = (tag, direction, positive, negative, max) => {
          if (tag?.[0] !== 5 || tag[1] !== 3 || ![positive, negative].includes(direction)) return "";
          const p = base + u32(tag[2]);
          const [d, m, s] = [0, 8, 16].map(n => u32(p + n) / u32(p + n + 4));
          const value = d + m / 60 + s / 3600;
          return value <= max && m < 60 && s < 60 ? String(value * (direction === negative ? -1 : 1)) : "";
        };
        const tags = directory(u32(base + 4)), gps = nested(tags[0x8825]);
        const time = text(nested(tags[0x8769])[0x9003]) || text(tags[0x0132]);
        return { time: /^\d{4}:\d{2}:\d{2} \d{2}:\d{2}:\d{2}$/.test(time) ? time : "",
          lat: number(gps[2], text(gps[1]), "N", "S", 90), lng: number(gps[4], text(gps[3]), "E", "W", 180) };
      }
      at = end;
    }
  } catch { /* Metadata is optional. */ }
  return {};
}

function Details({ report }) {
  return <dl className="cc-details">
    <div><dt>Title</dt><dd>{report.title}</dd></div>
    <div><dt>Category / Severity</dt><dd>{[report.category, report.severity].filter(Boolean).join(" · ") || "Unspecified"}</dd></div>
    <div><dt>Location</dt><dd>{report.location}<small>{coordinates(report)}</small></dd></div>
    <div><dt>Description</dt><dd>{report.description || "—"}</dd></div>
    <div><dt>Notes / Observations</dt><dd>{report.notes || "—"}</dd></div>
  </dl>;
}

function ComplaintMap({ lat, lng }) {
  const container = useRef(null);
  const [state, setState] = useState("loading");
  useEffect(() => {
    if (!container.current) return;
    const point = [Number(lat), Number(lng)];
    const map = L.map(container.current, { scrollWheelZoom: false, zoomAnimation: false }).setView(point, 16);
    const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
    });
    let loaded = false;
    let failed = false;
    const limit = window.setTimeout(() => {
      if (!loaded) {
        failed = true;
        observer.disconnect();
        map.remove();
        setState("unavailable");
      }
    }, 8000);
    tiles.once("tileload", () => {
      if (failed) return;
      loaded = true; window.clearTimeout(limit); setState("ready");
    }).addTo(map);
    L.circleMarker(point, { radius: 8, color: "#245c45", fillColor: "#245c45", fillOpacity: 0.75 })
      .addTo(map).bindTooltip("Complaint location");
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(container.current);
    return () => { window.clearTimeout(limit); observer.disconnect(); if (!failed) map.remove(); };
  }, [lat, lng]);
  if (state === "unavailable") return null;
  return <section className="cc-map-section" data-map-state={state}>
    {state === "ready" && <h3>Complaint Location</h3>}
    <div ref={container} className="cc-map" aria-label="Interactive map of the complaint location" />
  </section>;
}

/** Supply analyzeImage(file, { signal }) and submitReport(report, { signal })
 * for real backend integration. Omit them for manual entry and a local receipt. */
export default function CivicConnectApp({ analyzeImage, submitReport, categories, lookupLocation, requireAiConsent }) {
  const [activeStep, setActiveStep] = useState(0), [unlockedStep, setUnlockedStep] = useState(0);
  const [receipt, setReceipt] = useState(null);
  const [photo, setPhoto] = useState(null), [draft, setDraft] = useState(empty), [defaults, setDefaults] = useState(empty);
  const [analysis, setAnalysis] = useState("idle");
  const rejectedPhoto = analysis === "unrelated";
  const [camera, setCamera] = useState("off"), [cameraNotice, setCameraNotice] = useState("");
  const [phase, setPhase] = useState(""), [captureFillPct, setCaptureFillPct] = useState(0);
  const [authorized, setAuthorized] = useState(false), [dispatching, setDispatching] = useState(false);
  const [error, setError] = useState(""), [copied, setCopied] = useState("");
  const [locationState, setLocationState] = useState("idle");
  const [partialSave, setPartialSave] = useState(false);
  const input = useRef(null), video = useRef(null), heading = useRef(null), stream = useRef(null);
  const timers = useRef(new Set()), captureTimers = useRef([]), copyTimer = useRef();
  const cameraGeneration = useRef(0), fileGeneration = useRef(0), urls = useRef(new Set());
  const analysisRequest = useRef(null), dispatchRequest = useRef(null), currentPhotoUrl = useRef("");

  function later(callback, delay) {
    const timer = window.setTimeout(() => { timers.current.delete(timer); callback(); }, delay);
    timers.current.add(timer);
    return timer;
  }
  function stopCamera() {
    cameraGeneration.current++;
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
  }
  function revoke(url) { if (urls.current.delete(url)) URL.revokeObjectURL(url); }
  function cleanup() {
    stopCamera(); fileGeneration.current++;
    timers.current.forEach(timer => window.clearTimeout(timer)); timers.current.clear();
    urls.current.forEach(url => URL.revokeObjectURL(url)); urls.current.clear();
    currentPhotoUrl.current = "";
    analysisRequest.current?.abort(); dispatchRequest.current?.abort();
    analysisRequest.current = null; dispatchRequest.current = null;
  }
  useEffect(() => cleanup, []);
  useEffect(() => { if (camera === "live" && video.current) video.current.srcObject = stream.current; }, [camera]);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    if (activeStep === 1 || rejectedPhoto) heading.current?.scrollIntoView({ block: "start" });
  }, [activeStep, rejectedPhoto]);
  useEffect(() => {
    if (activeStep === 1 && photo && analyzeImage && !requireAiConsent && analysis === "idle") runAnalysis();
  }, [activeStep, photo, analyzeImage, requireAiConsent, analysis]);

  function reset() {
    cleanup();
    setActiveStep(0); setUnlockedStep(0); setReceipt(null);
    setPhoto(null); setDraft(empty); setDefaults(empty); setAnalysis("idle");
    setCamera("off"); setCameraNotice(""); setPhase(""); setCaptureFillPct(0);
    setAuthorized(false); setDispatching(false); setError(""); setCopied("");
    setLocationState("idle"); setPartialSave(false);
  }
  function go(step) {
    stopCamera(); setCamera("off"); setActiveStep(step); setError("");
  }
  async function stage(file) {
    if (!file || receipt || dispatching) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || !file.size || file.size > 5 * 1024 * 1024) {
      setError("Choose a JPEG, PNG, or WebP image up to 5 MiB."); return;
    }
    const attempt = ++fileGeneration.current, url = URL.createObjectURL(file);
    urls.current.add(url);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const tags = await metadata(file);
      if (attempt !== fileGeneration.current) return;
      analysisRequest.current?.abort(); analysisRequest.current = null;
      captureTimers.current.forEach(timer => { window.clearTimeout(timer); timers.current.delete(timer); });
      revoke(currentPhotoUrl.current); currentPhotoUrl.current = url;
      const initial = { ...empty, lat: tags.lat ?? "", lng: tags.lng ?? "" };
      setPhoto({ file, url, tags }); setDraft(initial); setDefaults(initial); setAnalysis("idle");
      setUnlockedStep(0); setAuthorized(false); setCameraNotice(""); go(0);
      const update = ([name, value]) => { setPhase(name); setCaptureFillPct(value); };
      update(subduedMotion() ? phases[3] : phases[0]);
      if (!subduedMotion()) captureTimers.current = phases.slice(1).map((entry, index) => later(() => update(entry), [190, 380, 650][index]));
    } catch {
      if (attempt === fileGeneration.current) setError("This photo could not be read. Choose another image.");
    } finally { if (currentPhotoUrl.current !== url) revoke(url); }
  }
  async function toggleCamera() {
    if (camera !== "off") { stopCamera(); setCamera("off"); return; }
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setCameraNotice("Live camera requires localhost or HTTPS. Choose a file instead."); return;
    }
    const attempt = ++cameraGeneration.current;
    setCamera("request"); setCameraNotice("");
    try {
      const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      if (attempt !== cameraGeneration.current) { media.getTracks().forEach(track => track.stop()); return; }
      stream.current = media; setCamera("live");
    } catch (failure) {
      if (attempt !== cameraGeneration.current) return;
      setCamera("off"); setCameraNotice(failure.name === "NotAllowedError" ? "Camera access was denied. Allow it or choose a file." : "Camera unavailable. Choose a file instead.");
    }
  }
  function capture() {
    const frame = video.current;
    if (!frame?.videoWidth) { setCameraNotice("Wait for the camera preview before capturing."); return; }
    const canvas = document.createElement("canvas"), attempt = cameraGeneration.current;
    canvas.width = Math.min(frame.videoWidth, 1600); canvas.height = Math.round(frame.videoHeight * canvas.width / frame.videoWidth);
    const context = canvas.getContext("2d");
    if (!context) { setCameraNotice("The browser could not capture this frame."); return; }
    context.drawImage(frame, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(blob => {
      if (attempt !== cameraGeneration.current) return;
      if (blob) void stage(new File([blob], "camera-capture.jpg", { type: "image/jpeg" }));
      else setCameraNotice("The frame could not be saved. Try again or choose a file.");
    }, "image/jpeg", 0.9);
  }
  function submitPhoto() {
    if (rejectedPhoto) return;
    if (!photo) { setError("Add a photo before opening Image Analysis."); return; }
    if (captureFillPct < 100) { setError("Wait for the photo to finish staging."); return; }
    setUnlockedStep(value => Math.max(value, 1)); go(1);
    if (lookupLocation && locationState === "idle" && !coordinates(draft)) void fetchLocation();
  }
  function runAnalysis() {
    if (!analyzeImage || (analysis !== "idle" && analysis !== "error") || analysisRequest.current) return;
    const request = new AbortController(); analysisRequest.current = request;
    setAnalysis("running");
    Promise.resolve().then(() => analyzeImage(photo.file, { signal: request.signal })).then(result => {
      if (request.signal.aborted) return;
      if (result?.issueDetected === false) {
        setAnalysis("unrelated");
        setUnlockedStep(0);
        setAuthorized(false);
        go(0);
        return;
      }
      if (result?.issueDetected !== true) {
        setAnalysis("unclear");
        return;
      }
      const values = { ...empty, title: result?.titleSuggestion ?? "", description: result?.descriptionSuggestion ?? "",
        category: result?.categorySuggestion?.name ?? "", severity: ({LOW:"low",MODERATE:"medium",HIGH:"high",POTENTIALLY_URGENT:"critical"})[result?.severitySuggestion] ?? "",
        lat: photo.tags.lat ?? "", lng: photo.tags.lng ?? "" };
      setDefaults(values);
      setDraft(previous => Object.fromEntries(Object.keys(empty).map(key => [key, previous[key] || values[key]])));
      setAnalysis("done");
    }).catch(() => { if (!request.signal.aborted) setAnalysis("error"); }).finally(() => {
      if (analysisRequest.current === request) analysisRequest.current = null;
    });
  }
  async function fetchLocation() {
    const generation = fileGeneration.current;
    setLocationState("loading");
    try {
      const point = await lookupLocation();
      if (generation !== fileGeneration.current) return;
      setDraft(old => old.lat || old.lng ? old : { ...old, lat: String(point.lat), lng: String(point.lng),
        location: old.location || coordinates(point) });
      setLocationState("done");
    } catch { if (generation === fileGeneration.current) setLocationState("error"); }
  }
  function submitAnalysis(event) {
    event.preventDefault();
    if (!draft.title.trim()) { setError("Enter an issue title to continue."); return; }
    if (!draft.location.trim()) { setError("Enter a location to continue."); return; }
    if (submitReport && (!draft.description.trim() || !draft.category || !draft.severity || !coordinates(draft))) {
      setError("Enter a description, category, severity and valid coordinates."); return;
    }
    if ((draft.lat || draft.lng) && !coordinates(draft)) { setError("Enter both valid coordinates or leave both blank."); return; }
    setUnlockedStep(value => Math.max(value, 2)); go(2);
  }
  function dispatch(event) {
    event.preventDefault();
    if (receipt || dispatchRequest.current || !authorized || !draft.title.trim() || !draft.location.trim()) return;
    if ((draft.lat || draft.lng) && !coordinates(draft)) { setError("Enter both valid coordinates in Step 02."); return; }
    const request = new AbortController();
    dispatchRequest.current = request; setDispatching(true); setError("");
    const generated = "BPL-" + (crypto.getRandomValues(new Uint32Array(1))[0] % (36 ** 6)).toString(36).toUpperCase().padStart(6, "0");
    const stamp = ist.format(new Date()) + " IST";
    Promise.resolve().then(() => submitReport?.({ ...draft, file: photo.file, reference: generated }, { signal: request.signal })).then(result => {
      if (request.signal.aborted) return;
      const ref = result?.reference ?? generated;
      later(() => {
        setReceipt({ ...draft, photo, reference: ref, stamp: result?.createdAt ? ist.format(new Date(result.createdAt)) + " IST" : stamp,
          saved: Boolean(submitReport), trackingUrl: result?.trackingUrl });
        setUnlockedStep(3); setDispatching(false); setPartialSave(false); dispatchRequest.current = null; go(3);
      }, subduedMotion() ? 0 : 420);
    }).catch(failure => {
      if (!request.signal.aborted) {
        setDispatching(false); dispatchRequest.current = null; setPartialSave(failure?.partialSave === true);
        setError(failure?.message || "The report could not be saved. Your draft is still available.");
      }
    });
  }
  async function copy(value, key) {
    const generation = fileGeneration.current;
    try {
      await navigator.clipboard.writeText(value);
      if (generation !== fileGeneration.current) return;
      window.clearTimeout(copyTimer.current); timers.current.delete(copyTimer.current);
      setCopied(key); copyTimer.current = later(() => setCopied(""), 1200);
    } catch { if (generation === fileGeneration.current) setError("Clipboard access unavailable. Select the text to copy it."); }
  }
  const gps = coordinates(draft), reportGps = receipt ? coordinates(receipt) : "";
  function updateDraft(fields) {
    setDraft(old => ({ ...old, ...fields })); setAuthorized(false);
    setUnlockedStep(value => Math.min(value, 1));
  }
  const navigation = steps.map((label, i) => <button type="button" className="cc-step" key={label}
    disabled={i > unlockedStep || dispatching || (partialSave && i !== 2)} aria-current={activeStep === i ? "step" : undefined} onClick={() => go(i)}>
    <span className="cc-mono">0{i + 1}</span> {label} {i > unlockedStep && <LockKeyhole size={14} aria-label="Locked"/>}
  </button>);
  const fields = (keys, label) => keys.map(key => {
    const Tag = key === "notes" || key === "description" ? "textarea" : "input";
    const options = key === "category" && categories ? categories : key === "severity" ?
      [{id:"low",name:"Low"},{id:"medium",name:"Moderate"},{id:"high",name:"High"},{id:"critical",name:"Critical"}] : null;
    if (options) return <label key={key}>{label}<select value={draft[key]} disabled={Boolean(receipt)}
      onChange={event => updateDraft({ [key]: event.target.value })}>
      <option value="">Choose {label.toLowerCase()}</option>
      {options.map(value => <option key={value.id} value={key === "category" ? value.name : value.id}>{value.name}</option>)}
    </select></label>;
    return <label key={key}><span>{labels[key] ?? label}</span><Tag value={draft[key]} readOnly={Boolean(receipt)}
      maxLength={key === "title" ? 120 : key === "location" ? 160 : key === "description" ? 3000 : key === "notes" ? 800 : undefined}
      inputMode={key === "lat" || key === "lng" ? "decimal" : undefined}
      onChange={event => updateDraft({ [key]: event.target.value })}/></label>;
  });
  const gpsButton = value => <button type="button" className={"cc-secondary " + (copied === "gps" ? "cc-pulse" : "")}
    disabled={!value} onClick={() => void copy(value, "gps")}>{copied === "gps" ? "GPS Copied" : "Copy GPS"}</button>;

  return <div className="cc-app">
    <style>{css}</style>
    <header className="cc-command">
      <nav aria-label="Report steps">{navigation}</nav>
    </header>
    <div className="cc-shell">
      <aside className="cc-rail"><h2>Report Issue</h2><nav aria-label="Report issue sidebar steps">{navigation}</nav>
      </aside>
      <main className="cc-main">
        <h1 tabIndex={-1} ref={heading}>{steps[activeStep]}</h1>
        <input hidden type="file" ref={input} aria-label="Choose photo" accept="image/jpeg,image/png,image/webp" onChange={event => { void stage(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }}/>
        {!receipt && ((activeStep === 0 && rejectedPhoto) || (activeStep === 1 && analysis === "unclear")) &&
          <div className="cc-photo-warning" role="alert">
            <TriangleAlert aria-hidden="true" size={24}/>
            <div><strong>{analysis === "unrelated" ? "No civic issue was detected" : "The photo is unclear"}</strong>
              <p>{rejectedPhoto ? "Upload another photo or use Live Camera to show the issue." : "Try a clearer photo or enter the details manually."}</p>
            </div>
            <button type="button" onClick={() => input.current?.click()}>Replace Photo</button>
          </div>}
        {error && <p className="cc-error" role="alert">{error}</p>}
        {activeStep === 0 && <>
          <div className={"cc-viewfinder " + phase} onDragOver={event => event.preventDefault()}
            onDrop={event => { event.preventDefault(); void stage(event.dataTransfer.files[0]); }}>
            {camera === "live" ? <video ref={video} autoPlay playsInline muted aria-label="Live camera preview"/>
              : photo ? <img src={photo.url} alt="Staged civic issue"/> : <div className="cc-drop"><Upload size={28}/><strong>Drop a photo here</strong><span>JPEG, PNG or WebP · up to 5 MiB</span></div>}
            {photo && camera === "off" && <><span className="cc-brackets" aria-hidden="true"/><span className="cc-exposure" aria-hidden="true"/>
              {captureFillPct === 100 && !rejectedPhoto && <span className="cc-verified"><Check size={15}/> Frame Verified</span>}</>}
          </div>
          <div className="cc-actions">
            {!rejectedPhoto && <button type="button" disabled={Boolean(receipt)} onClick={() => input.current?.click()}><Upload size={16}/> {photo ? "Replace Photo" : "Choose File"}</button>}
            <button type="button" className="cc-secondary" disabled={Boolean(receipt)} onClick={() => void toggleCamera()}><Camera size={16}/> {camera === "off" ? "Live Camera" : camera === "request" ? "Cancel Camera Request" : "Close Camera"}</button>
            {camera === "live" && <button type="button" onClick={capture}>Capture Frame</button>}
            {photo && !receipt && <button type="button" className="cc-secondary" onClick={reset}>Clear Photo</button>}
          </div>
          {cameraNotice && <p role="status">{cameraNotice}</p>}
          <progress aria-label="Capture verification" value={captureFillPct} max={100}/>
          <dl className="cc-metadata"><div><dt>FILE</dt><dd>{photo?.file.name ?? "None staged"}</dd></div>
            <div><dt>GPS</dt><dd>Bhopal, MP · {coordinates(photo?.tags ?? {}) || "No coordinates embedded"}</dd></div>
            <div><dt>EXIF TIME</dt><dd>{photo?.tags.time || "Unavailable"}</dd></div></dl>
          <button type="button" className="cc-next" disabled={rejectedPhoto} onClick={submitPhoto}>Submit Photo</button>
        </>}
        {activeStep === 1 && <form onSubmit={submitAnalysis}><div className="cc-analysis">
          <section className="cc-card"><h2>Evidence Inspector</h2>
            <img className="cc-photo" src={photo.url} alt="Photo under review"/>
            <h3>Location with Coordinates</h3><div className="cc-coordinates">{fields(["location", "lat", "lng"])}</div>{gpsButton(gps)}
            {locationState === "loading" && <p role="status">Fetching location…</p>}
            {locationState === "error" && !receipt && <div className="cc-actions"><p>Location unavailable. Enter coordinates manually or try again.</p>
              <button type="button" className="cc-secondary" onClick={()=>void fetchLocation()}>Fetch Location Again</button></div>}
          </section>
          <section className="cc-card"><h2>AI / Citizen Diff</h2>
            {requireAiConsent&&analyzeImage&&analysis==="idle"&&!receipt&&
              <button type="button" className="cc-secondary" onClick={runAnalysis}>Allow Google Gemini to process this photo</button>}
            {analyzeImage&&analysis==="error"&&!receipt&&
              <button type="button" className="cc-secondary" onClick={runAnalysis}>Retry filling report details</button>}
            {analysis==="running"&&<p role="status">Preparing report details…</p>}
            {(!analyzeImage || analysis==="error")&&<p role="status">Automatic analysis is unavailable. You can enter the details manually.</p>}
            <div className="cc-diffhead"><span>Field</span><span>AI default</span><span>Citizen entry</span></div>
            {groups.map(([label, keys], index) => {
              const changed = keys.some(key => draft[key] !== defaults[key]);
              return <div className="cc-ledger-row" key={label} style={{ "--delay": 45 * index + "ms" }}>
                <div><strong>{label}</strong>{changed && <span className="cc-diffbadge">DIFF</span>}
                  <button type="button" className="cc-resetfield" aria-label={"Reset AI " + label} disabled={!changed || Boolean(receipt)}
                    onClick={() => updateDraft(Object.fromEntries(keys.map(key => [key, defaults[key]])))}>Reset AI</button></div>
                <div className="cc-ai-value">{keys.map(key => defaults[key]).filter(Boolean).join(" · ") || "—"}</div>
                <div className={keys.length > 1 ? "cc-coordinates" : undefined}>{fields(keys, label)}</div>
              </div>;
            })}
          </section>
        </div><button className="cc-next" type="submit" disabled={analysis === "running"}>Submit Analysis</button></form>}
        {activeStep === 2 && <form className={"cc-card " + (dispatching ? "cc-docket-tear" : "")} onSubmit={dispatch}>
          <div className="cc-split"><h2>Dispatch Docket</h2><button type="button" className="cc-secondary" disabled={dispatching||partialSave} onClick={() => go(1)}>Edit in 02</button></div>
          <progress aria-label="Dispatch authorization" value={authorized ? 100 : 0} max={100}/>
          <dl className="cc-metadata"><div><dt>DEPARTMENT</dt><dd>{submitReport?"Pending review":"Municipal Drainage & Sewage Division"}</dd></div>
            <div><dt>WARD</dt><dd>{submitReport?"Awaiting jurisdiction review":"Ward 42 · Arera / MP Nagar Sector"}</dd></div><div><dt>SLA</dt><dd>Pending municipal confirmation</dd></div></dl>
          <Details report={draft}/>
          {!receipt && <><label className="cc-authorize"><input type="checkbox" checked={authorized} disabled={dispatching} onChange={event => setAuthorized(event.target.checked)}/> I authorize this dispatch docket.</label>
            <button type="submit" disabled={!authorized || dispatching}>{dispatching ? "Saving…" : partialSave ? "Retry Evidence Upload" : "Submit Dispatch"}</button></>}
        </form>}
        {activeStep === 3 && receipt && <article className="cc-card cc-receipt">
          <header className="cc-receipthead"><span className="cc-seal cc-wax-press" aria-label="Receipt verification seal"><Check size={28}/></span>
            <div><h2>Complaint Receipt</h2><p className="cc-mono">{receipt.reference} · {receipt.stamp}</p>
              {!receipt.saved && <p>Local authorization recorded. Municipal delivery pending.</p>}</div></header>
          <div className="cc-actions cc-print-hide">
            <button type="button" className="cc-secondary" onClick={() => void copy(receipt.reference, "receipt")}>{copied === "receipt" ? "Reference Copied" : "Copy Reference"}</button>
            <button type="button" className="cc-secondary" onClick={() => void copy([receipt.reference, receipt.stamp, receipt.title, receipt.category, receipt.severity, receipt.location, reportGps, receipt.description, receipt.notes].filter(Boolean).join("\n"), "slip")}>{copied === "slip" ? "Slip Copied" : "Copy Slip"}</button>
            <button type="button" className="cc-secondary" onClick={() => window.print()}><Printer size={15}/> Print Receipt</button>
            {reportGps && gpsButton(reportGps)}
            {receipt.trackingUrl&&<a href={receipt.trackingUrl}>Track Complaint</a>}
            {receipt.saved&&<a href="#/citizen">Back to Dashboard</a>}
          </div>
          <div className="cc-receiptgrid"><section><img className="cc-photo" src={receipt.photo.url} alt="Complaint evidence"/><Details report={receipt}/></section>
            {reportGps&&<ComplaintMap lat={receipt.lat} lng={receipt.lng}/>}
          </div>
        </article>}
      </main>
    </div>
  </div>;
}

const css = `
.cc-app { --ground:#f5f3ef;--rail:#faf9f7;--line:#d6d3d1;--green:#245c45;--ink:#252925;--muted:#625d55;--wash:#e7eee8;min-height:100vh;background:var(--ground);color:var(--ink);font:15px/1.5 Inter,system-ui,sans-serif }
.cc-app * { box-sizing:border-box }
.cc-app :is(h1,h2,h3,p,dl,dd) { margin:0 }
.cc-app h1 { font:600 clamp(2rem,5vw,3.4rem)/1.1 Georgia,serif;margin-bottom:22px;outline:none }
.cc-app h2 { font:600 1.35rem/1.25 Georgia,serif }
.cc-app h3 { margin:12px 0 6px;font-size:.94rem }
.cc-app svg { vertical-align:middle;flex-shrink:0 }
.cc-mono,.cc-metadata,.cc-diffhead,.cc-diffbadge,.cc-details small { font-family:ui-monospace,Consolas,monospace;font-variant-numeric:tabular-nums }
.cc-app :is(button,input,textarea,select) { font:inherit }
.cc-app button { display:inline-flex;align-items:center;justify-content:center;gap:7px;background:var(--green);color:white;border:1px solid var(--green);border-radius:3px;padding:8px 12px;cursor:pointer }
.cc-app button:disabled { opacity:.5;cursor:not-allowed }
.cc-app button:is(.cc-secondary,.cc-step,.cc-resetfield) { color:var(--green);background:var(--rail);border-color:var(--line) }
.cc-app :is(button,input,textarea,a):focus-visible { outline:2px solid var(--green);outline-offset:3px }
.cc-app a { color:var(--green) }
.cc-app .cc-step { font-size:.77rem;justify-content:flex-start;text-align:left }
.cc-app .cc-step[aria-current] { font-weight:700;background:var(--wash);border-color:#9aaf9e }
.cc-command,.cc-actions,.cc-split,.cc-receipthead { display:flex;align-items:center;gap:12px }
.cc-command { background:var(--rail);border-bottom:1px solid var(--line);padding:10px 16px }
.cc-command nav { display:flex;flex-wrap:wrap;gap:6px }
.cc-shell { max-width:1520px;margin:auto;display:grid;grid-template-columns:220px minmax(0,1fr) }
.cc-rail { padding:22px 15px;background:var(--rail);border-right:1px solid var(--line) }
.cc-rail nav { display:grid;gap:7px;margin-top:15px }
.cc-rail .cc-step svg { margin-left:auto }
.cc-main { min-width:0;padding:30px clamp(14px,4vw,48px) }
.cc-actions { flex-wrap:wrap;margin:12px 0 }
.cc-next { margin-top:16px }
.cc-viewfinder { position:relative;isolation:isolate;display:grid;place-items:center;min-height:220px;height:min(48vh,420px);overflow:hidden;background:#edeae4;border:1px dashed #a49c91 }
.cc-viewfinder :is(img,video) { width:100%;height:100%;object-fit:contain;min-height:0 }
.cc-drop { display:grid;justify-items:center;gap:7px;color:var(--muted) }
.cc-verified { position:absolute;right:12px;bottom:12px;background:var(--green);color:white;padding:5px 9px }
.cc-brackets,.cc-exposure { position:absolute;pointer-events:none;opacity:0 }
.cc-brackets { inset:14%;background:linear-gradient(var(--green),var(--green)) top left/24px 2px,linear-gradient(var(--green),var(--green)) top left/2px 24px,linear-gradient(var(--green),var(--green)) top right/24px 2px,linear-gradient(var(--green),var(--green)) top right/2px 24px,linear-gradient(var(--green),var(--green)) bottom left/24px 2px,linear-gradient(var(--green),var(--green)) bottom left/2px 24px,linear-gradient(var(--green),var(--green)) bottom right/24px 2px,linear-gradient(var(--green),var(--green)) bottom right/2px 24px;background-repeat:no-repeat }
.cc-exposure { inset:-55%;background:linear-gradient(124deg,transparent 43%,white 50%,transparent 58%) }
.cc-focus-lock .cc-brackets { animation:cc-focus .19s ease both }
.cc-flash-sweep .cc-exposure { animation:cc-flash .19s ease both }
.cc-photo-stamp img,.cc-wax-press { animation:cc-stamp .32s ease both }
.cc-spring-detent .cc-verified,.cc-pulse { animation:cc-detent .39s ease both }
.cc-app progress { display:block;width:100%;height:8px;margin:12px 0;accent-color:var(--green) }
.cc-metadata { display:grid;grid-template-columns:repeat(3,minmax(0,1fr));background:var(--rail);border:1px solid var(--line);overflow-wrap:anywhere }
.cc-metadata > div { padding:10px;border-right:1px solid var(--line) }
.cc-metadata > div:last-child { border-right:0 }
.cc-metadata dt { font-size:.68rem;font-weight:700;color:var(--muted) }
.cc-metadata dd { font-size:.81rem }
.cc-analysis,.cc-receiptgrid { display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.55fr);gap:14px;align-items:start }
.cc-card { background:var(--rail);border:1px solid var(--line);padding:17px;min-width:0 }
.cc-photo { display:block;width:100%;max-height:330px;object-fit:contain;margin:10px 0;background:#eeece7 }
.cc-coordinates { display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-bottom:8px }
.cc-coordinates label:first-child { grid-column:1/-1 }
.cc-app label { display:grid;gap:3px;font-size:.82rem }
.cc-app :is(input:not([type=checkbox]),textarea,select) { width:100%;min-width:0;padding:7px;border:1px solid var(--line);border-radius:2px;background:#fffefa;color:var(--ink) }
.cc-app textarea { min-height:64px;resize:vertical }
.cc-diffhead,.cc-ledger-row { display:grid;grid-template-columns:minmax(65px,.85fr) minmax(0,1fr) minmax(0,1.4fr);gap:8px;padding:9px 0;border-bottom:1px solid var(--line);overflow-wrap:anywhere }
.cc-diffhead { margin-top:9px;font-size:.75rem;color:var(--muted) }
.cc-ledger-row { animation:cc-row .32s ease both;animation-delay:var(--delay) }
.cc-ledger-row { font-size:.84rem }
.cc-ai-value { color:var(--muted);white-space:pre-wrap }
.cc-diffbadge { display:inline-block;margin-left:4px;padding:1px 4px;color:var(--green);background:var(--wash);font-size:.65rem }
.cc-app button.cc-resetfield { display:block;padding:2px 0;border:0;text-decoration:underline;font-size:.74rem }
.cc-split { justify-content:space-between }
.cc-details { margin:14px 0!important }
.cc-details div { display:grid;grid-template-columns:minmax(85px,.42fr) minmax(0,1fr);gap:12px;padding:7px 0;border-bottom:1px solid var(--line);overflow-wrap:anywhere }
.cc-details dt { font-weight:650 }
.cc-details dd { white-space:pre-wrap }
.cc-details small { display:block;color:var(--muted) }
.cc-app .cc-authorize { display:flex;align-items:center;gap:8px;margin:14px 0 }
.cc-app .cc-error { padding:8px 10px;margin:9px 0;color:#842b20;border:1px solid #dbb4a9;background:#fff1ec }
.cc-app h1 { scroll-margin-top:110px }
.cc-photo-warning { display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:16px;margin-bottom:18px;background:#fff1f0;color:#991b1b;border:1px solid #fca5a5;border-left:5px solid #b91c1c;border-radius:12px }
.cc-photo-warning div { flex:1 1 230px }
.cc-photo-warning strong { font-size:1.12rem }
.cc-photo-warning p { font-size:.92rem;margin-top:4px }
.cc-photo-warning button { background:#b91c1c;border-color:#b91c1c;font-weight:700 }
.cc-docket-tear { animation:cc-tear .42s ease both }
.cc-receipthead { border-bottom:1px solid var(--line);padding-bottom:12px }
.cc-seal { display:grid;place-items:center;width:56px;height:56px;border-radius:50%;border:3px double var(--green);background:var(--wash);color:var(--green);flex-shrink:0 }
.cc-receiptgrid { position:relative;grid-template-columns:minmax(0,1fr) }
.cc-receiptgrid:has([data-map-state="ready"]) { grid-template-columns:repeat(2,minmax(0,1fr)) }
.cc-map-section[data-map-state="loading"] { position:absolute;width:min(100%,440px);visibility:hidden;pointer-events:none }
.cc-map { isolation:isolate;width:100%;height:280px;border:1px solid var(--line);margin:8px 0 }
@keyframes cc-focus { from{opacity:0;transform:scale(1.15)}to{opacity:1} }
@keyframes cc-flash { from{opacity:0;transform:translateX(-45%)}50%{opacity:.72}to{opacity:0;transform:translateX(45%)} }
@keyframes cc-stamp { from{opacity:.55;transform:scale(1.08)}to{opacity:1} }
@keyframes cc-detent { 0%{transform:scale(.78)}52%{transform:scale(1.08)}78%{transform:scale(.98)}100%{transform:scale(1)} }
@keyframes cc-row { from{opacity:0;transform:translateY(5px)}to{opacity:1} }
@keyframes cc-tear { 40%{transform:rotate(-.5deg)}75%{transform:translateY(3px)}100%{transform:translateY(0)} }
@media(max-width:1100px){.cc-command{flex-wrap:wrap}.cc-command nav{order:3;width:100%}.cc-shell{grid-template-columns:185px minmax(0,1fr)}.cc-analysis{grid-template-columns:1fr}}
@media(max-width:680px){.cc-command{padding:9px 12px;gap:8px}.cc-shell{display:block}.cc-rail{border-right:0;border-bottom:1px solid var(--line);padding:12px}.cc-rail nav{grid-template-columns:1fr 1fr;margin:8px 0}.cc-main{padding:18px 12px}.cc-command .cc-step{flex:1 1 42%}.cc-receiptgrid:has([data-map-state="ready"]),.cc-metadata{grid-template-columns:1fr}.cc-metadata>div{border-right:0;border-bottom:1px solid var(--line)}.cc-metadata>div:last-child{border-bottom:0}.cc-card{padding:12px}.cc-diffhead,.cc-ledger-row{gap:5px}}
@media(prefers-reduced-motion:reduce){.cc-app *,.cc-app *::before,.cc-app *::after{animation:none!important;transition:none!important;transform:none!important}}
@media print{.cc-app{background:white;color:black;min-height:0;font-size:10pt}.cc-app :is(.cc-command,.cc-rail,.cc-main>h1,.cc-print-hide,.cc-error){display:none!important}.cc-shell{display:block}.cc-main,.cc-receipt{padding:0}.cc-receipt{border:0;background:white}.cc-photo{max-height:210px}.cc-receiptgrid section,.cc-receipthead{break-inside:avoid}.cc-app *{animation:none!important;transform:none!important}}
`;
