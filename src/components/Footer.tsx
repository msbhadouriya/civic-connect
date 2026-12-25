import { BadgeCheck, Bird, Info, Mail, MapPin, Phone } from "lucide-react";
import emblem from "../assets/civic-connect-emblem.png";
import cityscape from "../assets/report-issues-intro.png";
import type { CSSProperties } from "react";
import "./Footer.css";

const quickLinks = [
  { label: "Home", href: "#top" },
  { label: "About", href: "#about" },
  { label: "How It Works", href: "#how-it-works" },
  { label: "Snapshots" },
  { label: "Daily News" },
];

const platformLinks = [
  { label: "File Complaint", href: "#/citizen/report" },
  { label: "My Complaints", href: "#/citizen/explore/mine" },
  { label: "Admin Panel" },
  { label: "Rewards" },
  { label: "Reports", href: "#recent-reports" },
];

function FooterLinks({ title, links }: { title: string; links: { label: string; href?: string }[] }) {
  return (
    <div>
      <h2>{title}</h2>
      <ul className="footer-list">
        {links.map(({ label, href }) => (
          <li key={label}>{href ? <a href={href}>{label}</a> : <span>{label}</span>}</li>
        ))}
      </ul>
    </div>
  );
}

export default function Footer() {
  return (
    <footer id="site-footer" className="civic-footer" style={{ "--footer-cityscape": `url("${cityscape}")` } as CSSProperties}>
      <div className="footer-grid">
        <div>
          <a className="footer-brand" href="#top">
            <img src={emblem} width={76} height={76} alt="" />
            <span><strong>Civic Connect</strong><span>Citizen Grievance Tracking Platform</span></span>
          </a>
          <p className="footer-description">
            An AI-powered journey from citizen reporting to verified resolution. Empowering Bhopal's citizens to report issues, track progress, and demand accountability.
          </p>
          <div className="footer-icons" aria-hidden="true">
            <Bird /><Mail /><Info /><BadgeCheck />
          </div>
        </div>
        <FooterLinks title="Quick Links" links={quickLinks} />
        <FooterLinks title="Platform" links={platformLinks} />
        <div>
          <h2>Contact</h2>
          <ul className="footer-list footer-contact">
            <li><Phone aria-hidden="true" /><span>Helpline: 1800-XXX-XXXX</span></li>
            <li><Mail aria-hidden="true" /><span>support@civicconnect.gov.in</span></li>
            <li><MapPin aria-hidden="true" /><span>Civic Authority Office<br />Bhopal, Madhya Pradesh</span></li>
          </ul>
        </div>
      </div>
      <ul className="footer-policies">
        {["Privacy Policy", "Terms of Use", "Disclaimer", "Accessibility"].map(label => <li key={label}>{label}</li>)}
      </ul>
    </footer>
  );
}
