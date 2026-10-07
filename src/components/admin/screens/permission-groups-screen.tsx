"use client";

import { useEffect, useState, useTransition } from "react";
import { RefreshCw } from "lucide-react";
import { fetchPermissionGroupsData } from "@/app/actions/admin-screens";
import { GroupManageClient } from "@/app/(admin)/admin/permission-groups/group-manage-client";

export function PermissionGroupsScreen({ refreshKey }: { refreshKey?: number }) {
  const [data, setData] = useState<{
    groups: any[];
    allMenus: any[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();

  const loadData = () => {
    startTransition(async () => {
      try {
        const res = await fetchPermissionGroupsData();
        setData(res);
      } catch (e) {
        console.error("권한 그룹 데이터 로드 오류:", e);
      } finally {
        setLoading(false);
      }
    });
  };

  useEffect(() => {
    loadData();
  }, [refreshKey]);

  if (loading && !data) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-[var(--muted)] space-y-3">
        <div className="size-8 rounded-full border-2 border-[var(--brand)] border-t-transparent animate-spin" />
        <p className="text-sm font-medium">권한 그룹 정보를 불러오는 중입니다...</p>
      </div>
    );
  }

  const groups = data?.groups || [];
  const allMenus = data?.allMenus || [];

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <p className="text-sm font-semibold text-[var(--brand)]">Security & Access Control</p>
          <h1 className="text-3xl font-bold text-[var(--foreground)]">권한 그룹(역할) 관리</h1>
          <p className="text-sm text-[var(--muted)]">
            다수의 사용자를 직무/부서별 권한 그룹으로 묶어 효율적으로 메뉴 접근 권한을 일괄 배정하고 관리합니다.
          </p>
        </div>
        <button
          onClick={loadData}
          disabled={isPending}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-soft)] transition-colors cursor-pointer shrink-0 mt-1"
          title="권한 그룹 새로고침"
        >
          <RefreshCw className={`size-3.5 ${isPending ? "animate-spin text-[var(--brand)]" : ""}`} />
          새로고침
        </button>
      </div>

      <GroupManageClient initialGroups={groups} allMenus={allMenus} />
    </div>
  );
}
