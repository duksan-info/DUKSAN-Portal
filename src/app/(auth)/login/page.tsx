import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { redirect } from "next/navigation";
import { signIn } from "@/app/actions/auth";
import { getCurrentUser } from "@/lib/auth";
import { getDatabaseOptions } from "@/lib/db-config";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "DUKSAN Portal-관리자 로그인",
};

type LoginPageProps = {
  searchParams?: Promise<{
    error?: string;
    userId?: string;
    database?: string;
  }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const user = await getCurrentUser();
  const params = await searchParams;
  const dbOptions = getDatabaseOptions();
  const selectedDb = params?.database || dbOptions[0]?.key || "default";

  if (user) {
    redirect("/admin");
  }

  const errorMessage =
    params?.error === "invalid"
      ? "아이디 또는 비밀번호가 올바르지 않습니다."
      : params?.error === "locked"
        ? "로그인 실패 횟수 초과로 잠시 잠금되었습니다. 잠시 후 다시 시도해 주세요."
        : params?.error === "not_admin"
          ? "관리자 콘솔 접근 권한이 없습니다. 관리자 권한 그룹에 등록된 사용자만 로그인할 수 있습니다."
          : params?.error === "unauthorized"
            ? "관리자 권한이 있는 활성 계정만 접근할 수 있습니다."
            : params?.error === "database"
              ? "데이터베이스 연결 또는 마이그레이션 상태를 확인해야 합니다."
              : params?.error === "sso_TOKEN_EXPIRED" || params?.error === "sso_TICKET_ALREADY_USED"
                ? "글로벌 포털 SSO 티켓이 만료되었거나 이미 사용되었습니다. 글로벌 포털에서 다시 접속해 주세요."
                : params?.error === "sso_forbidden" || params?.error === "sso_FORBIDDEN_SERVICE"
                  ? "해당 계정은 덕산 포탈 접속 권한이 제한되어 있습니다."
                  : params?.error?.startsWith("sso_")
                    ? "글로벌 포털 SSO 인증 검증에 실패했습니다. 글로벌 포털에서 다시 시도해 주세요."
                    : null;

  return (
    <div className="min-h-full h-full flex flex-col items-center justify-center bg-slate-950 text-slate-50 selection:bg-teal-500/30 px-3.5 py-2 sm:p-4 overflow-y-auto">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-teal-900/20 via-slate-950 to-slate-950 -z-10" />

      <div className="w-full max-w-md my-auto">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm text-slate-400 hover:text-teal-400 mb-2 sm:mb-6 transition-colors"
        >
          <ArrowLeft className="size-3.5 sm:size-4" />
          메인으로 돌아가기
        </Link>

        <div className="bg-slate-900/50 border border-slate-800 rounded-xl sm:rounded-2xl px-4 py-4 sm:p-8 backdrop-blur-sm shadow-2xl relative overflow-hidden">
          {/* Subtle top highlight */}
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-3/4 h-px bg-gradient-to-r from-transparent via-teal-500/50 to-transparent" />

          <div className="flex items-center gap-1.5 sm:gap-2 justify-center mb-2 sm:mb-6">
            <ShieldCheck className="size-5 sm:size-6 text-teal-400 shrink-0" />
            <span className="text-lg sm:text-2xl font-bold tracking-tight">DUKSAN Portal Admin</span>
          </div>

          <div className="text-center mb-3.5 sm:mb-7 break-keep">
            <h1 className="text-lg sm:text-2xl font-bold mb-0.5 sm:mb-2">시스템 관리자 로그인</h1>
            <p className="text-slate-400 text-xs sm:text-sm">
              시스템 관리를 위해 계정에 로그인하세요.
            </p>
          </div>

          <form action={signIn} className="space-y-2.5 sm:space-y-5">
            <div>
              <label
                className="block text-xs sm:text-sm font-medium text-slate-300 mb-1 sm:mb-2"
                htmlFor="database"
              >
                데이터베이스
              </label>
              <select
                id="database"
                name="database"
                defaultValue={selectedDb}
                className="w-full h-10 sm:h-12 text-base sm:text-sm bg-slate-950 border border-slate-800 rounded-lg sm:rounded-xl px-3 sm:px-4 text-slate-200 focus:outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500 transition-colors"
              >
                {dbOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                className="block text-xs sm:text-sm font-medium text-slate-300 mb-1 sm:mb-2"
                htmlFor="userId"
              >
                관리자 아이디 (User ID)
              </label>
              <input
                id="userId"
                name="userId"
                type="text"
                defaultValue={params?.userId || ""}
                placeholder="admin_id"
                required
                className="w-full h-10 sm:h-12 text-base sm:text-sm bg-slate-950 border border-slate-800 rounded-lg sm:rounded-xl px-3 sm:px-4 text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500 transition-colors"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1 sm:mb-2">
                <label
                  className="block text-xs sm:text-sm font-medium text-slate-300"
                  htmlFor="password"
                >
                  비밀번호
                </label>
              </div>
              <input
                id="password"
                name="password"
                type="password"
                placeholder="••••••••"
                required
                autoComplete="off"
                className="w-full h-10 sm:h-12 text-base sm:text-sm bg-slate-950 border border-slate-800 rounded-lg sm:rounded-xl px-3 sm:px-4 text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500 transition-colors"
              />
            </div>

            {errorMessage && (
              <p className="text-red-400 text-xs sm:text-sm font-medium text-center bg-red-400/10 py-1.5 sm:py-2 px-2 rounded-lg border border-red-400/20 break-keep">
                {errorMessage}
              </p>
            )}

            <button
              type="submit"
              className="w-full h-10 sm:h-12 text-sm sm:text-base bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold rounded-lg sm:rounded-xl transition-colors mt-2 sm:mt-6 shadow-[0_0_20px_rgba(20,184,166,0.3)] hover:shadow-[0_0_30px_rgba(20,184,166,0.5)] cursor-pointer"
            >
              관리자 로그인
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
