import { CircleCheck, MapPin, Send } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import logo from "../assets/civic-connect-logo.png";

const FEATURES: {
  title: string;
  icon: LucideIcon;
  iconColor: string;
  iconBg: string;
}[] = [
  {
    title: "Report Issues",
    icon: Send,
    iconColor: "#193B70",
    iconBg: "#E4EEF8",
  },
  {
    title: "Track Progress",
    icon: MapPin,
    iconColor: "#FF781E",
    iconBg: "#FCEFE5",
  },
  {
    title: "Verify & Reopen",
    icon: CircleCheck,
    iconColor: "#159319",
    iconBg: "#E4F1E2",
  },
];

export default function About() {
  return (
    <section id="about" className="scroll-mt-[83px] bg-[#F8FAFC] py-16 sm:py-[72px] lg:py-20">
      <div className="mx-auto max-w-[1380px] px-4 sm:px-6">
        {/* Section header */}
        <div className="mx-auto max-w-[820px] text-center">
          <div className="flex items-center justify-center gap-3">
            <span className="hidden h-px w-8 bg-[#193B70]/25 sm:block" />
            <span className="inline-flex items-center rounded-full bg-[#FFF1E8] px-4 py-1.5 text-[12px] font-semibold tracking-[0.08em] text-[#193B70] sm:text-[13px]">
              ABOUT CIVIC CONNECT
            </span>
            <span className="hidden h-px w-8 bg-[#193B70]/25 sm:block" />
          </div>

          <h2 className="mt-5 text-[32px] font-extrabold leading-[1.2] tracking-tight text-black sm:text-[40px] lg:text-[48px]">
            What is Civic Connect?
          </h2>

          <p className="mt-4 text-[16px] leading-[1.7] text-[#475569] sm:text-[18px]">
            A citizen-centric platform that makes civic issue reporting, tracking
            and resolution simple, transparent and accountable.
          </p>
        </div>

        {/* Two-column body */}
        <div className="mt-12 flex flex-col items-stretch gap-8 lg:mt-16 lg:flex-row lg:items-center lg:gap-[60px]">
          {/* Logo card */}
          <div className="mx-auto w-full max-w-[480px] shrink-0 lg:mx-0 lg:w-[40%] lg:max-w-none">
            <div className="flex aspect-square items-center justify-center rounded-[24px] border border-[#E5E7EB] bg-white p-8 shadow-[0_4px_24px_rgba(15,23,42,0.06)] sm:p-10">
              <img
                src={logo}
                alt="Civic Connect logo"
                className="h-full w-full object-contain"
              />
            </div>
          </div>

          {/* Introduction */}
          <div className="min-w-0 flex-1">
            <h3 className="text-[28px] font-extrabold leading-tight text-[#193B70] sm:text-[32px] lg:text-[36px]">
              Civic Connect
            </h3>
            <p className="mt-4 max-w-[640px] text-[16px] leading-[1.7] text-[#475569] sm:text-[18px]">
              Civic Connect is a grievance tracking platform that bridges the gap
              between citizens and local authorities. Report civic issues, track
              their progress, and support timely resolution through transparency
              and accountability.
            </p>

            <div className="mt-8 grid grid-cols-3 gap-2 sm:mt-10 sm:gap-4">
              {FEATURES.map(({ title, icon: Icon, iconColor, iconBg }) => (
                <div
                  key={title}
                  className="flex flex-col items-center rounded-2xl border border-[#E5E7EB] bg-white px-2 py-5 text-center sm:px-4 sm:py-6"
                >
                  <div
                    className="flex h-12 w-12 items-center justify-center rounded-xl sm:h-14 sm:w-14"
                    style={{ backgroundColor: iconBg }}
                  >
                    <Icon
                      className="h-6 w-6 sm:h-7 sm:w-7"
                      style={{ color: iconColor }}
                      strokeWidth={2}
                    />
                  </div>
                  <p className="mt-3 text-[12px] font-semibold leading-snug text-black sm:text-[14px] lg:text-[15px]">
                    {title}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
