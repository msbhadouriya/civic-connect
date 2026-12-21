import { CircleAlert, CircleCheck, Clock, FileText } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export interface ComplaintStats {
  filed: number;
  resolved: number;
  inProgress: number;
  pending: number;
}

// Temporary frontend data — replace with a backend response later.
const DEFAULT_STATS: ComplaintStats = {
  filed: 50,
  resolved: 37,
  inProgress: 7,
  pending: 6,
};

interface StatConfig {
  key: keyof ComplaintStats;
  label: string;
  icon: LucideIcon;
  iconColor: string;
  iconBg: string;
}

const STAT_CONFIG: StatConfig[] = [
  {
    key: "filed",
    label: "Complaints Filed",
    icon: FileText,
    iconColor: "#193B70",
    iconBg: "#E6E9EE",
  },
  {
    key: "resolved",
    label: "Complaints Resolved",
    icon: CircleCheck,
    iconColor: "#159319",
    iconBg: "#E4F1E2",
  },
  {
    key: "inProgress",
    label: "In Progress",
    icon: Clock,
    iconColor: "#FF781E",
    iconBg: "#FCEFE5",
  },
  {
    key: "pending",
    label: "Pending Review",
    icon: CircleAlert,
    iconColor: "#ED2024",
    iconBg: "#FBE6E7",
  },
];

interface StatCardProps {
  icon: LucideIcon;
  iconColor: string;
  iconBg: string;
  value: number;
  label: string;
}

function StatCard({ icon: Icon, iconColor, iconBg, value, label }: StatCardProps) {
  return (
    <div className="flex min-h-[176px] flex-col items-center justify-center rounded-[20px] border border-[#E0E3E8] bg-white px-3 text-center shadow-[0_4px_20px_rgba(15,23,42,0.06)] sm:h-[210px] xl:h-[246px]">
      <div
        className="flex h-[52px] w-[52px] items-center justify-center rounded-full sm:h-[70px] sm:w-[70px]"
        style={{ backgroundColor: iconBg }}
      >
        <Icon
          className="h-6 w-6 sm:h-8 sm:w-8"
          style={{ color: iconColor }}
          strokeWidth={2}
        />
      </div>
      <div className="mt-3 text-[34px] font-extrabold leading-none text-[#193B70] sm:mt-5 sm:text-[42px] xl:text-[48px]">
        {value}
      </div>
      <div className="mt-2 text-[11px] font-semibold uppercase leading-snug tracking-[1px] text-[#64748B] sm:mt-[10px] sm:text-sm xl:text-base">
        {label}
      </div>
    </div>
  );
}

export default function Statistics({ stats = DEFAULT_STATS }: { stats?: ComplaintStats }) {
  return (
    <section className="w-full bg-white py-10 sm:py-[64px]">
      <div className="mx-auto max-w-[1380px] px-4 sm:px-6">
        <div className="mx-auto grid max-w-[1370px] grid-cols-2 gap-3 sm:gap-6 xl:grid-cols-4 xl:gap-[30px]">
          {STAT_CONFIG.map(({ key, ...config }) => (
            <StatCard key={key} value={stats[key]} {...config} />
          ))}
        </div>
      </div>
    </section>
  );
}
