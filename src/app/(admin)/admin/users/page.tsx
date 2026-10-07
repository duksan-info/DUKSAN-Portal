import { MoreHorizontal, ShieldCheck, Layers } from "lucide-react";
import { getAdminUsers } from "@/lib/admin-data";
import { getMenus } from "@/app/actions/admin-menus";
import { getPermissionGroups } from "@/app/actions/admin-groups";
import { InviteUserForm } from "./invite-form";
import { PermissionModal } from "./permission-modal";
import { UserManageModal } from "./user-manage-modal";

export default async function AdminUsersPage() {
  const [users, allMenus, permissionGroups] = await Promise.all([
    getAdminUsers(),
    getMenus(),
    getPermissionGroups(),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-[var(--brand)]">Identity</p>
          <h1 className="mt-1 text-3xl font-bold">사용자 관리</h1>
        </div>
        <div className="relative">
          <InviteUserForm />
        </div>
      </div>

      <section className="rounded-lg border border-[var(--line)] bg-[var(--surface)]">
        <div className="border-b border-[var(--line)] p-5">
          <h2 className="text-lg font-bold">사용자 및 권한 그룹 현황</h2>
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
