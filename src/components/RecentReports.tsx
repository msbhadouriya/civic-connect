import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import road from "../assets/civic-report-1.png";
import lakefront from "../assets/civic-report-2.png";
import peerGate from "../assets/civic-report-3.png";
import promenade from "../assets/civic-report-4.png";
import drain from "../assets/civic-report-5.png";
import park from "../assets/civic-report-6.png";
import lamp from "../assets/civic-report-7.png";
import "./RecentReports.css";

type Report = {
  title: string;
  status: "IN PROGRESS" | "RESOLVED" | "PENDING";
  image: string;
  description?: string;
  caseId?: string;
};

const reports: Report[] = [
  { title: "Hamidia Road Pothole Repair", status: "IN PROGRESS", description: "Zone 3 · Patching in progress", caseId: "BH-0402", image: road },
  { title: "Lakefront Debris Cleared", status: "RESOLVED", description: "Zone 1 · Shoreline restored", caseId: "BH-0118", image: lakefront },
  { title: "Peer Gate Road Damage", status: "PENDING", description: "Zone 4 · Inspection scheduled", caseId: "BH-0704", image: peerGate },
  { title: "Promenade Lighting Fixed", status: "RESOLVED", description: "Zone 2 · LED lamps restored", caseId: "BH-0229", image: promenade },
  { title: "Hoshangabad Road Drain Cleared", status: "IN PROGRESS", description: "Zone 6 · De-silting underway", caseId: "BH-1105", image: drain },
  { title: "Shahpura Park Bench Repair", status: "PENDING", description: "Zone 5 · Maintenance dispatched", caseId: "BH-0914", image: park },
  { title: "MP Nagar Lamp Fixed", status: "RESOLVED", image: lamp },
];

function ReportCard({ report }: { report: Report }) {
  return (
    <li className="reports-card">
      <div className="reports-photo"><img src={report.image} alt="" draggable={false} width={180} height={221} /></div>
      <div className="reports-card-body">
        <span className="reports-status" data-status={report.status}>{report.status}</span>
        <h3>{report.title}</h3>
        {report.description && <p>{report.description}</p>}
        {report.caseId && <small>Case: {report.caseId}</small>}
      </div>
    </li>
  );
}

