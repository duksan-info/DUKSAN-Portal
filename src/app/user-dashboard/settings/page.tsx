import { getThemeConfig } from "@/app/actions/theme";
import { getLoginPolicy } from "@/lib/admin-data";
import { UserThemeForm } from "./user-theme-form";
import { UserPasswordForm } from "./user-password-form";
import { Shield, Palette, KeyRound } from "lucide-react";

export const metadata = {
  title: "개인 설정 | YHParkSoft",
};

export default async function UserSettingsPage() {
  const [currentTheme, policy] = await Promise.all([
    getThemeConfig(),
    getLoginPolicy(),
  ]);

  return (
    <div className="space-y-8 max-w-5xl mx-auto pb-12">
      <div>
        <p className="text-sm font-semibold text-[var(--brand)] flex items-center gap-1.5">
          <Shield className="size-4" />
          <span>Account & Preferences</span>
        </p>
        <h1 className="mt-1 text-3xl font-black tracking-tight text-[var(--foreground)]">
          개인 설정
        </h1>
        <p className="text-[var(--muted)] mt-1.5 text-sm">
          비밀번호 보안 설정 및 화면 테마 구성을 관리합니다.
        </p>
      </div>

      <div className="space-y-8">
        {/* 1. 비밀번호 변경 섹션 */}
        <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)]/90 backdrop-blur-xl overflow-hidden shadow-sm">
          <div className="bg-[var(--surface-soft)]/80 border-b border-[var(--line)] px-6 py-4 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="size-8 rounded-lg bg-[var(--brand)]/10 text-[var(--brand)] flex items-center justify-center">
                <KeyRound className="size-4" />
              </div>
              <div>
                <h2 className="font-bold text-[var(--foreground)] text-base">비밀번호 변경</h2>
                <p className="text-xs text-[var(--muted)]">관리자 설정 보안 정책 기준에 따라 비밀번호를 변경합니다.</p>
              </div>
            </div>
            <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-[var(--surface)] border border-[var(--line)] text-[var(--muted)]">
              보안 인증
            </span>
          </div>
          <div className="p-6">
            <UserPasswordForm policy={policy} />
          </div>
        </section>

        {/* 2. 화면 테마 설정 섹션 */}
        <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)]/90 backdrop-blur-xl overflow-hidden shadow-sm">
          <div className="bg-[var(--surface-soft)]/80 border-b border-[var(--line)] px-6 py-4 flex items-center gap-2.5">
            <div className="size-8 rounded-lg bg-[var(--brand)]/10 text-[var(--brand)] flex items-center justify-center">
              <Palette className="size-4" />
            </div>
            <div>
              <h2 className="font-bold text-[var(--foreground)] text-base">화면 테마 설정</h2>
              <p className="text-xs text-[var(--muted)]">내 취향에 맞게 라이트/다크 모드 및 포인트 색상을 지정합니다.</p>
            </div>
          </div>
          <div className="p-6">
            <UserThemeForm initialTheme={currentTheme} />
          </div>
        </section>
      </div>
    </div>
  );
}
