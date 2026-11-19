"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { fetchPermissionGroupsData } from "@/app/actions/admin-screens";
import { GroupManageClient } from "@/app/(admin)/admin/permission-groups/group-manage-client";
import type { ErpUserSummaryItem, PermissionGroupItem } from "@/app/actions/admin-groups";
import type { EnrichedMenuItem } from "@/lib/menu-tree";

export function PermissionGroupsScreen({ refreshKey }: { refreshKey?: number }) {
  const [data, setData] = useState<{
    groups: PermissionGroupItem[];
    allMenus: EnrichedMenuItem[];
    allUsers: ErpUserSummaryItem[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();

  const loadData = useCallback(() => {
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
  }, []);

  useEffect(() => {
    loadData();
  }, [refreshKey, loadData]);

  if (loading && !data) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-[var(--muted)] space-y-3">
        <div className="size-8 rounded-full border-2 border-[var(--brand)] border-t-transparent animate-spin" />
        <p className="text-sm font-medium">권한 그룹 및 ERP 사용자 정보를 불러오는 중입니다...</p>
      </div>
    );
  }

  return (
    <div className="h-[calc(100dvh-76px)] min-h-[560px] flex flex-col overflow-hidden">
      <GroupManageClient
        initialGroups={data?.groups || []}
        allMenus={data?.allMenus || []}
        allErpUsers={data?.allUsers || []}
        onRefresh={loadData}
        isRefreshing={isPending}
      />
    </div>
  );
}
