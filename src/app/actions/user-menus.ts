"use server";

import { getPrisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import {
  enrichMenusWithThreeTier,
  buildThreeTierTreeFromMenus,
  normalizeProgramCode,
} from "@/lib/menu-tree";
import {
  evaluateMenuAccess,
  invalidateRbacCache,
  loadUserPermittedMenus,
  RBAC_FORBIDDEN_MENU_MESSAGE,
  SYSTEM_ADMIN_GROUP_CODES,
} from "@/lib/rbac-server";

const ADMIN_CONSOLE_ONLY_CODES = new Set(["SYS_CODE_001", "PGM_SYS_CODE_001"]);
const RETIRED_TEST_MENU_CODES = new Set([
  "OLAP_TEST",
  "SIDE_SUB_OLAP_TEST",
  "PGM_OLAP_TEST",
  "SIDE_OLAP",
]);

function isExcludedFromUserPortal(code: string, normCode?: string | null, path?: string | null): boolean {
  const upper = code.toUpperCase();
  const normUpper = normCode?.toUpperCase() || "";
  return (
    ADMIN_CONSOLE_ONLY_CODES.has(upper) ||
    RETIRED_TEST_MENU_CODES.has(upper) ||
    Boolean(normUpper && (ADMIN_CONSOLE_ONLY_CODES.has(normUpper) || RETIRED_TEST_MENU_CODES.has(normUpper))) ||
    Boolean(path?.includes("/system/system-codes")) ||
    path === "/user-dashboard/lab/olap-test"
  );
}

export type AccessibleMenu = {
  id: string;
  code: string;
  programCode?: string | null;
  name: string;
  type: string;
  appType?: string;
  parentId: string | null;
  path: string | null;
  icon: string | null;
  sortOrder: number;
  functionId?: string | null;
  functionName?: string | null;
  processId?: string | null;
  processName?: string | null;
  programId?: string | null;
};

export type TreeNode = {
  id: string;
  code: string;
  programCode?: string | null;
  name: string;
  type?: "FUNCTION" | "PROCESS" | "PROGRAM";
  appType?: string;
  path?: string | null;
  icon?: string | null;
  sortOrder?: number;
  children?: TreeNode[];
};

const mobileSeedCheckedDbs = new Set<string>();

/**
 * 모바일 전용 대메뉴(AppType = 'Mobile', 예: '모바일')가 존재하지만 아직 하위 프로세스/메뉴가 없을 때
 * 최초 1회 대표 능동형 조회 프로그램(손익계산서, 표준원가 차이분석, ERP 품목 마스터 조회)을 기본 배치합니다.
 * 이후 관리자가 '시스템 메뉴 관리'에서 자유롭게 추가/삭제/편집할 수 있습니다.
 */
async function ensureMobileStarterMenus(db: ReturnType<typeof getPrisma>, dbKey: string) {
  if (mobileSeedCheckedDbs.has(dbKey)) return;
  try {
    const seedKey = "MOBILE_MENU_STARTER_SEEDED_V1";
    const alreadySeeded = await db.systemSetting.findUnique({ where: { key: seedKey } });
    if (alreadySeeded) {
      mobileSeedCheckedDbs.add(dbKey);
      return;
    }

    let mobileFunc = await db.menuFunction.findFirst({
      where: { appType: "Mobile", isVisible: true },
      orderBy: { sortOrder: "asc" },
    });

    if (!mobileFunc) {
      const byName = await db.menuFunction.findFirst({
        where: { functionName: "모바일" },
      });
      if (byName) {
        mobileFunc = await db.menuFunction.update({
          where: { functionId: byName.functionId },
          data: { appType: "Mobile", isVisible: true },
        });
      }
    }

    if (!mobileFunc) {
      mobileSeedCheckedDbs.add(dbKey);
      return;
    }

    const existingMobMenus = await db.menu.count({
      where: { functionId: mobileFunc.functionId, isVisible: true },
    });

    if (existingMobMenus === 0) {
      const finProcId = "PROC_MOB_FINANCE";
      const costProcId = "PROC_MOB_STDCOST";

      await db.menuProcess.upsert({
        where: { processId: finProcId },
        update: { functionId: mobileFunc.functionId, processName: "경영/재무 현황", processSort: 1 },
        create: {
          processId: finProcId,
          functionId: mobileFunc.functionId,
          processName: "경영/재무 현황",
          wordName: "경영/재무 현황",
          processSort: 1,
        },
      });

      await db.menuProcess.upsert({
        where: { processId: costProcId },
        update: { functionId: mobileFunc.functionId, processName: "원가/품목 조회", processSort: 2 },
        create: {
          processId: costProcId,
          functionId: mobileFunc.functionId,
          processName: "원가/품목 조회",
          wordName: "원가/품목 조회",
          processSort: 2,
        },
      });

      const starterSpecs = [
        {
          targetCode: "SIDE_SUB_INCOME_STATEMENT",
          mobCode: "MOB_SIDE_SUB_INCOME_STATEMENT",
          fallbackName: "손익계산서",
          fallbackPath: "/user-dashboard/settlement/income-statement",
          processId: finProcId,
          sortOrder: 1,
        },
        {
          targetCode: "STDCOST_0004",
          mobCode: "MOB_STDCOST_0004",
          fallbackName: "표준원가 대 실제원가 차이분석",
          fallbackPath: "/user-dashboard/stdcost/stdcost-0004",
          processId: costProcId,
          sortOrder: 1,
        },
        {
          targetCode: "STDCOST_0005",
          mobCode: "MOB_STDCOST_0005",
          fallbackName: "ERP 품목 마스터 조회 (duksan_TDAItem)",
          fallbackPath: "/user-dashboard/stdcost/stdcost-0005",
          processId: costProcId,
          sortOrder: 2,
        },
      ];

      const allAdminGroups = await db.permissionGroup.findMany({
        where: { code: { in: ["GRP_SYSTEM", "GRP_ADMIN", "ADMIN", "GRP_COMMON", "GRP_FINANCE"] } },
        select: { id: true },
      });

      for (const spec of starterSpecs) {
        const srcProg = await db.program.findUnique({ where: { programCode: spec.targetCode } });
        const srcMenu = await db.menu.findFirst({
          where: { code: spec.targetCode },
          include: { groupPermissions: true },
        });

        const created = await db.menu.upsert({
          where: { code: spec.mobCode },
          update: {
            functionId: mobileFunc.functionId,
            processId: spec.processId,
            programId: srcProg?.programId || srcMenu?.programId || null,
            isVisible: true,
          },
          create: {
            code: spec.mobCode,
            name: srcProg?.programName || srcMenu?.name || spec.fallbackName,
            type: "SIDE_SUB",
            category: srcProg?.category || srcMenu?.category || "common",
            path: srcProg?.path || srcMenu?.path || spec.fallbackPath,
            icon: srcProg?.icon || srcMenu?.icon || "BarChart3",
            sortOrder: spec.sortOrder,
            functionId: mobileFunc.functionId,
            processId: spec.processId,
            programId: srcProg?.programId || srcMenu?.programId || null,
            isVisible: true,
          },
        });

        const groupIds = new Set<string>(allAdminGroups.map((g) => g.id));
        if (srcMenu?.groupPermissions) {
          for (const gp of srcMenu.groupPermissions) groupIds.add(gp.groupId);
        }
        for (const gid of groupIds) {
          await db.groupMenuPermission
            .upsert({
              where: { groupId_menuId: { groupId: gid, menuId: created.id } },
              update: {},
              create: { groupId: gid, menuId: created.id },
            })
            .catch(() => {});
        }
      }
    }

    await db.systemSetting.upsert({
      where: { key: seedKey },
      update: { value: "true" },
      create: { key: seedKey, value: "true" },
    });
    mobileSeedCheckedDbs.add(dbKey);
  } catch (err) {
    console.warn("[UserMenus] ensureMobileStarterMenus skipped:", err);
  }
}

/**
 * 3-Tier ERP 메뉴 관리(기능 -> 프로세스 -> 프로그램)에서 정의된 전체 트리를
 * 사용자의 그룹 권한 및 개별 권한을 엄격히 체크하여 제공합니다.
 */
export async function getAccessibleMenuTree(): Promise<TreeNode[]> {
  try {
    const currentUser = (await getCurrentUser("USER")) || (await getCurrentUser("ADMIN")) || (await getCurrentUser());
    if (!currentUser) return [];

    const dbKey = currentUser.database ?? "default";
    const db = getPrisma(dbKey);

    // 1. 기본 프로그램 인프라 + 모바일 기본 메뉴 동기화 보장
    try {
      const { ensureBaseProgramInfrastructure } = await import("@/app/actions/admin-programs");
      await ensureBaseProgramInfrastructure(db, dbKey);
      await ensureMobileStarterMenus(db, dbKey);
    } catch (e) {
      console.error("[UserMenus] Failed to ensure base/mobile menu/program:", e);
    }

    const isAdmin = currentUser.role === "ADMIN";

    // 2. 권한 확인 (사용자 그룹 권한 + 개별 직접 권한)
    const allowedMenuIdSet = new Set<string>();
    const allowedCodeSet = new Set<string>();
    const allowedProgramIdSet = new Set<string>();

    if (!isAdmin) {
      // (1) 사용자가 속한 권한 그룹 조회
      const userGroups = await db.userGroupAssignment.findMany({
        where: { userId: currentUser.id },
        select: { groupId: true },
      });
      const groupIds = userGroups.map((g) => g.groupId);

      // (2) 그룹에 부여된 메뉴 권한 조회
      const groupPerms = groupIds.length > 0
        ? await db.groupMenuPermission.findMany({
            where: { groupId: { in: groupIds } },
            select: { menuId: true },
          })
        : [];

      // (3) 사용자에게 직접 부여된 메뉴 권한 조회
      const userPerms = await db.userMenuPermission.findMany({
        where: { userId: currentUser.id },
        select: { menuId: true },
      });

      for (const p of groupPerms) allowedMenuIdSet.add(p.menuId);
      for (const p of userPerms) allowedMenuIdSet.add(p.menuId);

      // (4) 허용된 메뉴의 코드 및 프로그램ID 조회 (ID 불일치 방지)
      if (allowedMenuIdSet.size > 0) {
        const allowedMenus = await db.menu.findMany({
          where: { id: { in: Array.from(allowedMenuIdSet) } },
          select: { id: true, code: true, programId: true },
        });
        for (const m of allowedMenus) {
          if (m.code) allowedCodeSet.add(m.code);
          if (m.programId) allowedProgramIdSet.add(m.programId);
        }
      }
    }

    // 3. 3-Tier ERP 메뉴 구조 데이터 조회 (MenuFunction -> MenuProcess -> Menu)
    const [functions, processes, allMenus] = await Promise.all([
      db.menuFunction.findMany({
        where: { isVisible: true },
        orderBy: [{ sortOrder: "asc" }, { functionCode: "asc" }],
      }),
      db.menuProcess.findMany({
        orderBy: [{ processSort: "asc" }, { processName: "asc" }],
      }),
      db.menu.findMany({
        where: { isVisible: true },
        include: { program: true },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      }),
    ]);

    // 4. 권한에 따른 메뉴(프로그램) 필터링 (관리자 콘솔 전용 SYS_CODE_001 및 폐기된 테스트 화면 제외)
    const isMenuPermitted = (m: (typeof allMenus)[number]) => {
      const normCode = normalizeProgramCode(m.code, m.program?.programCode);
      if (isExcludedFromUserPortal(m.code, normCode, m.path || m.program?.path)) {
        return false;
      }
      if (isAdmin) return true;
      return (
        allowedMenuIdSet.has(m.id) ||
        allowedCodeSet.has(m.code) ||
        (Boolean(normCode) && allowedCodeSet.has(normCode)) ||
        (Boolean(m.programId) && allowedProgramIdSet.has(m.programId!))
      );
    };

    const permittedMenus = allMenus.filter(isMenuPermitted);

    // 5. 공통 3-Tier 트리 빌더로 관리자 권한 설정 UI와 100% 동일한 계층 생성
    const enriched = enrichMenusWithThreeTier({
      menus: permittedMenus,
      functions,
      processes,
    });

    return buildThreeTierTreeFromMenus(enriched);
  } catch (error) {
    console.warn("[UserMenus] getAccessibleMenuTree failed:", error instanceof Error ? error.message : error);
    return [];
  }
}

export async function getAccessibleMenus(): Promise<AccessibleMenu[]> {
  try {
    const currentUser = (await getCurrentUser("USER")) || (await getCurrentUser("ADMIN")) || (await getCurrentUser());
    if (!currentUser) return [];

    const dbKey = currentUser.database ?? "default";
    const db = getPrisma(dbKey);

    // 기본 프로그램 인프라 및 모바일 기본 프로그램 등록 보장
    try {
      const { ensureBaseProgramInfrastructure } = await import("@/app/actions/admin-programs");
      await ensureBaseProgramInfrastructure(db, dbKey);
      await ensureMobileStarterMenus(db, dbKey);
    } catch (e) {
      console.error("[UserMenus] Failed to ensure base/mobile menu/program:", e);
    }

    // 관리자(ADMIN)는 전체 활성 프로그램 자동 허용
    if (currentUser.role === "ADMIN") {
      const allMenus = await db.menu.findMany({
        where: { isVisible: true },
        include: { function: true, process: true, program: true },
        orderBy: [{ type: "asc" }, { sortOrder: "asc" }],
      });
      return allMenus
        .filter((m) => {
          if (m.type.includes("MAIN")) return false;
          const norm = normalizeProgramCode(m.code, m.program?.programCode);
          if (isExcludedFromUserPortal(m.code, norm, m.path || m.program?.path)) {
            return false;
          }
          return true;
        })
        .map((m) => ({
          id: m.id,
          code: m.code,
          programCode: normalizeProgramCode(m.code, m.program?.programCode),
          name: m.name,
          type: m.type,
          appType: m.function?.appType || "Web",
          parentId: m.parentId,
          path: m.path || (m.program ? m.program.path : null),
          icon: m.icon || (m.program ? m.program.icon : null),
          sortOrder: m.sortOrder,
          functionId: m.functionId,
          functionName: m.function ? m.function.functionName : null,
          processId: m.processId,
          processName: m.process ? m.process.processName : null,
          programId: m.programId,
        }));
    }

    // 1. 사용자가 속한 권한 그룹들의 메뉴 조회
    const userGroups = await db.userGroupAssignment.findMany({
      where: { userId: currentUser.id },
      select: { groupId: true },
    });
    const groupIds = userGroups.map((g) => g.groupId);

    const groupPermissions = groupIds.length > 0
      ? await db.groupMenuPermission.findMany({
          where: { groupId: { in: groupIds } },
          include: {
            menu: {
              include: { function: true, process: true, program: true },
            },
          },
        })
      : [];

    // 2. 사용자 개별 직접 부여 권한 조회
    const individualPermissions = await db.userMenuPermission.findMany({
      where: { userId: currentUser.id },
      include: {
        menu: {
          include: { function: true, process: true, program: true },
        },
      },
    });

    // 3. 그룹 권한과 개별 권한 병합 (중복 제거, 활성 프로그램만 포함)
    const menuMap = new Map<string, AccessibleMenu>();
    for (const p of groupPermissions) {
      const m = p.menu;
      if (!m || m.type.includes("MAIN") || m.isVisible === false) continue;
      const norm = normalizeProgramCode(m.code, m.program?.programCode);
      if (isExcludedFromUserPortal(m.code, norm, m.path || m.program?.path)) {
        continue;
      }
      menuMap.set(m.id, {
        id: m.id,
        code: m.code,
        programCode: normalizeProgramCode(m.code, m.program?.programCode),
        name: m.name,
        type: m.type,
        appType: m.function?.appType || "Web",
        parentId: m.parentId,
        path: m.path || (m.program ? m.program.path : null),
        icon: m.icon || (m.program ? m.program.icon : null),
        sortOrder: m.sortOrder,
        functionId: m.functionId,
        functionName: m.function ? m.function.functionName : null,
        processId: m.processId,
        processName: m.process ? m.process.processName : null,
        programId: m.programId,
      });
    }
    for (const p of individualPermissions) {
      const m = p.menu;
      if (!m || m.type.includes("MAIN") || m.isVisible === false) continue;
      const norm = normalizeProgramCode(m.code, m.program?.programCode);
      if (isExcludedFromUserPortal(m.code, norm, m.path || m.program?.path)) {
        continue;
      }
      menuMap.set(m.id, {
        id: m.id,
        code: m.code,
        programCode: normalizeProgramCode(m.code, m.program?.programCode),
        name: m.name,
        type: m.type,
        appType: m.function?.appType || "Web",
        parentId: m.parentId,
        path: m.path || (m.program ? m.program.path : null),
        icon: m.icon || (m.program ? m.program.icon : null),
        sortOrder: m.sortOrder,
        functionId: m.functionId,
        functionName: m.function ? m.function.functionName : null,
        processId: m.processId,
        processName: m.process ? m.process.processName : null,
        programId: m.programId,
      });
    }

    const menus = Array.from(menuMap.values());

    // Sort them
    return menus.sort((a, b) => {
      if (a.type !== b.type) return a.type.localeCompare(b.type);
      return a.sortOrder - b.sortOrder;
    });
  } catch (error) {
    console.warn("[UserMenus] Database unavailable, returning empty list:", error instanceof Error ? error.message : error);
    return [];
  }
}

/**
 * 프로그램명 수정 화면에서 편집된 그리드 행들을 데이터베이스(Menu 테이블)에 영구 저장
 */
export async function saveProgramGridRows(rows: any[]) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      return { success: false, error: "로그인이 필요합니다." };
    }

    const dbKey = currentUser.database ?? "default";
    const db = getPrisma(dbKey);

    const permitted = await loadUserPermittedMenus(currentUser);
    if (!evaluateMenuAccess(permitted, ["PRG_SYS_001"])) {
      return { success: false, error: RBAC_FORBIDDEN_MENU_MESSAGE };
    }

    const isSuperAdmin =
      currentUser.userId?.toLowerCase() === "admin" ||
      currentUser.role === "ADMIN" ||
      currentUser.role === "OPERATOR";
    if (!isSuperAdmin) {
      const adminGroupAssign = await db.userGroupAssignment.findFirst({
        where: {
          userId: currentUser.userId || currentUser.id,
          group: {
            OR: [
              { code: { in: [...SYSTEM_ADMIN_GROUP_CODES] } },
              { code: { startsWith: "GRP_ADMIN_" } },
            ],
          },
        },
      });
      if (!adminGroupAssign) {
        return { success: false, error: "프로그램 수정은 시스템 관리자 권한이 필요합니다." };
      }
    }

    const validRows = rows.filter(
      (r) => (r.internalCode?.trim() || r.screenId?.trim()) && r.screenName?.trim()
    );

    if (validRows.length === 0) {
      return { success: false, error: "저장할 유효한 프로그램 데이터가 없습니다." };
    }

    await db.$transaction(async (tx) => {
      for (const row of validRows) {
        const menuCode = (row.screenId || row.internalCode).trim();
        await tx.menu.upsert({
          where: { code: menuCode },
          update: {
            name: row.screenName.trim(),
            path: row.url?.trim() || null,
          },
          create: {
            code: menuCode,
            name: row.screenName.trim(),
            type: "SIDE_SUB",
            path: row.url?.trim() || null,
            parentId: row.processName?.trim() || "SIDE_SYSTEM",
          },
        });
      }
    });

    invalidateRbacCache(dbKey);
    const { revalidatePath } = await import("next/cache");
    revalidatePath("/user-dashboard");
    revalidatePath("/admin/menus");
    return { success: true, count: validRows.length };
  } catch (error) {
    console.error("Failed to save program grid rows to database:", error);
    return { success: false, error: "데이터베이스 저장 중 오류가 발생했습니다." };
  }
}
