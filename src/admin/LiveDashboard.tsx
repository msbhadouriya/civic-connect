import { useState } from "react";
import { ArrowRight, CheckCircle2, ClipboardList, Clock3, BriefcaseBusiness } from "lucide-react";
import {PageHeader, SectionCard} from "./components";
import {shortDate,statuses} from "./contracts";
import type {Summary} from "./LiveAdminPreview";

const colors=["#315fb4","#8a570f","#525356","#08765c","#8244ba","#bb4141"];
const day=86400000;
const ist=19800000;
const dateLabel=(n:number)=>new Date(n*day).toLocaleDateString("en-GB",{day:"numeric",month:"short",timeZone:"UTC"});
function rank(rows:Summary[],field:"location"|"category"){
  const totals=new Map<string,number>();
  for(const row of rows){
    const key=row[field];
    if(key)totals.set(key,(totals.get(key)??0)+1);
  }
  return [...totals].sort((a,b)=>b[1]-a[1]);
}
function Chart({rows,start,days,bars=false}:{rows:Summary[];start:number;days:number;bars?:boolean}){
  const size=Math.min(days,bars?6:10);
  const bins=Array.from({length:size},(_,i)=>({label:dateLabel(start+Math.ceil(i*days/size)),total:0,resolved:0}));
  for(const row of rows){
    const bin=bins[Math.floor((Math.floor((Date.parse(row.submitted_at)+ist)/day)-start)*size/days)];
    bin.total++;
    if(row.status==="resolved")bin.resolved++;
  }
  const max=Math.max(1,Math.ceil(Math.max(...bins.map(b=>b.total))/4));
  const x=(i:number)=>32+(i+.5)*438/size;
  const y=(v:number)=>168-36*v/max;
  return <svg className="ad-trend" viewBox="0 0 480 198" role="img" aria-label={bins.map(b=>b.label+" · "+b.total+" reports, "+b.resolved+" resolved").join(", ")}>
    <defs><linearGradient id="cc-area" x2="0" y2="1"><stop stopColor="#525356" stopOpacity=".16"/><stop offset="1" stopColor="#525356" stopOpacity="0"/></linearGradient></defs>
    {[0,1,2,3,4].map(i=><g key={i}><path d={"M18 "+y(i*max)+"H470"} stroke="var(--ad-border)"/><text x={0} y={y(i*max)+3}>{i*max}</text></g>)}
    {(["total","resolved"] as const).map((key,k)=>{
      const line=bins.map((b,i)=>{
        if(!i)return "M"+x(i)+" "+y(b[key]);
        const mid=(x(i)+x(i-1))/2;
        return " C"+[mid,y(bins[i-1][key]),mid,y(b[key]),x(i),y(b[key])].join(" ");
      }).join("");
      return <g key={key} fill={colors[k+2]}>
        {!bars&&<>{!k&&<path d={line+" V168 H"+x(0)+"Z"} fill="url(#cc-area)"/>}<path d={line} stroke={colors[k+2]} strokeWidth="2.6" fill="none"/></>}
        {bins.map((b,i)=><g key={i}><title>{b.label} · {b.total} reports · {b.resolved} resolved</title>
          {bars?<rect x={x(i)-18+20*k} y={y(b[key])} width={16} height={168-y(b[key])} rx={4}/>:<circle cx={x(i)} cy={y(b[key])} r={4}/>}
          {!k&&(bars||i%3===0)&&<text textAnchor="middle" x={x(i)} y={191}>{b.label}</text>}
        </g>)}
      </g>
    })}
  </svg>
}
export default function LiveDashboard({rows,locating,open,filter}:{rows:Summary[];locating:boolean;open:(row:Summary)=>void;filter:(key:string,start:number)=>void}){
  const [range,setRange]=useState("30D");
  const today=Math.floor((Date.now()+ist)/day);
  const days=range==="YTD"?today-Math.floor(Date.UTC(new Date(today*day).getUTCFullYear(),0,1)/day)+1:parseInt(range);
  const start=today-days+1;
  const cohort=(from:number)=>rows.filter(r=>{const d=Math.floor((Date.parse(r.submitted_at)+ist)/day);return d>=from&&d<from+days});
  const period=cohort(start),prior=cohort(start-days);
  const areas=rank(period,"location"),categories=rank(period,"category");
  const metrics=[["","Total complaints",ClipboardList],["pending","Under review",Clock3],["in_progress","In progress",BriefcaseBusiness],["resolved","Resolved",CheckCircle2]] as const;
  return <>
    <PageHeader title="Dashboard" description="Bhopal · Municipal operations overview" actions={<div className="live-tabs">{["7D","30D","90D","YTD"].map(r=><button key={r} aria-pressed={r===range} onClick={()=>setRange(r)}>{r}</button>)}</div>}/>
    <div className="ad-kpis">{metrics.map(([key,label,Icon],i)=>{
      const count=(list:Summary[])=>list.filter(r=>!key||r.status===key).length;
      const value=count(period),prev=count(prior),change=prev?Math.round(100*(value-prev)/prev):0;
      const share=Math.round(100*value/((key?period:rows).length||1));
      return <a key={label} className="ad-card ad-stat" href="#/admin/complaints" onClick={()=>filter(key,start*day-ist)}>
        <div className="live-line"><i style={{color:colors[i]}}><Icon size={15}/></i>{label}<small title="Compared with the preceding period">{prev?(change>0?"+":"")+change+"%":value?"New":"—"}</small></div>
        <strong>{value}</strong><p>{share}% of {key?"period volume":"all records"}</p><progress value={share} max={100} aria-label={label}/>
      </a>
    })}</div>
    <div className="live-duo">{["Complaint trends","Resolution by period"].map((title,i)=><SectionCard key={title} title={title} description={"Grouped by submission date · "+range} actions={<small className="live-key">■ Reports　<span>■ Resolved</span></small>}>
      <Chart rows={period} start={start} days={days} bars={!!i}/>
    </SectionCard>)}</div>
    <div className="live-trio">
      <SectionCard title="Top hotspots" description="Reports by locality">
        {areas.slice(0,5).map(([area,n],i)=><a href="#/admin/map" key={area} className="live-meter"><span>{area}<small>BPL · #{String(i+1).padStart(2,"0")}</small></span><progress value={n} max={areas[0][1]}/><strong>{n}</strong></a>)}
        {locating?"Loading locations…":!areas.length?"No saved locations in this period.":null}
      </SectionCard>
      <SectionCard title="Latest activity" actions={<a href="#/admin/complaints" aria-label="All complaints"><ArrowRight size={16}/></a>}>
        {period.slice(0,5).map(r=><button className="live-feed" key={r.reference} onClick={()=>open(r)}><i style={{color:colors[Math.max(0,metrics.findIndex(([s])=>s===r.status))]}}><ClipboardList size={15}/></i><span>{r.title}<small>{shortDate(r.submitted_at)} · {statuses[r.status]}</small></span><code>{r.reference}</code></button>)}
        {!period.length&&"No reports in this period."}
      </SectionCard>
      <SectionCard title="Categories" description="Share of complaints">
        <div className="live-stack">{categories.map(([key,n],i)=><span key={key} title={key} style={{flex:n,background:colors[i%colors.length]}}/>)}</div>
        <div className="live-legend">{categories.map(([key,n],i)=><div key={key}><span style={{color:colors[i%colors.length]}}>■ </span>{key}<br/><code>{n}</code>　{Math.round(100*n/period.length)}%</div>)}</div>
        {!period.length&&"No categories in this period."}
      </SectionCard>
    </div>
  </>
}
