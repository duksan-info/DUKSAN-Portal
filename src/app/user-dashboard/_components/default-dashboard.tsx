import { GaugeChart } from "@/components/gauge-chart";
import { TrendingUp } from "lucide-react";

export function DefaultDashboard() {
  return (
    <div className="flex flex-col h-full gap-12">
      {/* Hero Section */}
      <div className="relative w-full h-[45vh] rounded-3xl overflow-hidden border border-[var(--line)]/60 shadow-2xl bg-gradient-to-br from-[var(--surface-soft)]/80 to-[var(--background)]/80 backdrop-blur-sm group flex flex-col items-center justify-center">
        {/* Dynamic Background Grid */}
        <div className="absolute inset-0 bg-[url('https://grainy-gradients.vercel.app/noise.svg')] opacity-20 pointer-events-none mix-blend-overlay" />
        <div 
          className="absolute inset-0 opacity-[0.15] bg-[linear-gradient(to_right,#80808012_1px,transparent_1px),linear-gradient(to_bottom,#80808012_1px,transparent_1px)] bg-[size:24px_24px]"
          style={{ maskImage: 'radial-gradient(ellipse 60% 60% at 50% 50%, #000 70%, transparent 100%)', WebkitMaskImage: 'radial-gradient(ellipse 60% 60% at 50% 50%, #000 70%, transparent 100%)' }}
        />
        
        {/* The Big Upward Arrow Graphic (Abstract) */}
        <div className="absolute bottom-0 right-0 w-full h-full overflow-hidden pointer-events-none">
          <div className="absolute -bottom-[20%] -right-[10%] w-[120%] h-[120%] bg-gradient-to-tl from-[var(--brand)]/20 via-[var(--brand-strong)]/5 to-transparent rotate-12 origin-bottom-right transform scale-x-150 rounded-full blur-3xl transition-transform duration-1000 group-hover:scale-x-[1.6] group-hover:rotate-[14deg]" />
          <svg className="absolute bottom-0 left-0 w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none">
            <path d="M0,100 L30,80 L50,90 L100,20 L100,100 Z" fill="url(#hero-gradient)" opacity="0.3" className="drop-shadow-lg" />
            <defs>
              <linearGradient id="hero-gradient" x1="0%" y1="100%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#0f172a" />
                <stop offset="50%" stopColor="#1e3a8a" stopOpacity="0.8" />
                <stop offset="100%" stopColor="#14b8a6" stopOpacity="0.6" />
              </linearGradient>
            </defs>
          </svg>
        </div>

        {/* Hero Content (Laptop representation) */}
        <div className="relative z-10 flex flex-col items-center">
          <div className="relative bg-[var(--surface)] border border-[var(--line)]/50 p-6 rounded-2xl shadow-2xl flex flex-col items-center justify-center transform group-hover:-translate-y-2 transition-transform duration-500">
            <div className="absolute -inset-1 bg-gradient-to-r from-[var(--brand)] to-[var(--brand-strong)] rounded-2xl blur opacity-30 group-hover:opacity-60 transition duration-500"></div>
            <div className="relative bg-[var(--background)]/80 backdrop-blur-md p-8 rounded-xl border border-[var(--line)] flex flex-col items-center">
              <TrendingUp className="size-16 text-[var(--brand)] mb-4 drop-shadow-md" />
              <h2 className="text-3xl font-black tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-[var(--brand)] to-[var(--brand-strong)] mb-2">
                경영정보시스템
              </h2>
              <p className="text-sm font-semibold tracking-widest text-[var(--muted)] uppercase">
                Executive Information System
              </p>
            </div>
            {/* Laptop Base */}
            <div className="w-[120%] h-3 bg-[var(--line)] rounded-b-xl mt-1 relative overflow-hidden">
               <div className="absolute inset-0 bg-gradient-to-b from-[var(--muted)]/50 to-transparent" />
            </div>
          </div>
        </div>
      </div>

      {/* Gauges Section */}
      <div className="flex-1 flex items-center justify-around px-8 gap-4 pb-12">
        <GaugeChart value={96} title="수주액" delay={0.1} />
        <GaugeChart value={92} title="매출액" delay={0.3} />
        <GaugeChart value={85} title="영업이익" delay={0.5} />
        <GaugeChart value={98} title="계약잔고" delay={0.7} />
      </div>
    </div>
  );
}
