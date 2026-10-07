import { getPermissionGroups } from "@/app/actions/admin-groups";
import { getMenus } from "@/app/actions/admin-menus";
import { GroupManageClient } from "./group-manage-client";

export default async function PermissionGroupsPage() {
  const [groups, allMenus] = await Promise.all([
    getPermissionGroups(),
    getMenus(),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1">
        <p className="text-sm font-semibold text-[var(--brand)]">Security & Access Control</p>
        <h1 className="text-3xl font-bold text-[var(--foreground)]">권한 그룹(역할) 관리</h1>
        <p className="text-sm text-[var(--muted)]">
          다수의 사용자를 직무/부서별 권한 그룹으로 묶어 효율적으로 메뉴 접근 권한을 일괄 배정하고 관리합니다.
        </p>
      </div>

      <GroupManageClient initialGroups={groups} allMenus={allMenus} />
    </div>
  );
}
