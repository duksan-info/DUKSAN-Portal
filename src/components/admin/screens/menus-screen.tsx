"use client";

import { useEffect, useState, useTransition, Fragment } from "react";
import { CornerDownRight, RefreshCw } from "lucide-react";
import { fetchMenusData } from "@/app/actions/admin-screens";
import { MenuForm } from "@/app/(admin)/admin/menus/menu-form";

export function MenusScreen({ refreshKey }: { refreshKey?: number }) {
  const [menus, setMenus] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();

  const loadData = () => {
    startTransition(async () => {
      try {
        const res = await fetchMenusData();
        setMenus(res);
      } catch (e) {
        console.error("프로그램 메뉴 로드 오류:", e);
      } finally {
        setLoading(false);
      }
    });
  };

  useEffect(() => {
    loadData();
  }, [refreshKey]);

  if (loading && menus.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-[var(--muted)] space-y-3">
        <div className="size-8 rounded-full border-2 border-[var(--brand)] border-t-transparent animate-spin" />
        <p className="text-sm font-medium">프로그램 메뉴 목록을 불러오는 중입니다...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-[var(--brand)]">System</p>
          <h1 className="mt-1 text-3xl font-bold">프로그램(메뉴) 관리</h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={loadData}
            disabled={isPending}
            className="inline-flex items-center gap-1.5 h-10 px-3 text-xs font-semibold rounded-lg border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-soft)] transition-colors cursor-pointer"
            title="메뉴 목록 새로고침"
          >
            <RefreshCw className={`size-3.5 ${isPending ? "animate-spin text-[var(--brand)]" : ""}`} />
            새로고침
          </button>
          <div className="relative">
            <MenuForm menus={menus} />
          </div>
        </div>
      </div>

      <section className="rounded-lg border border-[var(--line)] bg-[var(--surface)]">
        <div className="border-b border-[var(--line)] p-5 flex items-center justify-between">
          <h2 className="text-lg font-bold">등록된 메뉴 목록</h2>
          <span className="text-xs text-[var(--muted)]">총 {menus.length}개</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left text-sm">
            <thead className="bg-[var(--surface-soft)] text-[var(--muted)]">
              <tr>
                <th className="px-5 py-3 font-semibold w-24">타입</th>
                <th className="px-5 py-3 font-semibold">메뉴명 (코드)</th>
                <th className="px-5 py-3 font-semibold">경로 / 아이콘</th>
                <th className="px-5 py-3 font-semibold text-right w-24">정렬순서</th>
              </tr>
            </thead>
            <tbody>
              {menus.filter(m => m.type.includes('MAIN')).map((mainMenu) => (
                <Fragment key={mainMenu.id}>
                  {/* Main Menu Row */}
                  <tr className="border-t border-[var(--line)] bg-[var(--surface-soft)] hover:bg-[var(--line)] transition-colors">
                    <td className="px-5 py-4">
                      <span className="inline-flex items-center rounded bg-[var(--brand)]/10 px-2 py-1 text-xs font-bold text-[var(--brand)] border border-[var(--brand)]/20">
                        {mainMenu.type}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex flex-col">
                        <span className="font-bold text-base text-[var(--foreground)]">{mainMenu.name}</span>
                        <span className="text-xs text-[var(--muted)]">{mainMenu.code}</span>
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex flex-col">
                        <span className="text-[var(--foreground)]">{mainMenu.path || "-"}</span>
                        {mainMenu.icon && <span className="text-xs text-[var(--brand)] mt-1 font-medium">Icon: {mainMenu.icon}</span>}
                      </div>
                    </td>
                    <td className="px-5 py-4 text-right font-mono font-bold text-[var(--foreground)]">{mainMenu.sortOrder}</td>
                  </tr>
                  
                  {/* Sub Menus for this Main Menu */}
                  {menus
                    .filter(sub => sub.parentId === mainMenu.code)
                    .sort((a, b) => a.sortOrder - b.sortOrder)
                    .map((subMenu) => (
                      <tr key={subMenu.id} className="border-t border-[var(--line)] hover:bg-[var(--background)] transition-colors bg-[var(--surface)]">
                        <td className="px-5 py-3">
                          <div className="flex justify-end">
                            <span className="inline-flex items-center rounded bg-[var(--line)] px-2 py-1 text-[10px] font-semibold text-[var(--foreground)]">
                              {subMenu.type}
                            </span>
                          </div>
                        </td>
                        <td className="px-5 py-3 pl-8">
                          <div className="flex items-start gap-2">
                            <CornerDownRight className="size-4 text-[var(--muted)] mt-0.5" />
                            <div className="flex flex-col">
                              <span className="font-semibold text-[var(--foreground)]">{subMenu.name}</span>
                              <span className="text-[10px] text-[var(--muted)]">{subMenu.code}</span>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3 pl-12 text-[var(--muted)] font-medium">
                          {subMenu.path || "-"}
                        </td>
                        <td className="px-5 py-3 text-right font-mono text-xs text-[var(--muted)]">{subMenu.sortOrder}</td>
                      </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
