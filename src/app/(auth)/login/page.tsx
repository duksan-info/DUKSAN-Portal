import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { redirect } from "next/navigation";
import { signIn } from "@/app/actions/auth";
import { getCurrentUser } from "@/lib/auth";
import { getDatabaseOptions } from "@/lib/db-config";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "DuksanBI-관리자 로그인",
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
      : params?.error === "not_admin"
        ? "관리자 콘솔 접근 권한이 없습니다. 관리자 권한 그룹에 등록된 사용자만 로그인할 수 있습니다."
      : params?.error === "unauthorized"
        ? "관리자 권한이 있는 활성 계정만 접근할 수 있습니다."
        : params?.error === "database"
          ? "데이터베이스 연결 또는 마이그레이션 상태를 확인해야 합니다."
        : null;

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-50 selection:bg-teal-500/30 p-4">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-teal-900/20 via-slate-950 to-slate-950 -z-10" />

      <div className="w-full max-w-md">
        <Link href="/" className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-teal-400 mb-8 transition-colors">
          <ArrowLeft className="size-4" />
          메인으로 돌아가기
        </Link>

        <div className="bg-slate-900/50 border border-slate-800 rounded-2xl p-8 backdrop-blur-sm shadow-2xl relative overflow-hidden">
          {/* Subtle top highlight */}
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-3/4 h-px bg-gradient-to-r from-transparent via-teal-500/50 to-transparent" />

          <div className="flex items-center gap-2 justify-center mb-8">
            <ShieldCheck className="size-6 text-teal-400" />
            <span className="text-2xl font-bold tracking-tight">DuksanBI Admin</span>
          </div>

          <div className="text-center mb-8">
            <h1 className="text-2xl font-bold mb-2">시스템 관리자 로그인</h1>
            <p className="text-slate-400 text-sm">시스템 관리를 위해 계정에 로그인하세요.</p>
          </div>

          <form action={signIn} className="space-y-5">
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="database">
                데이터베이스
              </label>
              <select
                id="database"
                name="database"
                defaultValue={selectedDb}
                className="w-full h-12 bg-slate-950 border border-slate-800 rounded-xl px-4 text-slate-200 focus:outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500 transition-colors"
              >
                {dbOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="userId">
                관리자 아이디 (User ID)
              </label>
              <input
                id="userId"
                name="userId"
                type="text"
                defaultValue={params?.userId || ""}
                placeholder="admin_id"
                required
                className="w-full h-12 bg-slate-950 border border-slate-800 rounded-xl px-4 text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500 transition-colors"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-sm font-medium text-slate-300" htmlFor="password">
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
                className="w-full h-12 bg-slate-950 border border-slate-800 rounded-xl px-4 text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500 transition-colors"
              />
            </div>

            {errorMessage && (
              <p className="text-red-400 text-sm font-medium text-center bg-red-400/10 py-2 rounded-lg border border-red-400/20">
                {errorMessage}
              </p>
            )}

            <button
              type="submit"
              className="w-full h-12 bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold rounded-xl transition-colors mt-6 shadow-[0_0_20px_rgba(20,184,166,0.3)] hover:shadow-[0_0_30px_rgba(20,184,166,0.5)]"
            >
              관리자 로그인
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
