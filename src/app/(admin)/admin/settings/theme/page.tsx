import { getThemeConfig } from "@/app/actions/theme";
import { ThemeForm } from "./theme-form";

export const metadata = {
  title: "테마 설정 | YHParkSoft Admin",
};

export default async function ThemeSettingsPage() {
  const currentTheme = await getThemeConfig();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--foreground)]">테마 설정 (Theme Settings)</h1>
        <p className="text-[var(--muted)]">시스템 전체에 적용될 디자인 테마와 글꼴을 관리합니다.</p>
      </div>

      <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-6 shadow-sm">
        <ThemeForm initialTheme={currentTheme} />
      </div>
    </div>
  );
}