export default function RecentReports({ onViewReports }: { onViewReports?: () => void }) {
  const track = useRef<HTMLUListElement>(null);
  const motion = useRef({ frame: 0, target: 0, velocity: 0, remainder: 0, time: 0 });
  const drag = useRef<{ id: number; x: number; left: number; moved: boolean } | null>(null);
  const savedPosition = useRef(0);
  const [expanded, setExpanded] = useState(false);
  const [position, setPosition] = useState(0);
  const [points, setPoints] = useState([0]);
  const [visibleRatio, setVisibleRatio] = useState(1);
  const max = points[points.length - 1] ?? 0;
  const active = points.reduce((best, point, index) =>
    Math.abs(position - point) < Math.abs(position - points[best]) ? index : best, 0);

  function stopMotion() {
    const state = motion.current;
    cancelAnimationFrame(state.frame);
    Object.assign(state, { frame: 0, target: 0, velocity: 0, remainder: 0, time: 0 });
  }

  useEffect(() => {
    const list = track.current!;
    if (expanded) return;
    const measure = () => {
      const end = list.scrollWidth - list.clientWidth;
      const cards = Array.from(list.children) as HTMLElement[];
      const first = cards[0].offsetLeft;
      const stops = cards.map(card => card.offsetLeft - first).filter(offset => offset < end - 1);
      setPoints(end > 0 ? [...stops, end] : [0]);
      setVisibleRatio(list.clientWidth / list.scrollWidth);
      setPosition(list.scrollLeft);
    };
    list.scrollLeft = savedPosition.current;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    observer.observe(list.firstElementChild!);
    return () => {
      observer.disconnect();
      stopMotion();
    };
  }, [expanded]);

  function moveTo(left: number) {
    stopMotion();
    track.current?.scrollTo({
      left,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }

  function moveByCard(direction: number) {
    const next = direction > 0
      ? points.find(point => point > position + 2) ?? max
      : points.reduce((previous, point) => point < position - 2 ? point : previous, 0);
    moveTo(next);
  }

  function animate(time: number) {
    const list = track.current!;
    const state = motion.current;
    const elapsed = state.time ? Math.min(32, time - state.time) : 16;
    state.time = time;
    state.velocity += (state.target - state.velocity) * (1 - Math.exp(-elapsed / 125));
    const end = list.scrollWidth - list.clientWidth;
    if (Math.abs(state.velocity) < 1 || (state.velocity < 0 && list.scrollLeft <= 0) ||
      (state.velocity > 0 && list.scrollLeft >= end)) {
      stopMotion();
      return;
    }
    const desired = list.scrollLeft + state.remainder + state.velocity * elapsed / 1000;
    list.scrollLeft = desired;
    state.remainder = Math.max(0, Math.min(end, desired)) - list.scrollLeft;
    state.frame = requestAnimationFrame(animate);
  }

  function handlePointerMove(event: PointerEvent<HTMLUListElement>) {
    const list = event.currentTarget;
    const pointer = drag.current;
    if (pointer?.id === event.pointerId) {
      const offset = event.clientX - pointer.x;
      if (!pointer.moved && Math.abs(offset) > 4) {
        pointer.moved = true;
        list.setPointerCapture(pointer.id);
        list.dataset.dragging = "true";
      }
      if (pointer.moved) list.scrollLeft = pointer.left - offset;
      return;
    }
    if (expanded || event.pointerType !== "mouse" ||
      matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rect = list.getBoundingClientRect();
    const normalized = 2 * (event.clientX - rect.left) / rect.width - 1;
    const intensity = Math.max(0, (Math.abs(normalized) - 0.28) / 0.72);
    const state = motion.current;
    state.target = Math.sign(normalized) * intensity ** 1.6 * 620;
    if (state.target && !state.frame) state.frame = requestAnimationFrame(animate);
  }

  function finishDrag(event: PointerEvent<HTMLUListElement>) {
    if (drag.current?.id !== event.pointerId) return;
    drag.current = null;
    delete event.currentTarget.dataset.dragging;
  }

  function handleKey(event: KeyboardEvent<HTMLUListElement>) {
    switch (event.key) {
      case "ArrowLeft": moveByCard(-1); break;
      case "ArrowRight": moveByCard(1); break;
      case "Home": moveTo(0); break;
      case "End": moveTo(max); break;
      default: return;
    }
    event.preventDefault();
  }

  return (
    <section id="recent-reports" className="reports" aria-labelledby="reports-title">
      <div className="reports-inner">
        <div className="reports-header">
          <div>
            <h2 id="reports-title">Report Issues in <em>Seconds.</em> Watch Your City <em>Respond.</em></h2>
          </div>
          <div className="reports-controls">
            {!expanded && <div className="reports-arrows">
              <button type="button" aria-label="Previous reports" disabled={position <= 1} onClick={() => moveByCard(-1)}><ChevronLeft size={20} /></button>
              <button type="button" aria-label="Next reports" disabled={position >= max - 1} onClick={() => moveByCard(1)}><ChevronRight size={20} /></button>
            </div>}
            <button className="reports-all" type="button" aria-expanded={onViewReports?undefined:expanded} aria-controls={onViewReports?undefined:"reports-track"} onClick={() => {
              if (onViewReports) { onViewReports(); return; }
              if (!expanded) savedPosition.current = position;
              setExpanded(!expanded);
            }}>{expanded ? "Back to Gallery" : "View All Reports"} <ArrowRight size={17} aria-hidden="true" /></button>
          </div>
        </div>
        <div className="reports-gallery" data-more={!expanded && position < max - 1}>
          <ul
            id="reports-track"
            className="reports-track"
            ref={track}
            data-expanded={expanded}
            tabIndex={expanded ? undefined : 0}
            aria-label="Recent civic reports"
            onScroll={event => setPosition(event.currentTarget.scrollLeft)}
            onWheel={stopMotion}
            onKeyDown={expanded ? undefined : handleKey}
            onPointerMove={handlePointerMove}
            onPointerLeave={event => {
              stopMotion();
              if (!drag.current?.moved) finishDrag(event);
            }}
            onPointerDown={event => {
              if (expanded || event.pointerType !== "mouse" || event.button !== 0) return;
              stopMotion();
              drag.current = { id: event.pointerId, x: event.clientX, left: event.currentTarget.scrollLeft, moved: false };
            }}
            onPointerUp={finishDrag}
            onPointerCancel={finishDrag}
            onLostPointerCapture={finishDrag}
          >
            {reports.map(report => <ReportCard key={report.title} report={report} />)}
          </ul>
        </div>
        {!expanded && max > 0 && <>
          <input className="reports-progress" type="range" min={0} max={max} step="any" value={Math.min(position, max)}
            aria-label="Gallery scroll position" style={{ "--reports-thumb": `${Math.max(8, visibleRatio * 30)}%` } as React.CSSProperties}
            onChange={event => {
              stopMotion();
              track.current!.scrollLeft = Number(event.target.value);
            }} />
          <div className="reports-dots" role="group" aria-label="Gallery positions">
            {points.map((point, index) => (
              <button key={point} type="button" aria-label={`Go to gallery position ${index + 1}`} aria-current={active === index ? "true" : undefined} onClick={() => moveTo(point)} />
            ))}
          </div>
        </>}
      </div>
    </section>
  );
}

