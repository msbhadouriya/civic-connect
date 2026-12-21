import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { EmptyState, FilterBar, PageHeader, SearchInput, SectionCard, SelectField, StatusBadge } from "./components";
import { previewLink, priorities, statuses } from "./contracts";
import { categories, complaints } from "./demo";

const bounds: L.LatLngBoundsExpression = [[0, 0], [120, 160]];
const mapColors: Record<string, string> = {
  submitted: "#345984", pending: "#ad590f", in_progress: "#2877b3", resolved: "#238055", reopened: "#735893", rejected: "#b23f46",
};
export default function IssueMap() {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map>(null);
  const layer = useRef<L.LayerGroup>(null);
  const [available, setAvailable] = useState(true), [selected, select] = useState("");
  const [query, setQuery] = useState(""), [category, setCategory] = useState("");
  const [status, setStatus] = useState(""), [priority, setPriority] = useState("");
  const rows = complaints.filter(c => (!category || c.category === category) && (!status || c.status === status) &&
    (!priority || c.priority === priority) && (c.location + " " + c.title).toLowerCase().includes(query.trim().toLowerCase()));
  const current = rows.find(c => c.id === selected);
  useEffect(() => {
    if (!container.current) return;
    let instance: L.Map | undefined;
    let resize: ResizeObserver | undefined;
    try {
      instance = L.map(container.current, { crs: L.CRS.Simple, minZoom: -3, maxZoom: 3, scrollWheelZoom: false });
      map.current = instance;
      instance.fitBounds(bounds);
      instance.attributionControl.setPrefix(false);
      instance.attributionControl.addAttribution("Civic Connect synthetic schematic");
      L.rectangle(bounds, { color: "#bbc6d6", fillColor: "#edf2f8", fillOpacity: 1, weight: 1, interactive: false }).addTo(instance);
      for (const offset of [25, 55, 85, 115, 145]) {
        L.polyline([[0, offset], [120, offset]], { color: "#fff", weight: 2, interactive: false }).addTo(instance);
      }
      for (const offset of [20, 50, 80, 110]) {
        L.polyline([[offset, 0], [offset, 160]], { color: "#fff", weight: 2, interactive: false }).addTo(instance);
      }
      layer.current = L.layerGroup().addTo(instance);
      resize = new ResizeObserver(() => { instance?.invalidateSize(); instance?.fitBounds(bounds); });
      resize.observe(container.current);
    } catch { setAvailable(false); }
    return () => { resize?.disconnect(); instance?.remove(); map.current = null; layer.current = null; };
  }, []);
  useEffect(() => {
    const markers = layer.current;
    markers?.clearLayers();
    if (!markers) return;
    for (const c of rows) {
      const marker = L.circleMarker(c.point, { radius: c.id === selected ? 9 : 6, color: "white",
        weight: 2, fillColor: mapColors[c.status], fillOpacity: 1 });
      const label = document.createElement("span"); label.textContent = c.title;
      marker.bindTooltip(label).on("click", () => select(c.id)).addTo(markers);
    }
  }, [rows, selected]);
  return <>
    <PageHeader title="Issue Map" description="Explore the illustrative locations and status of synthetic complaints."/>
    <SectionCard title="Location filters">
      <FilterBar><SearchInput value={query} onChange={setQuery} label="Search locations" placeholder="District or complaint title"/>
        <SelectField label="Category" value={category} onChange={setCategory} options={categories.map(c => [c, c])} empty="All categories"/>
        <SelectField label="Status" value={status} onChange={setStatus} options={Object.entries(statuses)} empty="All statuses"/>
        <SelectField label="Priority" value={priority} onChange={setPriority} options={Object.entries(priorities)} empty="All priorities"/></FilterBar>
    </SectionCard>
    <div className="ad-grid ad-charts">
      <SectionCard title="Sample district map">
        <div className="ad-map" ref={container} role="region" aria-label="Interactive synthetic issue map" hidden={!available}/>
        {!available && <p role="status">Map unavailable. The issue list is still available.</p>}
        <ul className="ad-legend ad-maplegend">{Object.entries(statuses).map(([key, label]) => <li key={key}>
          <i style={{ background: mapColors[key] }} aria-hidden="true"/><span>{label}</span></li>)}</ul>
      </SectionCard>
      <SectionCard title="Sample locations" description={rows.length + " matching reports"}>
        {!rows.length ? <EmptyState /> : <ul className="ad-maplist">{rows.map(c => <li key={c.id}><button aria-pressed={selected === c.id}
          onClick={() => { select(c.id); map.current?.panTo(c.point); }}><strong>{c.title}</strong><small>{c.location}</small></button></li>)}</ul>}
        {current && <div className="ad-lineitem"><a className="ad-link" href={previewLink("/complaints/" + current.id)}>{current.id} details</a><StatusBadge value={current.status}/></div>}
      </SectionCard>
    </div>
  </>;
}
