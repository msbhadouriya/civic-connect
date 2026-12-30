import { useEffect, useRef, useState } from "react";
import { Bell, ChevronDown, Menu, X } from "lucide-react";
import emblem from "../assets/civic-connect-emblem.png";
import { Avatar } from "../citizen/Avatar";
import { cn } from "../utils/cn";

const exploreDestination = "#/citizen/explore/mine";
const links = [
  ["Home", "#/home"],
  ["About", "#about"],
  ["Explore Issues", exploreDestination],
  ["Maps", "#/citizen/map"],
] as const;

export default function Header({ route, name, avatar, unread }: {
  route: string; name?: string; avatar?: string; unread: number;
}) {
  const [open, setOpen] = useState(false);
  const bell = useRef<SVGSVGElement>(null);
  const badge = useRef<HTMLSpanElement>(null);
  const previousUnread = useRef(0);
  useEffect(() => {
    const count = name ? unread : 0;
    const increased = count > previousUnread.current;
    previousUnread.current = count;
    if (!increased || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const swing = bell.current?.animate(
      [0, -14, 12, -8, 5, 0].map(angle => ({ transform: `rotate(${angle}deg)` })),
      { duration: 620, easing: "ease-out" },
    );
    const pulse = badge.current?.animate(
      [{ transform: "scale(1)" }, { transform: "scale(1.2)" }, { transform: "scale(1)" }],
      { duration: 480, easing: "ease-out" },
    );
    return () => { swing?.cancel(); pulse?.cancel(); };
  }, [name, unread]);

  const firstName = name?.trim().split(/\s+/)[0].split("@")[0].toUpperCase();
  const active = route === "about" ? "#about" : route.startsWith("/citizen/explore") ? exploreDestination :
    route.startsWith("/citizen/") ? "#" + route : "#/home";
  function navigation(mobile: boolean) {
    return links.map(([label, href]) => <a key={href} href={href} onClick={() => {
      setOpen(false);
      if (href === "#/home" && location.hash === href) window.scrollTo({ top: 0, behavior: "smooth" });
    }} aria-current={active === href ? "page" : undefined}
      className={cn("civic-link rounded-xl text-base font-semibold transition-colors", mobile ? "px-4 py-3" : "px-5 py-3",
        active === href ? "bg-[#fff5ee] text-[#d84b04]" : "text-[#374151] hover:text-[#1E3A6E]")}>{label}</a>);
  }
  return <header className="civic-header sticky top-0 z-50 w-full bg-white">
    <div className="civic-bar mx-auto flex min-h-[76px] max-w-[1640px] xl:min-h-[102px] items-center justify-between gap-2 px-4 sm:px-6 xl:px-8">
      <a href="#/home" className="flex min-w-0 items-center gap-2 sm:gap-4">
        <img src={emblem} alt="" className="h-[45px] w-[40px] shrink-0 object-contain sm:h-[48px] sm:w-[48px]" />
        <span className="flex min-w-0 flex-col">
          <span className="civic-wordmark text-[17px] font-extrabold leading-[1.1] tracking-tight text-[#0c305f] sm:text-[28px]">Civic Connect</span>
          <span className="mt-1 hidden text-xs leading-tight text-gray-500 min-[600px]:block sm:text-sm">Citizen Grievance Tracking Platform</span>
        </span>
      </a>
      <nav className="hidden items-center gap-2 xl:flex" aria-label="Main navigation">{navigation(false)}</nav>
      <div className="flex shrink-0 items-center gap-1 text-[#1E3A6E] sm:gap-4">
        {name ? <><a className="relative flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 hover:bg-slate-50 motion-safe:transition-transform motion-safe:active:scale-[.97] sm:h-[52px] sm:w-[52px]"
          href="#/citizen/notifications" aria-current={route==="/citizen/notifications"?"page":undefined}
          aria-label={unread ? "Notifications, " + unread + " unread" : "Notifications"} onClick={() => setOpen(false)}>
          <Bell ref={bell} className="origin-top" size={24} aria-hidden="true" />
          {unread>0 && <span ref={badge} className="absolute -right-1 -top-1 min-w-5 rounded-full bg-orange-500 px-1 text-center text-xs font-bold leading-5 text-white ring-2 ring-white" aria-hidden="true">{unread>99?"99+":unread}</span>}
        </a>
        <a className="civic-profile flex min-h-10 max-w-[26vw] items-center justify-center gap-3 rounded-full border border-slate-200 px-2 text-xs font-bold tracking-wider hover:bg-slate-50 sm:min-h-[54px] sm:pr-4 sm:text-base"
          href="#/citizen/profile" aria-label="Profile" aria-current={route==="/citizen/profile"?"page":undefined} onClick={() => setOpen(false)}>
          <span className="civic-initial relative hidden shrink-0 sm:block"><Avatar name={firstName?.slice(0,1) || "C"} source={avatar} /></span>
          <span className="break-all">{firstName}</span><ChevronDown size={17} className="hidden shrink-0 text-slate-500 sm:block" aria-hidden="true"/>
        </a></> : <a href="#/sign-in" onClick={()=>setOpen(false)}
          className="rounded-full bg-[#c2410c] px-4 py-2 font-semibold text-white hover:bg-[#9a3412]">Login</a>}
        <button type="button" aria-label="Toggle menu" aria-expanded={open} onClick={() => setOpen(value => !value)}
          className="flex h-11 w-11 items-center justify-center rounded-[10px] hover:bg-gray-100 xl:hidden">
          {open ? <X size={23} aria-hidden="true" /> : <Menu size={23} aria-hidden="true" />}
        </button>
      </div>
    </div>
    {open && <nav className="absolute inset-x-0 top-full flex flex-col gap-1 border-t border-gray-100 bg-white px-4 py-3 xl:hidden"
      aria-label="Mobile navigation">{navigation(true)}</nav>}
  </header>;
}
