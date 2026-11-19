import {
  getPermissionGroups,
  getErpUsersForGroupManagement,
} from "@/app/actions/admin-groups";
import { getMenus } from "@/app/actions/admin-menus";
import { GroupManageClient } from "./group-manage-client";

export default async function PermissionGroupsPage() {
  const [groups, allMenus, allUsers] = await Promise.all([
    getPermissionGroups(),
    getMenus(),
    getErpUsersForGroupManagement(),
  ]);

  return (
    <div className="h-[calc(100dvh-76px)] min-h-[560px] flex flex-col overflow-hidden">
      <GroupManageClient
        initialGroups={groups}
        allMenus={allMenus}
        allErpUsers={allUsers}
      />
    </div>
  );
}
