import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { ArrowRight, Shield, Zap, Lock, User } from "lucide-react";
import { headers } from "next/headers";

export default async function HomePage() {
  const user = await getCurrentUser();
  
  const headersList = await headers();
  const host = headersList.get("host") || "";
  const isPort3001 = host.includes(":3001");

  return (
    <div className="min-h-full bg-slate-950 text-slate-50 selection:bg-teal-500/30">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-teal-900/40 via-slate-950 to-slate-950 -z-10" />
      
      <header className="flex items-center justify-between px-5 sm:px-8 py-4 sm:py-6 max-w-7xl mx-auto">
        <div className="flex items-center gap-2">
          <Shield className="size-5 sm:size-6 text-teal-400 shrink-0" />
          <span className="text-lg sm:text-xl font-bold tracking-tight">DuksanBI {isPort3001 ? "Admin" : "Portal"}</span>
        </div>
        <nav>
          {user ? (
            <Link 
              href={isPort3001 ? "/admin" : "/user-dashboard"} 
              className="text-xs sm:text-sm font-semibold hover:text-teal-400 transition-colors"
            >
              {isPort3001 ? "관리자 대시보드" : "대시보드"}
            </Link>
          ) : (
            <Link 
              href={isPort3001 ? "/login" : "/user-login"} 
              className="text-xs sm:text-sm font-semibold hover:text-teal-400 transition-colors"
            >
              로그인
            </Link>
          )}
        </nav>
      </header>

      <main className="max-w-7xl mx-auto px-5 sm:px-8 pt-10 sm:pt-24 pb-16 sm:pb-32 break-keep">
        <div className="text-center max-w-3xl mx-auto">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-teal-500/10 text-teal-400 text-xs sm:text-sm font-medium mb-6 sm:mb-8 border border-teal-500/20">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-teal-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-teal-500"></span>
            </span>
            시스템 정상 운용 중
          </div>
          
          <h1 className="text-3xl sm:text-5xl md:text-7xl font-extrabold tracking-tight mb-5 sm:mb-8 bg-gradient-to-br from-white to-slate-400 bg-clip-text text-transparent leading-tight">
            {isPort3001 ? "관리자 통합 플랫폼" : "차세대 비즈니스 플랫폼"}
          </h1>
          
          <p className="text-sm sm:text-lg md:text-xl text-slate-400 mb-8 sm:mb-12 leading-relaxed">
            비즈니스 데이터를 한눈에 파악하고, 강력한 보안과 유연한 데이터베이스 관리로 모든 운영을 안전하게 통제하세요.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            {user ? (
              <Link 
                href={isPort3001 ? "/admin" : "/user-dashboard"} 
                className="group flex items-center gap-2 bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold px-8 py-4 rounded-full transition-all hover:scale-105 active:scale-95 shadow-[0_0_20px_rgba(20,184,166,0.3)]"
              >
                {isPort3001 ? "관리자 대시보드 입장" : "사용자 대시보드 입장"}
                <ArrowRight className="size-5 group-hover:translate-x-1 transition-transform" />
              </Link>
            ) : (
              <div className="flex flex-col sm:flex-row gap-4">
                {isPort3001 ? (
                  <Link 
                    href="/login" 
                    className="group flex items-center justify-center gap-2 bg-slate-800 hover:bg-slate-700 text-white font-bold px-8 py-4 rounded-full transition-all hover:scale-105 active:scale-95 border border-slate-700"
                  >
                    시스템 관리자 로그인
                    <Lock className="size-4" />
                  </Link>
                ) : (
                  <Link 
                    href="/user-login" 
                    className="group flex items-center justify-center gap-2 bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold px-8 py-4 rounded-full transition-all hover:scale-105 active:scale-95 shadow-[0_0_20px_rgba(20,184,166,0.3)]"
                  >
                    일반 사용자 로그인
                    <User className="size-5 group-hover:translate-x-1 transition-transform" />
                  </Link>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="grid md:grid-cols-3 gap-8 mt-32">
          {[
            {
              icon: Zap,
              title: "실시간 대시보드",
              desc: "매출, 활성 사용자, 최근 활동 등 주요 지표를 실시간으로 빠르게 모니터링합니다."
            },
            {
              icon: Lock,
              title: "다중 DB 스위칭",
              desc: "보조 데이터베이스를 지원하여 로그인 시 실시간으로 안전하게 연결을 전환합니다."
            },
            {
              icon: Shield,
              title: "안전한 권한 관리",
              desc: "최고 관리자, 운영자 등 철저하게 분리된 역할 기반 접근 제어(RBAC)를 지원합니다."
            }
          ].map((feature, idx) => (
            <div key={idx} className="bg-slate-900/50 border border-slate-800 rounded-2xl p-8 hover:bg-slate-800/50 transition-colors">
              <div className="bg-teal-500/10 w-12 h-12 rounded-lg flex items-center justify-center mb-6">
                <feature.icon className="size-6 text-teal-400" />
              </div>
              <h3 className="text-xl font-bold mb-3">{feature.title}</h3>
              <p className="text-slate-400 leading-relaxed">{feature.desc}</p>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
