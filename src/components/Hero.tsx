import cityImage from "../assets/hero-city.jpg";

export default function Hero({ onReport }: { onReport: () => void }) {
  return (
    <section className="relative isolate overflow-hidden bg-[#1E3A6E]">
      {/* Background image */}
      <img
        src={cityImage}
        alt=""
        className="absolute inset-0 -z-30 h-full w-full object-cover object-[70%_center]"
      />

      {/* Dark blue overlay: uniform on small screens, left-to-right fade on larger */}
      <div className="absolute inset-0 -z-20 bg-[#16305F]/80 md:hidden" />
      <div
        className="absolute inset-0 -z-20 hidden md:block"
        style={{
          background:
            "linear-gradient(90deg, rgba(22,48,95,0.96) 0%, rgba(30,64,128,0.9) 35%, rgba(41,82,150,0.55) 65%, rgba(55,105,180,0.15) 100%)",
        }}
      />

      {/* Orange top line */}
      <div className="absolute inset-x-0 top-0 h-[3px] bg-[#F97316]" />

      {/* Content */}
      <div className="px-4 pb-24 pt-16 sm:px-8 sm:pb-28 sm:pt-20 lg:px-24 lg:pb-[130px] lg:pt-[129px]">
        <div className="max-w-[760px]">
          <h1 className="text-[40px] font-bold leading-[1.2] tracking-[-0.025em] text-white sm:text-[52px] lg:text-[64px] lg:leading-[80px]">
            A Better City Begins
            <br />
            With <span className="text-[#3DDCC0]">You.</span>
          </h1>

          <p className="mt-6 max-w-[740px] text-[17px] leading-[1.7] text-white/90 sm:text-[20px] lg:leading-[37px]">
            Every small action brings us one step closer to a cleaner, safer and
            better city.
          </p>

          <div className="mt-10 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={onReport}
              className="inline-flex h-14 items-center gap-3 rounded-full bg-[#F97316] px-8 text-base font-semibold text-white shadow-[0_8px_24px_rgba(249,115,22,0.4)] transition-colors hover:bg-[#EA6A0C] lg:h-[69px] lg:px-[35px] lg:text-[18px]"
            >
              File a Complaint
              <svg
                className="h-[18px] w-[18px]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.2}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </button>
            <button
              type="button"
              className="inline-flex h-14 items-center rounded-full border border-white/30 bg-transparent px-8 text-base font-semibold text-white transition-colors hover:bg-white/10 lg:h-[69px] lg:px-9 lg:text-[18px]"
            >
              Learn More
            </button>
          </div>
        </div>
      </div>

      {/* Wave divider */}
      <svg
        className="absolute inset-x-0 bottom-[-1px] block h-7 w-full sm:h-9 lg:h-10"
        viewBox="0 0 1795 40"
        preserveAspectRatio="none"
        fill="#FFFFFF"
        aria-hidden="true"
      >
        <path d="M0 20C120 28 220 35 310 35C600 35 820 18 1000 8C1050 5 1090 4 1120 4C1300 4 1450 28 1650 32C1720 33 1760 30 1795 28V40H0Z" />
      </svg>
    </section>
  );
}


