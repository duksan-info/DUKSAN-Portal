import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildPermittedMenuSet,
  evaluateMenuAccess,
} from "../src/lib/rbac-policy";

const ROOT = join(__dirname, "..");
const readRel = (relPath: string) => readFileSync(join(ROOT, relPath), "utf-8");

describe("Server-Side RBAC & System Codes Isolation (서버 메뉴 권한 및 관리자 전용 잠금 검증)", () => {
  describe("1. 순수 RBAC 메뉴 권한 판정 엔진(buildPermittedMenuSet / evaluateMenuAccess)", () => {
    it("공지사항(P_NOTICE_01) 권한만 있는 일반 사용자는 표준원가·재무·OLAP 액션 접근이 모두 거부되어야 한다", () => {
      const permitted = buildPermittedMenuSet(
        [
          {
            code: "P_NOTICE_01",
            type: "SIDE_SUB",
            isVisible: true,
            path: "/user-dashboard/notice",
          },
        ],
        false
      );

      expect(evaluateMenuAccess(permitted, "P_NOTICE_01")).toBe(true);
      expect(evaluateMenuAccess(permitted, "STDCOST_0001")).toBe(false);
      expect(evaluateMenuAccess(permitted, "STDCOST_0006")).toBe(false);
      expect(
        evaluateMenuAccess(permitted, [
          "SIDE_SUB_INCOME_STATEMENT",
          "P_FIN_INC_01",
        ])
      ).toBe(false);
      expect(evaluateMenuAccess(permitted, "OLAP_TEST")).toBe(false);
    });

    it("손익계산서 '조회' 권한만 있는 사용자는 조회는 허용되지만 '입력/저장' 권한은 거부되어야 한다", () => {
      const viewOnlyUser = buildPermittedMenuSet(
        [
          {
            code: "SIDE_SUB_INCOME_STATEMENT",
            type: "SIDE_SUB",
            isVisible: true,
            path: "/user-dashboard/settlement/income-statement",
          },
        ],
        false
      );

      // 조회 액션(조회 또는 입력 권한 보유 시 허용)
      expect(
        evaluateMenuAccess(viewOnlyUser, [
          "SIDE_SUB_INCOME_STATEMENT",
          "P_FIN_INC_01",
          "SIDE_SUB_INCOME_STATEMENT_INPUT",
          "P_FIN_INC_02",
        ])
      ).toBe(true);

      // 입력/저장 액션(입력 메뉴 권한 보유자만 허용)
      expect(
        evaluateMenuAccess(viewOnlyUser, [
          "SIDE_SUB_INCOME_STATEMENT_INPUT",
          "P_FIN_INC_02",
        ])
      ).toBe(false);
    });

    it("모바일 전용 배치 메뉴(MOB_STDCOST_0004) 권한 보유자는 원천 프로그램(STDCOST_0004) 접근이 허용되어야 한다", () => {
      const mobileUser = buildPermittedMenuSet(
        [
          {
            code: "MOB_STDCOST_0004",
            type: "SIDE_SUB",
            isVisible: true,
            program: {
              programCode: "STDCOST_0004",
              path: "/user-dashboard/stdcost/stdcost-0004",
            },
          },
        ],
        false
      );

      expect(evaluateMenuAccess(mobileUser, "STDCOST_0004")).toBe(true);
      expect(evaluateMenuAccess(mobileUser, "STDCOST_0001")).toBe(false);
    });

    it("비노출(isVisible: false) 메뉴나 대메뉴 폴더(SIDE_MAIN)는 실행 권한으로 인정되지 않아야 한다", () => {
      const hiddenOrMain = buildPermittedMenuSet(
        [
          {
            code: "STDCOST_0002",
            type: "SIDE_SUB",
            isVisible: false,
          },
          {
            code: "SIDE_MAIN_FINANCE",
            type: "SIDE_MAIN",
            isVisible: true,
          },
        ],
        false
      );

      expect(evaluateMenuAccess(hiddenOrMain, "STDCOST_0002")).toBe(false);
      expect(evaluateMenuAccess(hiddenOrMain, "SIDE_MAIN_FINANCE")).toBe(false);
    });

    it("관리자(isAdmin: true)는 일반 메뉴에 접근 가능하되 빈 요구 조건은 Fail-Closed로 거부해야 한다", () => {
      const adminSet = buildPermittedMenuSet([], true);
      expect(evaluateMenuAccess(adminSet, "STDCOST_0016")).toBe(true);
      expect(evaluateMenuAccess(adminSet, [])).toBe(false);
    });
  });

  describe("2. 시스템 정의 코드(system-codes.ts) 관리자 콘솔(:3001) 완전 전용 잠금 검증", () => {
    it("system-codes.ts의 모든 공개 함수가 일반 USER 세션을 받지 않고 관리자 콘솔 세션만 허용해야 한다", () => {
      const sysCodesSrc = readRel("src/app/actions/system-codes.ts");

      expect(sysCodesSrc).not.toContain('getCurrentUser("USER")');
      expect(sysCodesSrc).not.toContain("await getCurrentUser()");
      expect(sysCodesSrc).toContain("await assertAdminDatabaseAccess(dbKey)");
      expect(sysCodesSrc).toContain("await requireAdminPortalSession()");

      // 사용자 포털(:3000) URL 라우트는 즉시 리다이렉트 차단되어야 함
      const userSysPageSrc = readRel(
        "src/app/user-dashboard/system/system-codes/page.tsx"
      );
      expect(userSysPageSrc).toContain('redirect("/user-dashboard?error=admin_only")');
      expect(userSysPageSrc).not.toContain("<SystemCodesScreen");
    });

    it("rbac-server.ts는 클라이언트 호출이 불가능한 서버 전용 모듈이며 포트 3000의 관리자 세션 우회를 차단해야 한다", () => {
      const rbacSrc = readRel("src/lib/rbac-server.ts");
      expect(rbacSrc).not.toMatch(/^\s*["']use server["']/m);
      expect(rbacSrc).toContain("port === 3000");
      expect(rbacSrc).toContain('getCurrentUser("ADMIN")');

      // db-config.ts 주석 및 코드에 실제 공인 IP가 하드코딩되지 않아야 함
      const dbConfigSrc = readRel("src/lib/db-config.ts");
      expect(dbConfigSrc).not.toMatch(/\b(?!127\.0\.0\.1\b)(?:\d{1,3}\.){3}\d{1,3}\b/);
    });
  });

  describe("3. 재무·실험실·시스템 액션 단일화 및 직접 URL 라우트 RBAC 적용 검증", () => {
    it("루트 중복 복사본 액션 파일들이 제거되고 모듈 표준 경로(actions/finance/*, user-auth.ts)로 단일화되어야 한다", () => {
      const removedDuplicates = [
        "src/app/actions/get-income-statements.ts",
        "src/app/actions/income-statement.ts",
        "src/app/actions/financial-position.ts",
        "src/app/actions/logout.ts",
      ];
      for (const rel of removedDuplicates) {
        expect(existsSync(join(ROOT, rel))).toBe(false);
      }
    });

    it("손익계산서·재무상태표·OLAP·프로그램명 수정 Server Actions가 모두 메뉴 권한을 검증해야 한다", () => {
      const filesToCheck = [
        "src/app/actions/finance/get-income-statements.ts",
        "src/app/actions/finance/income-statement.ts",
        "src/app/actions/finance/financial-position.ts",
      ];

      for (const rel of filesToCheck) {
        const code = readRel(rel);
        expect(code).toContain("loadUserPermittedMenus");
        expect(code).toContain("evaluateMenuAccess");
      }

      const olapCode = readRel("src/app/actions/lab/olap-test.ts");
      expect(olapCode).toContain("verifyMenuPermission");
      expect(olapCode).toContain("OLAP_TEST");

      const userMenusCode = readRel("src/app/actions/user-menus.ts");
      expect(userMenusCode).toContain('evaluateMenuAccess(permitted, ["PRG_SYS_001"])');
    });

    it("사용자 포털 하위 페이지 라우트(page.tsx)가 직접 URL 진입 시 requirePageMenuPermission을 강제해야 한다", () => {
      const pageFiles = [
        "src/app/user-dashboard/page.tsx",
        "src/app/user-dashboard/settlement/income-statement/page.tsx",
        "src/app/user-dashboard/settlement/income-statement-input/page.tsx",
        "src/app/user-dashboard/settlement/financial-position/page.tsx",
        "src/app/user-dashboard/settlement/financial-position-input/page.tsx",
        "src/app/user-dashboard/lab/olap-test/page.tsx",
      ];

      for (const rel of pageFiles) {
        const src = readRel(rel);
        expect(src).toContain("requirePageMenuPermission");
      }
    });
  });
});
