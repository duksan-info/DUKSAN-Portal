"use server";

import { getPrisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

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
      await ensureOlapMenuAndProgram(db);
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

    // 프로세스별 할당된 메뉴 맵
    const menusByProcessId = new Map<string, typeof allMenus>();
    // 기능별 직접 할당되었거나 프로세스가 없는 메뉴 맵
    const menusByFunctionId = new Map<string, typeof allMenus>();
    // 아직 기능 ID가 지정되지 않은 메뉴 리스트
    const unmappedMenus: typeof allMenus = [];

    for (const m of permittedMenus) {
      if (m.type.includes("MAIN")) continue; // 상위 폴더 타입 메뉴는 자체 건너뜀

      if (m.processId) {
        if (!menusByProcessId.has(m.processId)) menusByProcessId.set(m.processId, []);
        menusByProcessId.get(m.processId)!.push(m);
      } else if (m.functionId) {
        if (!menusByFunctionId.has(m.functionId)) menusByFunctionId.set(m.functionId, []);
        menusByFunctionId.get(m.functionId)!.push(m);
      } else {
        unmappedMenus.push(m);
      }
    }

    // 프로세스 부모별 하위 프로세스 맵
    const subProcessesByParentId = new Map<string, typeof processes>();
    const rootProcessesByFunctionId = new Map<string, typeof processes>();

    for (const p of processes) {
      if (p.parentProcessId) {
        if (!subProcessesByParentId.has(p.parentProcessId)) subProcessesByParentId.set(p.parentProcessId, []);
        subProcessesByParentId.get(p.parentProcessId)!.push(p);
      } else {
        if (!rootProcessesByFunctionId.has(p.functionId)) rootProcessesByFunctionId.set(p.functionId, []);
        rootProcessesByFunctionId.get(p.functionId)!.push(p);
      }
    }

    // 미배치된 메뉴들을 카테고리/이름으로 기존 기능에 지능적 매핑
    for (const m of unmappedMenus) {
      const cat = (m.category || "").toLowerCase();
      const matchedFunc = functions.find(
        (f) =>
          (cat === "lab" && (f.functionName === "실험실" || f.functionName === "OLAP")) ||
          (cat === "finance" && (f.functionName === "재무회계" || f.functionName === "회계관리")) ||
          (cat === "system" && f.functionName === "시스템관리") ||
          (cat === "sale" && f.functionName === "영업관리") ||
          f.functionCode.toLowerCase() === `fn_${cat}`
      );

      if (matchedFunc) {
        const procs = rootProcessesByFunctionId.get(matchedFunc.functionId) || [];
        if (procs.length > 0) {
          const targetProc = procs[0];
          if (!menusByProcessId.has(targetProc.processId)) menusByProcessId.set(targetProc.processId, []);
          menusByProcessId.get(targetProc.processId)!.push(m);
        } else {
          if (!menusByFunctionId.has(matchedFunc.functionId)) menusByFunctionId.set(matchedFunc.functionId, []);
          menusByFunctionId.get(matchedFunc.functionId)!.push(m);
        }
      }
    }

    // 5. 트리 노드 재귀 빌더
    function buildProcessTreeNode(proc: (typeof processes)[number]): TreeNode | null {
      const childProcs = subProcessesByParentId.get(proc.processId) || [];
      const assignedMenus = menusByProcessId.get(proc.processId) || [];

      const childrenNodes: TreeNode[] = [];

      // (1) 하위 프로세스 재귀 추가
      for (const cp of childProcs) {
        const childNode = buildProcessTreeNode(cp);
        if (childNode) childrenNodes.push(childNode);
      }

      // (2) 해당 프로세스에 배치된 프로그램(화면) 추가
      for (const m of assignedMenus) {
        childrenNodes.push({
          id: m.id,
          code: m.code,
          name: m.name,
          type: "PROGRAM",
          path: m.path || (m.program ? m.program.path : null),
          icon: m.icon || (m.program ? m.program.icon : "FileText"),
          sortOrder: m.sortOrder,
        });
      }

      // 권한 체크: 하위 노드가 전혀 없으면 사용자에게 표시하지 않음 (Pruning)
      if (childrenNodes.length === 0) {
        return null;
      }

      return {
        id: proc.processId,
        code: proc.processId,
        name: proc.processName,
        type: "PROCESS",
        children: childrenNodes,
        sortOrder: proc.processSort,
      };
    }

    // 6. 각 메뉴기능(MenuFunction)별 최상위 노드 생성
    const resultTree: TreeNode[] = [];

    for (const fn of functions) {
      const rootProcs = rootProcessesByFunctionId.get(fn.functionId) || [];
      const directMenus = menusByFunctionId.get(fn.functionId) || [];

      const functionChildren: TreeNode[] = [];

      // 프로세스 트리 노드 빌드
      for (const rp of rootProcs) {
        const procNode = buildProcessTreeNode(rp);
        if (procNode) functionChildren.push(procNode);
      }

      // 기능에 직접 속한 메뉴들
      for (const dm of directMenus) {
        functionChildren.push({
          id: dm.id,
          code: dm.code,
          name: dm.name,
          type: "PROGRAM",
          path: dm.path || (dm.program ? dm.program.path : null),
          icon: dm.icon || (dm.program ? dm.program.icon : "FileText"),
          sortOrder: dm.sortOrder,
        });
      }

      // 기능 하위에 권한 있는 메뉴가 하나도 없으면 해당 기능은 숨김 (Pruning)
      if (functionChildren.length === 0) {
        continue;
      }

      resultTree.push({
        id: fn.functionId,
        code: fn.functionCode,
        name: fn.functionName,
        type: "FUNCTION",
        sortOrder: fn.sortOrder,
        children: functionChildren,
      });
    }

    return resultTree;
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

    // 관리자(ADMIN)는 전체 메뉴 자동 허용
    if (currentUser.role === "ADMIN") {
      const allMenus = await db.menu.findMany({
        include: { function: true, process: true, program: true },
        orderBy: [{ type: "asc" }, { sortOrder: "asc" }],
      });
      return allMenus.map((m) => ({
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

    // 3. 그룹 권한과 개별 권한 병합 (중복 제거)
    const menuMap = new Map<string, AccessibleMenu>();
    for (const p of groupPermissions) {
      const m = p.menu;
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

