import {useEffect,useRef,useState} from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type {Summary} from "./LiveAdminPreview";
import {StatusBadge,SectionCard} from "./components";

export default function LiveIssueMap({rows,open,locating}:{rows:Summary[];open:(row:Summary)=>void;locating:boolean}){
  const [area,setArea]=useState("");
  const [tileError,setTileError]=useState(false);
  const node=useRef<HTMLDivElement>(null);
  const instance=useRef<L.Map|null>(null);
  const areas=new Map<string,Summary[]>();
  for(const row of rows){
    const key=row.location||row.reference;
    if(!areas.has(key))areas.set(key,[]);
    areas.get(key)!.push(row);
  }
  const active=areas.has(area)?area:"";
  const visible=areas.get(active)??rows;
  const points=[...areas].flatMap(([key,group])=>{
    const valid=group.filter(r=>Number.isFinite(r.lat)&&Number.isFinite(r.lng));
    if(!valid.length)return [];
    return [{key,n:group.length,lat:valid.reduce((s,r)=>s+r.lat!,0)/valid.length,lng:valid.reduce((s,r)=>s+r.lng!,0)/valid.length}];
  });
  const coords=JSON.stringify(points);
  function fit(){
    const map=instance.current;
    if(!map)return;
    const locations=points.filter(p=>!active||active===p.key);
    if(locations.length)map.fitBounds(locations.map(p=>[p.lat,p.lng] as L.LatLngTuple),{padding:[40,40],maxZoom:16,animate:false});
    else map.setView([23.2599,77.4126],12);
  }
  useEffect(()=>{
    const map=L.map(node.current!,{scrollWheelZoom:false}).setView([23.2599,77.4126],12);
    instance.current=map;
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{
      attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',maxZoom:18
    }).on("tileerror",()=>setTileError(true)).addTo(map);
    const observer=new ResizeObserver(()=>map.invalidateSize());
    observer.observe(node.current!);
    return ()=>{observer.disconnect();map.remove();instance.current=null};
  },[]);
  useEffect(()=>{
    const layer=L.layerGroup().addTo(instance.current!);
    for(const p of points){
      const size=24+Math.min(28,p.n*3);
      const label=document.createElement("span");
      label.textContent=p.key+" · "+p.n;
      L.marker([p.lat,p.lng],{icon:L.divIcon({className:"live-pin"+(active===p.key?" chosen":""),html:String(p.n),iconSize:[size,size]}),title:p.key})
        .on("click",()=>setArea(p.key)).bindTooltip(label).addTo(layer);
    }
    fit();
    return ()=>{layer.remove()};
  },[coords,active]);
  return <div className="live-map">
    <SectionCard title="Locality hotspots" actions={<button className="ad-button ad-secondary" onClick={()=>{setArea("");if(!active)fit()}}>Show all</button>}>
      <div ref={node} className="live-tiles"/>
      <p role="status">{tileError?"Map tiles unavailable. ":""}{locating?"Loading locations…":points.some(p=>!active||active===p.key)?"Select a circle to filter reports by location.":"No saved coordinates available."}</p>
    </SectionCard>
    <SectionCard title="Complaints by location">
      <select aria-label="Locality" value={active} onChange={e=>setArea(e.target.value)}><option value="">All areas</option>{[...areas.keys()].sort().map(a=><option key={a}>{a}</option>)}</select>
      <div className="live-roll">{visible.map(row=><button className="live-ticket" key={row.reference} onClick={()=>open(row)}>
        <span><code>{row.reference}</code><StatusBadge value={row.status}/></span><strong>{row.title}</strong><small>{row.location}</small></button>)}
        {!visible.length&&"No matching complaints."}</div>
    </SectionCard>
  </div>
}
