import Link from "next/link";
import { ArrowLeft, Shield } from "lucide-react";
import { signUpUser } from "@/app/actions/user-auth";
import { getDatabaseOptions } from "@/lib/db-config";

type Props = {
  searchParams?: Promise<{
    error?: string;
    database?: string;
  }>;
};

export default async function UserSignupPage({ searchParams }: Props) {
  const params = await searchParams;
  const dbOptions = getDatabaseOptions();
  const selectedDb = params?.database || dbOptions[0]?.key || "default";
  const errorMessage =
    params?.error === "missing_fields"
      ? "모든 정보를 입력해주세요."
      : params?.error === "email_exists"
        ? "이미 가입된 이메일입니다."
        : null;

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-50 selection:bg-teal-500/30 p-4">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-teal-900/20 via-slate-950 to-slate-950 -z-10" />

      <div className="w-full max-w-md">
        <Link href="/user-login" className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-teal-400 mb-8 transition-colors">
          <ArrowLeft className="size-4" />
          로그인으로 돌아가기
        </Link>

        <div className="bg-slate-900/50 border border-slate-800 rounded-2xl p-8 backdrop-blur-sm shadow-2xl relative overflow-hidden">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-3/4 h-px bg-gradient-to-r from-transparent via-teal-500/50 to-transparent" />

          <div className="flex items-center gap-2 justify-center mb-8">
            <Shield className="size-6 text-teal-400" />
            <span className="text-2xl font-bold tracking-tight">DuksanBI</span>
          </div>

          <div className="text-center mb-8">
            <h1 className="text-2xl font-bold mb-2">회원가입</h1>
            <p className="text-slate-400 text-sm">새로운 일반 사용자 계정을 생성합니다.</p>
          </div>

          <form action={signUpUser} className="space-y-5">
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
              <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="name">
                이름
              </label>
              <input
                id="name"
                name="name"
                type="text"
                placeholder="홍길동"
                required
                className="w-full h-12 bg-slate-950 border border-slate-800 rounded-xl px-4 text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500 transition-colors"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="userId">
                아이디 (User ID)
              </label>
              <input
                id="userId"
                name="userId"
                type="text"
                placeholder="user_id"
                required
                className="w-full h-12 bg-slate-950 border border-slate-800 rounded-xl px-4 text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500 transition-colors"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="password">
                비밀번호
              </label>
              <input
                id="password"
                name="password"
                type="password"
                placeholder="••••••••"
                required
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
              가입하기
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
