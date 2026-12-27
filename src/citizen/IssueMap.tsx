import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { ChevronRight, Crosshair, Layers, MapPin, Map as MapIcon, Search, SlidersHorizontal } from "lucide-react";
import { bhopal, requestLocation, complaintUrl, formatDate } from "./mock";
import type { Complaint, Coordinates } from "./mock";
import { ReportCard } from "./ui";
import { urgent } from "./presentation";
import "./IssueMap.css";

const tabs = ["All Issues","Urgent","Pending","Resolved"] as const;
function tone(item: Complaint) {
  if (urgent(item)) return "urgent";
  if (item.status === "Resolved") return "resolved";
  if (item.status === "In Progress" || item.status === "Pending") return "pending";
  return item.status === "Submitted" ? "submitted" : "other";
}
function point(item: Complaint) {
  return item.coordinates?.map(n=>n.toFixed(5)).join(", ") ?? "";
}

export default function IssueMap({ reports,onLocation,embedded=false,guest=false }: {
  reports:Complaint[];onLocation?:(coords:Coordinates)=>void;embedded?:boolean;guest?:boolean;
}) {
  const [selected,setSelected]=useState("");
  const [message,setMessage]=useState("");
  const [tileError,setTileError]=useState(false);
  const [locating,setLocating]=useState(false);
  const [query,search]=useState("");
  const [tab,filter]=useState<typeof tabs[number]>("All Issues");
  const [layer,setLayer]=useState("All reports");
  const [category,setCategory]=useState("");
  const [limit,setLimit]=useState(5);
  const container=useRef<HTMLDivElement>(null);
  const map=useRef<L.Map|null>(null);
  const currentMarker=useRef<L.CircleMarker|null>(null);
  const list=useRef<HTMLDivElement>(null);
  const filtered=useMemo(()=>reports.filter(item=>{
    if(!item.coordinates || (category && item.category!==category)) return false;
    if(layer==="My reports" && item.public || layer==="Published" && !item.public) return false;
    if(tab==="Urgent" && !urgent(item)) return false;
    if(tab==="Pending" && !["Pending","Submitted","Reopened"].includes(item.status)) return false;
    if(tab==="Resolved" && item.status!=="Resolved") return false;
    return [item.reference,item.title,item.category,item.priority,item.location,point(item),item.status]
      .join(" ").toLowerCase().includes(query.trim().toLowerCase());
  }),[reports,category,layer,query,tab]);
  const report=filtered.find(item=>item.id===selected);
  useEffect(()=>{
    setLimit(5);setSelected("");
    if(list.current)list.current.scrollTop=0;
  },[query,tab,layer,category]);
  useEffect(()=>{
    const instance=L.map(container.current!,{scrollWheelZoom:false,zoomAnimation:false}).setView(bhopal,13);
    map.current=instance;
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{
      maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).on("tileerror",()=>setTileError(true)).on("tileload",()=>setTileError(false)).addTo(instance);
    const observer=new ResizeObserver(()=>instance.invalidateSize());
    observer.observe(container.current!);
    return ()=>{observer.disconnect();instance.remove();map.current=null;currentMarker.current=null;};
  },[]);

  useEffect(()=>{
    const instance=map.current;
    if(!instance)return;
    const group=L.layerGroup().addTo(instance);
    const points:Coordinates[]=[];
    filtered.forEach((item,index)=>{
      if(!item.coordinates)return;
      points.push(item.coordinates);
      const active=item.id===selected;
      const icon=L.divIcon({className:"tracker-pin "+tone(item)+(active?" chosen":""),html:"<span></span>",iconSize:[30,36],iconAnchor:[15,36]});
      const marker=L.marker(item.coordinates,{icon,title:item.title,alt:item.title,zIndexOffset:active?10000:0})
        .addTo(group).on("click",()=>{
          setSelected(item.id);setLimit(value=>Math.max(value,index+1));
          instance.setView(item.coordinates!,Math.max(16,instance.getZoom()),{animate:false});
          requestAnimationFrame(()=>list.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({block:"nearest"}));
        });
      if(active){
        const label=document.createElement("strong");
        label.textContent=item.reference || item.title;
        marker.bindTooltip(label,{permanent:true,direction:"top",offset:[0,-38]}).openTooltip();
      }
    });
    if(points.length && !selected && !currentMarker.current)instance.fitBounds(points,{maxZoom:15,padding:[45,65],animate:false});
    return ()=>{group.remove()};
  },[filtered,selected]);

  function locate() {
    setLocating(true);setMessage("");
    requestLocation(coords=>{
      setLocating(false);
      const instance=map.current;
      if(!instance)return;
      setSelected("");onLocation?.(coords);
      currentMarker.current?.remove();
      currentMarker.current=L.circleMarker(coords,{radius:7,color:"#193b70"}).addTo(instance).bindTooltip("Your current location");
      instance.setView(coords,15,{animate:false});
    },error=>{setLocating(false);setMessage(error);});
  }
  function select(item:Complaint) {
    setSelected(item.id);
    if(item.coordinates)map.current?.setView(item.coordinates,17,{animate:false});
    if(window.matchMedia("(max-width: 950px)").matches)container.current?.scrollIntoView({block:"center"});
  }
  return <section className="tracker" aria-label="Complaint map">
    {guest&&<div className="cp-heading"><div><h1>Issue map</h1><p>Sign in to see complaint locations in Bhopal.</p></div></div>}
    {(message||tileError)&&<p role="alert" className="cp-error">{message||"Basemap tiles are unavailable. You can still select a location."}</p>}
    <div className={guest?"":"tracker-layout"}>
      <div className="tracker-surface">
        <div className="tracker-map" ref={container} role="region" aria-label="Civic issue map of Bhopal"/>
        {!guest&&<div className="tracker-tools">
          <label><Search size={16}/><input type="search" aria-label="Search mapped complaints" value={query} onChange={e=>search(e.target.value)} placeholder="Search locations or complaints…"/></label>
          <details><summary aria-label="Filter by category"><SlidersHorizontal size={18}/></summary>
            <select aria-label="Map category" value={category} onChange={e=>setCategory(e.target.value)}>
              <option value="">All categories</option>
              {[...new Set(reports.map(item=>item.category))].map(name=><option key={name}>{name}</option>)}
            </select>
          </details>
        </div>}
        <div className="tracker-layers">
          {!guest&&<details><summary><Layers size={16}/> Map Layers</summary>
            <div>{["All reports","My reports","Published"].map(label=><button key={label} aria-pressed={layer===label} onClick={e=>{setLayer(label);e.currentTarget.closest("details")!.open=false}}>{label}</button>)}</div>
          </details>}
          {!embedded&&<button disabled={locating} aria-label="Current Location" title="Current Location" onClick={locate}><Crosshair size={18}/></button>}
        </div>
      </div>
      {!guest&&<aside className="tracker-panel">
        <header><h2>Complaints &amp; Locations</h2><p aria-live="polite">({filtered.length} {filtered.length===1?"complaint":"complaints"})</p>
          <label><Search size={16}/><input type="search" aria-label="Filter complaint list" placeholder="Filter by ID, priority or coordinates…" value={query} onChange={e=>search(e.target.value)}/></label>
          <div className="tracker-tabs">{tabs.map(value=><button key={value} aria-pressed={tab===value} onClick={()=>filter(value)}>{value}</button>)}</div>
        </header>
        <div ref={list} className="tracker-results">
          {!filtered.length&&<p>No mapped complaints match this view.</p>}
          {filtered.slice(0,limit).map(item=><button key={item.id} aria-pressed={selected===item.id} className={"tracker-item "+tone(item)} onClick={()=>select(item)}>
            <MapPin className="tracker-symbol" size={24}/>
            <span className="tracker-row"><strong>{item.reference || item.title}</strong><span className="tracker-view"><MapIcon size={14}/>View on Map<ChevronRight size={13}/></span></span>
            <span><b>{point(item)}</b> · {item.location}</span>
            <span className="tracker-row"><span className="tracker-status">{urgent(item)?"Urgent · ":""}{item.status}</span>{item.created&&<time dateTime={item.created}>{formatDate(item.created)}</time>}</span>
          </button>)}
          {filtered.length>limit&&<button className="tracker-more" onClick={()=>setLimit(limit+5)}>Load more complaints</button>}
        </div>
        {report&&<div className="tracker-selected">{report.public?<ReportCard report={report}/>:<a href={complaintUrl(report.id)}>View Details · {report.reference} — {report.title}</a>}</div>}
      </aside>}
    </div>
  </section>;
}