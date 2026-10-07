"use client";

import { useEffect, useState, useTransition } from "react";
import { RefreshCw } from "lucide-react";
import { fetchThemeData } from "@/app/actions/admin-screens";
import { ThemeForm } from "@/app/(admin)/admin/settings/theme/theme-form";

export function ThemeScreen({ refreshKey }: { refreshKey?: number }) {
  const [theme, setTheme] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();

  const loadData = () => {
    startTransition(async () => {
      try {
        const res = await fetchThemeData();
        setTheme(res);
      } catch (e) {
        console.error("테마 설정 로드 오류:", e);
      } finally {
        setLoading(false);
      }
    });
  };

  useEffect(() => {
    loadData();
  }, [refreshKey]);

  if (loading && !theme) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-[var(--muted)] space-y-3">
        <div className="size-8 rounded-full border-2 border-[var(--brand)] border-t-transparent animate-spin" />
        <p className="text-sm font-medium">테마 설정을 불러오는 중입니다...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--foreground)]">테마 설정 (Theme Settings)</h1>
          <p className="text-[var(--muted)]">시스템 전체에 적용될 디자인 테마와 글꼴을 관리합니다.</p>
        </div>
        <button
          onClick={loadData}
          disabled={isPending}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-soft)] transition-colors cursor-pointer"
          title="테마 설정 새로고침"
        >
          <RefreshCw className={`size-3.5 ${isPending ? "animate-spin text-[var(--brand)]" : ""}`} />
          새로고침
        </button>
      </div>

      <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-6 shadow-sm">
        {theme && <ThemeForm initialTheme={theme} />}
      </div>
    </div>
  );
}
