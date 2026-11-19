"use server";

import { getCurrentUser } from "@/lib/auth";
import {
  getDashboardMetrics,
  getRevenueRows,
  getRecentActivity,
  getAuditEvents,
  getAdminUsers,
  getLoginPolicy,
  saveLoginPolicy,
  type LoginPolicy,
} from "@/lib/admin-data";
import { getMenus } from "@/app/actions/admin-menus";
import {
  getPermissionGroups,
  getErpUsersForGroupManagement,
} from "@/app/actions/admin-groups";
import { getThemeConfig } from "@/app/actions/theme";

async function requireAdminSession() {
  const adminUser = await getCurrentUser("ADMIN");
  if (!adminUser || adminUser.role === "USER") {
    throw new Error("관리자 권한이 필요합니다.");
  }
  return adminUser;
}

export async function fetchDashboardData() {
  await requireAdminSession();
  const [metrics, revenue, activity] = await Promise.all([
    getDashboardMetrics(),
    getRevenueRows(),
    getRecentActivity(),
  ]);
  return { metrics, revenue, activity };
}

export async function fetchAuditData() {
  await requireAdminSession();
  return await getAuditEvents();
}

export async function fetchUsersScreenData() {
  await requireAdminSession();
  const [users, allMenus, permissionGroups] = await Promise.all([
    getAdminUsers(),
    getMenus(),
    getPermissionGroups(),
  ]);
  return { users, allMenus, permissionGroups };
}

export async function fetchPermissionGroupsData() {
  await requireAdminSession();
  const [groups, allMenus, allUsers] = await Promise.all([
    getPermissionGroups(),
    getMenus(),
    getErpUsersForGroupManagement(),
  ]);
  return { groups, allMenus, allUsers };
}

export async function fetchMenusData() {
  await requireAdminSession();
  return await getMenus();
}

export async function fetchProgramsScreenData() {
  await requireAdminSession();
  const [{ getPrograms }, { getProgramModuleCategories }] = await Promise.all([
    import("@/app/actions/admin-programs"),
    import("@/app/actions/system-codes"),
  ]);
  const [programs, menus, moduleCategories] = await Promise.all([
    getPrograms(),
    getMenus(),
    getProgramModuleCategories(),
  ]);
  const mainMenus = menus.filter(
    (m) => (m.type.includes("MAIN") || (!m.parentId && !m.path)) && m.type !== "PROGRAM"
  );
  return { programs, mainMenus, moduleCategories };
}

export async function fetchMenuTreeScreenData() {
  await requireAdminSession();
  const { getMenuTreeData } = await import("@/app/actions/admin-menus");
  return await getMenuTreeData();
}

export async function fetchLoginPolicyData() {
  await requireAdminSession();
  return await getLoginPolicy();
}

export async function updateLoginPolicyAction(policy: Partial<LoginPolicy>) {
  await requireAdminSession();
  await saveLoginPolicy(policy);
  return { success: true };
}

export async function fetchThemeData() {
  return await getThemeConfig();
}
