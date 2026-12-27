import { Check } from "lucide-react";
import intro from "../assets/how-it-works-intro.png";
import phone01 from "../assets/how-it-works-phone-01.png";
import phone02 from "../assets/how-it-works-phone-02.png";
import phone03 from "../assets/how-it-works-phone-03.png";
import phone04 from "../assets/how-it-works-phone-04.png";
import phone05 from "../assets/how-it-works-phone-05.png";
import "./HowItWorks.css";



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

function StepContent({ active, step }: { active: number; step: Step }) {
  return (
    <div className="hiw-copy" data-step={active + 1}>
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
    <div className="hiw-preview" data-step={active + 1}>
      <span className="hiw-connector hiw-connector-left" aria-hidden="true" />
      <span className="hiw-connector hiw-connector-right" aria-hidden="true" />
      <img className="hiw-phone" src={step.phone} alt={step.alt} width={286} height={582} />
      <FloatingInfoCard side="left" text={step.cards[0]} success={false} />
      <FloatingInfoCard side="right" text={step.cards[1]} success={step === steps[lastStep]} />
    </div>
  );
}

export default function HowItWorks() {
  return (
    <section id="how-it-works" className="hiw" aria-labelledby="hiw-heading">
      <h2 id="hiw-heading" className="sr-only">How Civic Connect Works</h2>
      <img src={intro} width={1344} height={756} className="block h-auto w-full"
        alt="A 5-step citizen grievance workflow from capture to verified resolution" />
      {steps.map((step, index) => (
        <article className="hiw-stage" key={step.label}>
          <div className="hiw-canvas">
            <StepContent active={index} step={step} />
            <PhonePreview active={index} step={step} />
          </div>
        </article>
      ))}
    </section>
  );
}
