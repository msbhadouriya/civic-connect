import road from "../assets/civic-report-1.png";
import lake from "../assets/civic-report-2.png";
import light from "../assets/civic-report-4.png";

export const statuses = ["Submitted", "Pending", "In Progress", "Resolved", "Reopened", "Rejected"] as const;
export type Status = typeof statuses[number];
export const departments = { Roads: "Public Works Department", Sanitation: "Solid Waste Management", Streetlights: "Electrical Department", Drainage: "Drainage Department", Water: "Water Supply Department" };
export type Category = keyof typeof departments;
export const categories = Object.keys(departments) as Category[];
export type Coordinates = [number, number];
export const bhopal: Coordinates = [23.2599, 77.4126];
export const jurisdiction = "Bhopal Municipal Corporation (demo)";
export type Profile = { name: string; email: string; mobile: string; address: string; location: string; notifications: boolean };
export type Update = { status: Status; at: string; description: string };
export type Complaint = {
  verification?: string;
  id: string; reference?: string; public?: boolean; title: string; category: string; status: Status; description: string;
  photo: string; location: string; coordinates?: Coordinates; created: string;
  department: string; priority: "Low" | "Medium" | "High" | "Critical" | "Unavailable"; owner?: string;
  history: Update[]; supporters?: string[]; feedback?: string;
};
export type Notice = { id: string; owner: string; complaintId: string; detail: string; created: string; read: boolean };
type Store = { complaints: Complaint[]; notices: Notice[] };
const KEY = "civic-connect.demo.v1";
const demoId = "citizen@example.com";
const sampleReports: Complaint[] = [
  {id:"BH-0402",title:"Hamidia Road Pothole Repair",category:"Roads",status:"In Progress",description:"Potholes near the junction need patching.",photo:road,location:"Hamidia Road, Bhopal",coordinates:[23.263,77.403],created:"2026-11-28T10:00:00Z",department:departments.Roads,priority:"High",owner:demoId,history:[]},
  {id:"BH-0118",title:"Lakefront Debris Cleared",category:"Sanitation",status:"Resolved",description:"Debris collected along the lakefront.",photo:lake,location:"Upper Lake, Bhopal",coordinates:[23.248,77.388],created:"2026-11-25T10:00:00Z",department:departments.Sanitation,priority:"Medium",owner:demoId,history:[]},
  {id:"BH-0229",title:"Promenade Lighting",category:"Streetlights",status:"Pending",description:"Several lamps need inspection.",photo:light,location:"VIP Road, Bhopal",coordinates:[23.262,77.391],created:"2026-11-27T10:00:00Z",department:departments.Streetlights,priority:"Medium",history:[]},
];
const seeds = sampleReports.map((report): Complaint => {

  return {...report, history:[{status:"Submitted",at:report.created,description:"Example report created."},{status:report.status,at:report.created,description:"Sample department update."}]};
});

function initial(): Store {
  return {complaints:seeds,notices:seeds.filter(c=>c.owner).map(c=>({id:c.id,owner:demoId,complaintId:c.id,detail:c.title + " is " + c.status.toLowerCase() + ".",created:c.created,read:false}))};
}

let memory: Store;
function load(): Store {
  if (memory) return memory;
  try {
    const stored = localStorage.getItem(KEY);
    if (stored) return memory = JSON.parse(stored) as Store;
  } catch { /* The demo can still work in memory when storage is restricted. */ }
  return memory = initial();
}
let persisted = true;
function save(next: Store) {
  memory = next;
  try { localStorage.setItem(KEY,JSON.stringify(next)); persisted = true; }
  catch { persisted = false; }
}
function announce() { window.dispatchEvent(new Event("civic-demo-change")); }
export function requestLocation(onSuccess: (coordinates: Coordinates) => void, onError: (message: string) => void) {
  if (!navigator.geolocation) { onError("Location access is unavailable on this device."); return; }
  navigator.geolocation.getCurrentPosition(({coords})=>onSuccess([coords.latitude,coords.longitude]),()=>onError("Location couldn’t be detected. Check browser permissions or enter it manually."),{timeout:8000});
}

function notice(owner: string, complaintId: string, detail: string): Notice {
  return {id:crypto.randomUUID(),owner,complaintId,detail,created:new Date().toISOString(),read:false};
}

export const mock = {
  data: load,
  persisted: () => persisted,
  async analyze(description: string) {
    await new Promise(resolve=>setTimeout(resolve,550));
    const input=description.toLowerCase();
    const category: Category = /lamp|light/.test(input) ? "Streetlights" : /drain|sewer/.test(input) ? "Drainage" : /garbage|debris|waste/.test(input) ? "Sanitation" : /water|leak/.test(input) ? "Water" : "Roads";
    const priority: Complaint["priority"] = /danger|flood|accident/.test(input) ? "High" : "Medium";
    return {category, priority};
  },
  submit(owner: string, draft: Omit<Complaint,"id"|"status"|"history"|"owner">) {
    const data=load();
    const id="CC-"+crypto.randomUUID().slice(0,8).toUpperCase();
    const report: Complaint={...draft,id,owner,status:"Submitted",history:[{status:"Submitted",at:new Date().toISOString(),description:"Saved to this browser as a prototype report."}]};
    save({...data,complaints:[report,...data.complaints],notices:[notice(owner,id,"Your demo report was submitted."),...data.notices]});
    announce();
    return id;
  },
  update(owner:string,id:string,action:"support"|"reopen"|"feedback", feedback?:string) {
    const data=load();
    const report=data.complaints.find(item=>item.id===id);
    if (!report || (action !== "support" && report.owner !== owner) || (action === "reopen" && report.status !== "Resolved")) return;
    const next={...report};
    if(action==="support") next.supporters=[...new Set([...(report.supporters ?? []),owner])];
    if(action==="feedback") next.feedback=feedback;
    if(action==="reopen") {
      next.status="Reopened";
      next.history=[...report.history,{status:"Reopened",at:new Date().toISOString(),description:"Citizen requested another review."}];
    }
    save({...data,complaints:data.complaints.map(item=>item.id===id?next:item),
      notices:action==="reopen"?[notice(owner,id,"Your complaint was reopened in the demo."),...data.notices]:data.notices});
    announce();
  },
  read(owner:string,id?:string) {
    const data=load();
    save({...data,notices:data.notices.map(item=>item.owner===owner&&(!id||item.id===id)?{...item,read:true}:item)});
    announce();
  },
};
export const complaintUrl = (id: string) => "#/citizen/complaints/" + encodeURIComponent(id);
export const formatDate = (date: string) => new Date(date).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short"});


