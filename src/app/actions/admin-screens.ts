"use server";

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
import { getPermissionGroups } from "@/app/actions/admin-groups";
import { getThemeConfig } from "@/app/actions/theme";

export async function fetchDashboardData() {
  const [metrics, revenue, activity] = await Promise.all([
    getDashboardMetrics(),
    getRevenueRows(),
    getRecentActivity(),
  ]);
  return { metrics, revenue, activity };
}

export async function fetchAuditData() {
  return await getAuditEvents();
}

export async function fetchUsersScreenData() {
  const [users, allMenus, permissionGroups] = await Promise.all([
    getAdminUsers(),
    getMenus(),
    getPermissionGroups(),
  ]);
  return { users, allMenus, permissionGroups };
}

export async function fetchPermissionGroupsData() {
  const [groups, allMenus] = await Promise.all([
    getPermissionGroups(),
    getMenus(),
  ]);
  return { groups, allMenus };
}

export async function fetchMenusData() {
  return await getMenus();
}

export async function fetchProgramsScreenData() {
  const { getPrograms } = await import("@/app/actions/admin-programs");
  const [programs, menus] = await Promise.all([
    getPrograms(),
    getMenus(),
  ]);
  const mainMenus = menus.filter(
    (m) => (m.type.includes("MAIN") || (!m.parentId && !m.path)) && m.type !== "PROGRAM"
  );
  return { programs, mainMenus };
}

export async function fetchMenuTreeScreenData() {
  const { getMenuTreeData } = await import("@/app/actions/admin-menus");
  return await getMenuTreeData();
}

export async function fetchLoginPolicyData() {
  return await getLoginPolicy();
}

export async function updateLoginPolicyAction(policy: Partial<LoginPolicy>) {
  await saveLoginPolicy(policy);
  return { success: true };
}

export async function fetchThemeData() {
  return await getThemeConfig();
}

