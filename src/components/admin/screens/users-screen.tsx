"use client";

import { useEffect, useState, useTransition } from "react";
import { ShieldCheck, Layers, RefreshCw } from "lucide-react";
import { fetchUsersScreenData } from "@/app/actions/admin-screens";
import { InviteUserForm } from "@/app/(admin)/admin/users/invite-form";
import { PermissionModal } from "@/app/(admin)/admin/users/permission-modal";
import { UserManageModal, UserStatus } from "@/app/(admin)/admin/users/user-manage-modal";

export function UsersScreen({ refreshKey }: { refreshKey?: number }) {
  const [data, setData] = useState<{
    users: Array<{
      id: string;
      name: string;
      initials: string;
      email: string;
      role: string;
      rawStatus: string;
      status: string;
      lastSeen: string;
      groups: Array<{ id: string; code: string; name: string }>;
    }>;
    allMenus: any[];
    permissionGroups: any[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();

  const loadData = () => {
    startTransition(async () => {
      try {
        const res = await fetchUsersScreenData();
        setData(res);
      } catch (e) {
        console.error("사용자 목록 로드 오류:", e);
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
        <p className="text-sm font-medium">사용자 목록을 불러오는 중입니다...</p>
      </div>
    );
  }

  const users = data?.users || [];
  const allMenus = data?.allMenus || [];
  const permissionGroups = data?.permissionGroups || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-[var(--brand)]">Identity</p>
          <h1 className="mt-1 text-3xl font-bold">사용자 계정 관리</h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={loadData}
            disabled={isPending}
            className="inline-flex items-center gap-1.5 h-10 px-3 text-xs font-semibold rounded-lg border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-soft)] transition-colors cursor-pointer"
            title="사용자 목록 새로고침"
          >
            <RefreshCw className={`size-3.5 ${isPending ? "animate-spin text-[var(--brand)]" : ""}`} />
            새로고침
          </button>
          <div className="relative">
            <InviteUserForm />
          </div>
        </div>
      </div>

      <section className="rounded-lg border border-[var(--line)] bg-[var(--surface)]">
        <div className="border-b border-[var(--line)] p-5 flex items-center justify-between">
          <h2 className="text-lg font-bold">사용자 및 권한 그룹 현황</h2>
          <span className="text-xs text-[var(--muted)]">총 {users.length}명</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] border-collapse text-left text-sm">
            <thead className="bg-[var(--surface-soft)] text-[var(--muted)]">
              <tr>
                <th className="px-5 py-3 font-semibold">이름</th>
                <th className="px-5 py-3 font-semibold">이메일</th>
                <th className="px-5 py-3 font-semibold">역할</th>
                <th className="px-5 py-3 font-semibold">소속 권한 그룹</th>
                <th className="px-5 py-3 font-semibold">상태</th>
                <th className="px-5 py-3 font-semibold">마지막 접속</th>
                <th className="px-5 py-3 text-right font-semibold">작업</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.email} className="border-t border-[var(--line)] hover:bg-[var(--background)]/50 transition-colors">
                  <td className="px-5 py-4">
                    <div className="flex items-center gap-3">
                      <div className="grid size-9 place-items-center rounded-lg bg-[var(--surface-soft)] text-sm font-bold text-[var(--brand)]">
                        {user.initials}
                      </div>
                      <span className="font-semibold">{user.name}</span>
                    </div>
                  </td>
                  <td className="px-5 py-4 text-[var(--muted)]">{user.email}</td>
                  <td className="px-5 py-4">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-2.5 py-1 text-xs font-bold text-teal-700">
                      <ShieldCheck className="size-3.5" aria-hidden />
                      {user.role}
                    </span>
                  </td>
                  <td className="px-5 py-4">
                    <div className="flex flex-wrap gap-1.5 max-w-xs">
                      {user.groups && user.groups.length > 0 ? (
                        user.groups.map((g) => (
                          <span
                            key={g.id}
                            className="inline-flex items-center gap-1 rounded bg-[var(--brand)]/10 px-2 py-0.5 text-xs font-semibold text-[var(--brand)] border border-[var(--brand)]/20"
                          >
                            <Layers className="size-3" />
                            {g.name}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-[var(--muted)]">그룹 미지정</span>
                      )}
                    </div>
                  </td>
                  <td className="px-5 py-4">{user.status}</td>
                  <td className="px-5 py-4 text-[var(--muted)]">{user.lastSeen}</td>
                  <td className="px-5 py-4 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <PermissionModal 
                        userId={user.id} 
                        userName={user.name} 
                        allMenus={allMenus}
                        availableGroups={permissionGroups}
                        initialAssignedGroupIds={user.groups.map(g => g.id)}
                      />
                      <UserManageModal userId={user.id} currentName={user.name} status={user.rawStatus} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
