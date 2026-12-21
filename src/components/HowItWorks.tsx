import { useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { Check, Sun } from "lucide-react";
import phone01 from "../assets/how-it-works-phone-01.png";
import phone02 from "../assets/how-it-works-phone-02.png";
import phone03 from "../assets/how-it-works-phone-03.png";
import phone04 from "../assets/how-it-works-phone-04.png";
import phone05 from "../assets/how-it-works-phone-05.png";
import "./HowItWorks.css";

gsap.registerPlugin(ScrollTrigger);

const steps = [
  {
    heading: ["Photo Upload"],
    label: "Photo Upload",
    description: "Snap a clear photo of the civic issue on-site or upload an image from your gallery. Our system automatically captures location coordinates and timestamp to ensure verification.",
    features: ["Camera Capture", "Image Upload", "GPS Metadata"],
    cards: ["GPS Tagged", "Metadata Verified"],
    phone: phone01,
    alt: "Civic Connect photo upload with pothole evidence and GPS metadata",
  },
  {
    heading: ["Image Analysis"],
    label: "AI Analysis",
    description: "Our computer-vision engine scans your photo to identify the civic issue, suggest the right department category, and flag critical hazards before submission.",
    features: ["Auto-Categorization", "Demo Confidence: 96.4%", "Severity Triage"],
    cards: ["96.4% Example Confidence", "Auto-Severity Stamp"],
    phone: phone02,
    alt: "AI image analysis example showing a suspected pothole and severity estimate",
  },
  {
    heading: ["Duplication &", "Jurisdiction Check"],
    label: "Duplication Check",
    description: "The system checks for similar complaints reported near the selected location to help prevent duplicate submissions. It also verifies the geographical jurisdiction to identify the municipal authority responsible for the reported issue.",
    features: ["Duplicate Detection", "Geo-Fencing", "Zone Verification"],
    cards: ["0 Duplicates Found", "Zone 4 Verified"],
    phone: phone03,
    alt: "Duplicate and jurisdiction checks with a map and municipal zone confirmation",
  },
  {
    heading: ["Department", "Routing"],
    label: "Department Routing",
    description: "Based on the identified issue category and verified geographical jurisdiction, the system recommends the appropriate civic department responsible for handling the complaint, helping reports reach the correct authority.",
    features: ["Automated Routing", "Department Match", "SLA Assignment"],
    cards: ["PWD Assigned", "SLA: 48 Hours"],
    phone: phone04,
    alt: "Department routing example assigning a pothole report to Public Works",
  },
  {
    heading: ["Report", "Submission"],
    label: "Report Submission",
    description: "Review the complete complaint details, including the issue category, location, photo evidence and recommended department. Submit the report and receive a unique complaint ID to track its progress.",
    features: ["Case ID Generated", "Instant Routing", "Track Progress"],
    cards: ["ID: CL-26-1203", "Report Filed"],
    phone: phone05,
    alt: "Report submitted confirmation with case ID CL-26-1203 and assigned department",
  },
] as const;

type Step = (typeof steps)[number];
const number = (index: number) => String(index + 1).padStart(2, "0");
const lastStep = steps.length - 1;

function ProgressTimeline({ active, onSelect }: { active: number; onSelect: (index: number) => void }) {
  return (
    <div className="hiw-timeline" role="group" aria-label="How It Works steps">
      <div className="hiw-rail" aria-hidden="true">
        <div className="hiw-fill" />
        <Sun className="hiw-indicator" size={24} />
      </div>
      {steps.map(({ label }, index) => (
        <button
          key={label}
          type="button"
          aria-label={`Step ${number(index)}: ${label}`}
          aria-current={active === index ? "step" : undefined}
          data-complete={index < active}
          onClick={() => onSelect(index)}
          onKeyDown={(event) => {
            const next = { ArrowUp: index - 1, ArrowLeft: index - 1, ArrowDown: index + 1, ArrowRight: index + 1, Home: 0, End: lastStep }[event.key];
            if (next === undefined) return;
            event.preventDefault();
            const bounded = Math.max(0, Math.min(lastStep, next));
            event.currentTarget.parentElement?.querySelectorAll("button")[bounded]?.focus({ preventScroll: true });
            onSelect(bounded);
          }}
        >
          <span className="hiw-dot" aria-hidden="true">{index < active && <Check size={12} />}</span>
          <span className="hiw-digit">{number(index)}</span>
          {active === index && <span className="hiw-active-label" aria-hidden="true">{label}</span>}
        </button>
      ))}
    </div>
  );
}

function StepContent({ active, step }: { active: number; step: Step }) {
  return (
    <div className="hiw-copy hiw-enter" data-step={active + 1}>
      <p className="hiw-step">STEP {number(active)} / 05</p>
      <h3>
        {step.heading.map((line, index) => (
          <span key={line} className="hiw-heading-line">
            {index > 0 && " "}{line}{index === step.heading.length - 1 && <span className="hiw-period">.</span>}
          </span>
        ))}
      </h3>
      <p className="hiw-description">{step.description}</p>
      <ul className="hiw-features">
        {step.features.map((feature) => <li key={feature}>{feature}</li>)}
      </ul>
    </div>
  );
}

function FloatingInfoCard({ side, text, success }: { side: "left" | "right"; text: string; success: boolean }) {
  return (
    <div className={`hiw-callout hiw-callout-${side}`}>
      {success && <Check className="hiw-success" size={15} aria-hidden="true" />}
      {text}
    </div>
  );
}

function PhonePreview({ active, step }: { active: number; step: Step }) {
  return (
    <div className="hiw-preview hiw-enter" data-step={active + 1}>
      <span className="hiw-connector hiw-connector-left" aria-hidden="true" />
      <span className="hiw-connector hiw-connector-right" aria-hidden="true" />
      <img className="hiw-phone" src={step.phone} alt={step.alt} width={286} height={582} />
      <FloatingInfoCard side="left" text={step.cards[0]} success={false} />
      <FloatingInfoCard side="right" text={step.cards[1]} success={step === steps[lastStep]} />
    </div>
  );
}

export default function HowItWorks() {
  const track = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const trigger = useRef<ScrollTrigger | null>(null);
  const active = useRef(0);
  const [step, setStep] = useState(0);

  useLayoutEffect(() => {
    for (const { phone } of steps) {
      const image = new Image();
      image.src = phone;
      void image.decode().catch(() => {});
    }

    const layout = stage.current!;
    const media = gsap.matchMedia();
    media.add("(min-width: 768px) and (min-height: 630px) and (prefers-reduced-motion: no-preference)", () => {
      const progress = { value: 0 };
      const animation = gsap.to(progress, {
        value: 1,
        ease: "none",
        onUpdate() {
          const position = progress.value * steps.length;
          const next = Math.min(lastStep, Math.floor(position));
          const phase = position - next;
          const fadeIn = next === 0 ? 1 : phase / 0.15;
          const fadeOut = next === lastStep ? 1 : (1 - phase) / 0.15;
          const opacity = Math.min(1, fadeIn, fadeOut);
          layout.style.setProperty("--hiw-opacity", String(opacity));
          layout.style.setProperty("--hiw-offset", `${(fadeIn < fadeOut ? 1 : -1) * (1 - opacity) * 18}px`);
          layout.style.setProperty("--hiw-progress", String(Math.min(1, Math.max(0, (position - 0.5) / lastStep))));
          if (next !== active.current) {
            active.current = next;
            setStep(next);
          }
        },
        scrollTrigger: {
          trigger: track.current,
          start: "top 83px",
          end: () => "+=" + (track.current!.offsetHeight - layout.offsetHeight),
          scrub: 0.2,
          invalidateOnRefresh: true,
        },
      });
      trigger.current = animation.scrollTrigger ?? null;
      return () => {
        trigger.current = null;
        for (const property of ["--hiw-opacity", "--hiw-offset", "--hiw-progress"]) layout.style.removeProperty(property);
      };
    });
    return () => media.revert();
  }, []);

  function selectStep(next: number) {
    const scroll = trigger.current;
    if (scroll) {
      window.scrollTo({ top: scroll.start + (scroll.end - scroll.start) * ((next + 0.5) / steps.length), behavior: "smooth" });
    } else {
      active.current = next;
      setStep(next);
    }
  }

  return (
    <section id="how-it-works" className="hiw" aria-labelledby="hiw-heading">
      <div className="hiw-track" ref={track}>
        <div className="hiw-stage" ref={stage}>
          <div className="hiw-canvas">
            <h2 id="hiw-heading" className="sr-only">How It Works</h2>
            <ProgressTimeline active={step} onSelect={selectStep} />
            <StepContent key={step} active={step} step={steps[step]} />
            <PhonePreview key={steps[step].phone} active={step} step={steps[step]} />
          </div>
        </div>
      </div>
    </section>
  );
}
