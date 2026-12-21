import { useState } from "react";
import emblem from "../assets/civic-connect-emblem.png";
import { cn } from "../utils/cn";

const NAV_ITEMS = ["Home", "About", "How It Works", "Explore Issues"] as const;

const NAV_TARGETS: Record<(typeof NAV_ITEMS)[number], string | null> = {
  Home: "top",
  About: "about",
  "How It Works": "how-it-works",
  "Explore Issues": "recent-reports",
};

export default function Header({ onLogin, onGetStarted }: { onLogin: () => void; onGetStarted: () => void }) {
  const [active, setActive] = useState("Home");
  const [open, setOpen] = useState(false);

  const handleNav = (item: (typeof NAV_ITEMS)[number]) => {
    setActive(item);
    setOpen(false);
    const target = NAV_TARGETS[item];
    if (target === "top") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (target) {
      document.getElementById(target)?.scrollIntoView({ behavior: "smooth" });
    }
  };

  return (
    <header className="sticky top-0 z-50 w-full bg-white">
      <div className="mx-auto flex h-[83px] max-w-[1280px] items-center justify-between px-4 sm:px-6 xl:px-8">
        {/* Brand */}
        <a
          href="#"
          onClick={(e) => {
            e.preventDefault();
            handleNav("Home");
          }}
          className="flex shrink-0 items-center gap-3 sm:gap-4"
        >
          <img
            src={emblem}
            alt=""
            className="h-[50px] w-[45px] shrink-0 object-contain sm:h-[56px] sm:w-[50px]"
          />
          <span className="flex flex-col">
            <span className="text-[22px] font-bold leading-[1.1] text-[#1E3A6E] sm:text-[26px]">
              Civic Connect
            </span>
            <span className="mt-1 text-[11px] font-normal leading-tight text-gray-500 min-[400px]:text-xs sm:text-sm">
              Citizen Grievance Tracking Platform
            </span>
          </span>
        </a>

        {/* Desktop navigation */}
        <nav className="hidden items-center gap-1 xl:flex" aria-label="Main">
          {NAV_ITEMS.map((item) => (
            <a
              key={item}
              href="#"
              onClick={(e) => {
                e.preventDefault();
                handleNav(item);
              }}
              className={cn(
                "rounded-[10px] px-4 py-[11px] text-base font-medium leading-6 transition-colors",
                active === item
                  ? "bg-gray-100 text-[#F97316]"
                  : "text-[#374151] hover:text-[#1E3A6E]"
              )}
            >
              {item}
            </a>
          ))}
        </nav>

        {/* Desktop auth */}
        <div className="hidden items-center gap-3 xl:flex">
          <button
            type="button"
            onClick={onLogin}
            className="h-[45px] rounded-full border border-[#1E3A6E] bg-white px-6 text-base font-semibold text-[#1E3A6E] transition-colors hover:bg-gray-50"
          >
            Login
          </button>
          <button
            type="button"
            onClick={onGetStarted}
            className="h-[45px] rounded-full bg-[#F97316] px-6 text-base font-semibold text-white transition-colors hover:bg-[#EA6A0C]"
          >
            Get Started
          </button>
        </div>

        {/* Mobile menu toggle */}
        <button
          type="button"
          aria-label="Toggle menu"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="flex h-11 w-11 items-center justify-center rounded-[10px] text-[#1E3A6E] hover:bg-gray-100 xl:hidden"
        >
          <svg
            className="h-6 w-6"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
          >
            {open ? (
              <path d="M6 6l12 12M18 6L6 18" />
            ) : (
              <path d="M4 7h16M4 12h16M4 17h16" />
            )}
          </svg>
        </button>
      </div>

      {/* Mobile panel */}
      {open && (
        <div className="absolute left-0 right-0 top-[83px] border-t border-gray-100 bg-white xl:hidden">
          <div className="mx-auto max-w-[1280px] px-4 pb-5 pt-3 sm:px-6">
            <nav className="flex flex-col gap-1" aria-label="Mobile">
              {NAV_ITEMS.map((item) => (
                <a
                  key={item}
                  href="#"
                  onClick={(e) => {
                    e.preventDefault();
                    handleNav(item);
                  }}
                  className={cn(
                    "rounded-[10px] px-4 py-3 text-base font-medium",
                    active === item
                      ? "bg-gray-100 text-[#F97316]"
                      : "text-[#374151]"
                  )}
                >
                  {item}
                </a>
              ))}
            </nav>
            <div className="mt-4 flex gap-3">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onLogin();
                }}
                className="h-[45px] flex-1 rounded-full border border-[#1E3A6E] bg-white px-6 text-base font-semibold text-[#1E3A6E]"
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onGetStarted();
                }}
                className="h-[45px] flex-1 rounded-full bg-[#F97316] px-6 text-base font-semibold text-white"
              >
                Get Started
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}


