"use server";

import { getPrisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { enrichMenusWithThreeTier, buildThreeTierTreeFromMenus } from "@/lib/menu-tree";

export type AccessibleMenu = {
  id: string;
  code: string;
  name: string;
  type: string;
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
  name: string;
  type?: "FUNCTION" | "PROCESS" | "PROGRAM";
  path?: string | null;
  icon?: string | null;
  sortOrder?: number;
  children?: TreeNode[];
};

/**
 * 3-Tier ERP 메뉴 관리(기능 -> 프로세스 -> 프로그램)에서 정의된 전체 트리를
 * 사용자의 그룹 권한 및 개별 권한을 엄격히 체크하여 제공합니다.
 */
export async function getAccessibleMenuTree(): Promise<TreeNode[]> {
  try {
    const currentUser = (await getCurrentUser("USER")) || (await getCurrentUser("ADMIN")) || (await getCurrentUser());
    if (!currentUser) return [];

    const db = getPrisma(currentUser.database ?? "default");

    // 1. OLAP 및 실험실 표준 3-Tier 데이터 동기화 보장
    try {
      const { ensureOlapMenuAndProgram } = await import("@/app/actions/admin-programs");
      await ensureOlapMenuAndProgram(db, currentUser.database ?? "default");
    } catch (e) {
      console.error("[UserMenus] Failed to ensure OLAP menu/program:", e);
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

    // 4. 권한에 따른 메뉴(프로그램) 필터링
    const isMenuPermitted = (m: (typeof allMenus)[number]) => {
      if (isAdmin) return true;
      return (
        allowedMenuIdSet.has(m.id) ||
        allowedCodeSet.has(m.code) ||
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

    const db = getPrisma(currentUser.database ?? "default");

    // OLAP 대메뉴 및 OLAP_TEST 프로그램 기본 등록 및 권한 보장
    try {
      const { ensureOlapMenuAndProgram } = await import("@/app/actions/admin-programs");
      await ensureOlapMenuAndProgram(db);
    } catch (e) {
      console.error("[UserMenus] Failed to ensure OLAP menu/program:", e);
    }

    // 관리자(ADMIN)는 전체 활성 프로그램 자동 허용
    if (currentUser.role === "ADMIN") {
      const allMenus = await db.menu.findMany({
        where: { isVisible: true },
        include: { function: true, process: true, program: true },
        orderBy: [{ type: "asc" }, { sortOrder: "asc" }],
      });
      return allMenus
        .filter((m) => !m.type.includes("MAIN"))
        .map((m) => ({
          id: m.id,
          code: m.code,
          name: m.name,
          type: m.type,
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
      menuMap.set(m.id, {
        id: m.id,
        code: m.code,
        name: m.name,
        type: m.type,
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
      menuMap.set(m.id, {
        id: m.id,
        code: m.code,
        name: m.name,
        type: m.type,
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
    const currentUser = (await getCurrentUser("USER")) || (await getCurrentUser("ADMIN")) || (await getCurrentUser());
    if (!currentUser) {
      return { success: false, error: "로그인이 필요합니다." };
    }

    const db = getPrisma(currentUser.database ?? "default");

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
              { code: "GRP_SYSTEM" },
              { code: "GRP_ADMIN" },
              { code: "ADMIN" },
              { code: { startsWith: "GRP_ADMIN_" } },
              { description: { contains: "관리자 콘솔" } },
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

    const { revalidatePath } = await import("next/cache");
    revalidatePath("/user-dashboard");
    revalidatePath("/admin/menus");
    return { success: true, count: validRows.length };
  } catch (error) {
    console.error("Failed to save program grid rows to database:", error);
    return { success: false, error: "데이터베이스 저장 중 오류가 발생했습니다." };
  }
}
