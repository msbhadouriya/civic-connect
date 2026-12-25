import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { bhopal, requestLocation } from "./mock";
import type { Complaint, Coordinates } from "./mock";
import { PageHeading, ReportCard, ReportFilters, useReportFilters } from "./ui";

export default function IssueMap({ reports,onLocation,embedded=false,guest=false }: {
  reports:Complaint[];onLocation?:(coords:Coordinates)=>void;embedded?:boolean;guest?:boolean;
}) {
  const filters=useReportFilters(reports);
  const [selected,setSelected]=useState("");
  const [message,setMessage]=useState("");
  const [tileError,setTileError]=useState(false);
  const [locating,setLocating]=useState(false);
  const container=useRef<HTMLDivElement>(null);
  const map=useRef<L.Map|null>(null);
  const markers=useRef<L.LayerGroup|null>(null);
  const fitted=useRef(false);
  const currentMarker=useRef<L.CircleMarker|null>(null);
  const report=filters.filtered.find(item=>item.id===selected);
  useEffect(()=>{
    const instance=L.map(container.current!,{scrollWheelZoom:false,zoomAnimation:false}).setView(bhopal,13);
    map.current=instance;
    markers.current=L.layerGroup().addTo(instance);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{
      maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).on("tileerror",()=>setTileError(true)).on("tileload",()=>setTileError(false)).addTo(instance);
    const observer=new ResizeObserver(()=>instance.invalidateSize());
    observer.observe(container.current!);
    return ()=>{observer.disconnect();instance.remove();map.current=null;markers.current=null;currentMarker.current=null;};
  },[]);

  useEffect(()=>{
    const group=markers.current;
    if(!group)return;
    group.clearLayers();
    const points=filters.filtered.flatMap(item=>item.coordinates?[item.coordinates]:[]);
    if(points.length && !fitted.current && !currentMarker.current) {
      map.current?.fitBounds(points,{maxZoom:15,padding:[24,24],animate:false});
      fitted.current=true;
    }
    for(const item of filters.filtered){
      if(!item.coordinates)continue;
      const icon=L.divIcon({className:"cp-map-marker",html:"",iconSize:[18,18]});
      L.marker(item.coordinates,{icon,title:item.title,alt:item.title}).addTo(group).on("click",()=>setSelected(item.id));
    }
  },[filters.filtered]);

  function locate() {
    setLocating(true);setMessage("");
    requestLocation(coords=>{
      setLocating(false);
      const instance=map.current;
      if(!instance)return;
      onLocation?.(coords);
      currentMarker.current?.remove();
      currentMarker.current=L.circleMarker(coords,{radius:7,color:"#193b70"}).addTo(instance).bindTooltip("Your current location");
      instance.setView(coords,15,{animate:false});
    },error=>{setLocating(false);setMessage(error);});
  }
  function select(item:Complaint) {
    setSelected(item.id);
    if(item.coordinates)map.current?.setView(item.coordinates,15,{animate:false});
  }
  return <>
    {!embedded&&<><PageHeading title="Issue map" description={guest?"Explore Bhopal’s interactive map. Sign in to see complaint markers.":"Your reports use saved coordinates. Public reports show approximate locations."} action={<button className="cp-secondary" onClick={locate} disabled={locating}>{locating?"Locating…":"Current Location"}</button>}/>
      {!guest&&<ReportFilters filters={filters} map/>}</>}
    {message&&<p role="alert" className="cp-error">{message}</p>}
    <div className={guest?"cp-stack":"cp-map-grid"}>
      <div className="cp-card cp-map-card">
        <div ref={container} className="cp-map" role="region" aria-label="Civic issue map of Bhopal"/>
        {tileError&&<p className="cp-note" role="status">Basemap tiles are unavailable. Issue markers and the location list still work.</p>}
      </div>
      {!guest&&<div className="cp-stack">
        <div className="cp-card cp-stack"><h2>Locations</h2>
          {filters.filtered.length ? filters.filtered.map(item=><button key={item.id} className="cp-secondary" aria-pressed={selected===item.id} onClick={()=>select(item)}>{item.reference || item.title} · {item.location}</button>):<p>No matching locations.</p>}
        </div>
        {report&&<ReportCard report={report}/>}
      </div>}
    </div>
  </>;
}

