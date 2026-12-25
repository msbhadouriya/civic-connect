import { useState } from "react";
import { Bell, Menu, X } from "lucide-react";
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
  const active = route === "about" ? "#about" : route.startsWith("/citizen/explore") ? exploreDestination :
    route.startsWith("/citizen/") ? "#" + route : "#/home";
  function navigation(mobile: boolean) {
    return links.map(([label, href]) => <a key={href} href={href} onClick={() => {
      setOpen(false);
      if (href === "#/home" && location.hash === href) window.scrollTo({ top: 0, behavior: "smooth" });
    }} aria-current={active === href ? "page" : undefined}
      className={cn("rounded-[10px] text-base font-medium transition-colors", mobile ? "px-4 py-3" : "px-4 py-[11px]",
        active === href ? "bg-gray-100 text-[#F97316]" : "text-[#374151] hover:text-[#1E3A6E]")}>{label}</a>);
  }
  return <header className="sticky top-0 z-50 w-full bg-white">
    <div className="mx-auto flex min-h-[83px] max-w-[1280px] items-center justify-between gap-2 px-4 sm:px-6 xl:px-8">
      <a href="#/home" className="flex min-w-0 items-center gap-2 sm:gap-4">
        <img src={emblem} alt="" className="h-[45px] w-[40px] shrink-0 object-contain sm:h-[56px] sm:w-[50px]" />
        <span className="flex min-w-0 flex-col">
          <span className="text-[18px] font-bold leading-[1.1] text-[#1E3A6E] sm:text-[26px]">Civic Connect</span>
          <span className="mt-1 hidden text-xs leading-tight text-gray-500 min-[400px]:block sm:text-sm">Citizen Grievance Tracking Platform</span>
        </span>
      </a>
      <nav className="hidden items-center gap-1 xl:flex" aria-label="Main navigation">{navigation(false)}</nav>
      <div className="flex shrink-0 items-center gap-1 text-[#1E3A6E] sm:gap-2">
        {name ? <><a className="relative flex h-11 w-11 items-center justify-center rounded-full hover:bg-gray-100"
          href="#/citizen/notifications" aria-current={route==="/citizen/notifications"?"page":undefined}
          aria-label={unread ? "Notifications, " + unread + " unread" : "Notifications"} onClick={() => setOpen(false)}>
          <Bell size={21} aria-hidden="true" />
          {unread>0 && <i className="absolute right-2 top-2 h-2 w-2 rounded-full bg-orange-500" aria-hidden="true" />}
        </a>
        <a className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-gray-100"
          href="#/citizen/profile" aria-label="Profile" aria-current={route==="/citizen/profile"?"page":undefined} onClick={() => setOpen(false)}>
          <Avatar name={name} source={avatar} />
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
