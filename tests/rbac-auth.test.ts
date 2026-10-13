import { describe, it, expect } from "vitest";

// DuksanBI RBAC Rules
export const ADMIN_GROUPS = ["GRP_SYSTEM", "GRP_ADMIN"];

export function isUserInAdminGroup(userGroupCodes: string[]): boolean {
  return userGroupCodes.some((code) => ADMIN_GROUPS.includes(code));
}

export function canAccessAdminPortal(user: { role: string; groupCodes: string[] } | null): boolean {
  if (!user) return false;
  if (user.role === "ADMIN") return true;
  return isUserInAdminGroup(user.groupCodes);
}

export function getRedirectForPort(port: number, pathname: string): string | null {
  // Port 3000: 사용자 포털
  if (port === 3000 || port === 3002) {
    if (pathname.startsWith("/admin") || pathname.startsWith("/login")) {
      return "/user-login";
    }
  }

  // Port 3001: 관리자 포털
  if (port === 3001 || port === 3003) {
    if (pathname.startsWith("/user-dashboard") || pathname.startsWith("/user-login") || pathname.startsWith("/user-signup")) {
      return "/login";
    }
  }

  return null;
}

describe("RBAC & Dual-Port Security Isolation (권한 및 포트 격리 검증)", () => {
  it("관리자 그룹(GRP_SYSTEM, GRP_ADMIN) 소속 사용자는 관리자 포털 접근이 승인되어야 한다", () => {
    const systemAdmin = { role: "USER", groupCodes: ["GRP_SALES", "GRP_SYSTEM"] };
    const generalAdmin = { role: "USER", groupCodes: ["GRP_ADMIN"] };
    const normalUser = { role: "USER", groupCodes: ["GRP_SALES", "GRP_PRODUCTION"] };

    expect(canAccessAdminPortal(systemAdmin)).toBe(true);
    expect(canAccessAdminPortal(generalAdmin)).toBe(true);
    expect(canAccessAdminPortal(normalUser)).toBe(false);
  });

  it("최고 관리자(role: ADMIN)는 그룹 소속 여부와 관계없이 승인되어야 한다", () => {
    const superAdmin = { role: "ADMIN", groupCodes: [] };
    expect(canAccessAdminPortal(superAdmin)).toBe(true);
  });

  it("비인증 사용자는 관리자 포털 접근이 거부되어야 한다", () => {
    expect(canAccessAdminPortal(null)).toBe(false);
  });

  it("Port 3000(사용자 포털)에서 /admin 접근 시 /user-login으로 리다이렉트되어야 한다", () => {
    expect(getRedirectForPort(3000, "/admin")).toBe("/user-login");
    expect(getRedirectForPort(3000, "/admin/users")).toBe("/user-login");
    expect(getRedirectForPort(3000, "/login")).toBe("/user-login");
    expect(getRedirectForPort(3000, "/user-dashboard")).toBeNull();
  });

  it("Port 3001(관리자 포털)에서 /user-dashboard 접근 시 /login으로 리다이렉트되어야 한다", () => {
    expect(getRedirectForPort(3001, "/user-dashboard")).toBe("/login");
    expect(getRedirectForPort(3001, "/user-login")).toBe("/login");
    expect(getRedirectForPort(3001, "/user-signup")).toBe("/login");
    expect(getRedirectForPort(3001, "/admin/dashboard")).toBeNull();
  });
});
