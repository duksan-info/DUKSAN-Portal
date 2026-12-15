"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

/* =========================================================
   Types
========================================================= */

export type BiMenuFunctionItem = {
  functionId: string;
  functionCode: string;
  functionName: string;
  sortOrder: number;
  wordName?: string | null;
  isVisible: boolean;
  appType: string;
  remark?: string | null;
  lastUserId?: string | null;
  updatedAt?: string | null;
  isNew?: boolean;
};

export type BiMenuProcessItem = {
  processId: string;
  functionId: string;
  parentProcessId?: string | null;
  processName: string;
  processSort: number;
  wordName?: string | null;
  defaultProgramId?: string | null;
  defaultProgramName?: string | null;
  remark?: string | null;
  isNew?: boolean;
};

export type BiProgramItem = {
  programId: string;
  programCode: string;
  programName: string;
  category?: string | null;
  path: string;
  icon?: string | null;
  description?: string | null;
  isActive: boolean;
  isAssigned?: boolean;
};

export type BiAssignedProgramItem = {
  menuId: string;
  functionId: string;
  processId: string;
  programId: string;
  programCode: string;
  programName: string;
  path: string;
  icon?: string | null;
  sortOrder: number;
};

export type BiProgramCatalogCategory = {
  category: string;
  categoryName: string;
  programs: BiProgramItem[];
};

/* =========================================================
   Tab 1: 메뉴기능등록 (DuksanBI Menu Function Registry)
========================================================= */

export async function getBiMenuFunctions(filterName?: string): Promise<BiMenuFunctionItem[]> {
  const currentUser = await getCurrentUser("ADMIN");
  const db = getPrisma(currentUser?.database ?? "default");

  try {
    if (!currentUser || currentUser.role === "USER") return [];
    const { ensureBaseProgramInfrastructure } = await import("@/app/actions/admin-programs");
    await ensureBaseProgramInfrastructure(db, currentUser.database ?? "default");

    const q = filterName?.trim();
    const list = await db.menuFunction.findMany({
      where: q
        ? {
            OR: [
              { functionName: { contains: q } },
              { wordName: { contains: q } },
            ],
          }
        : undefined,
      orderBy: [{ sortOrder: "asc" }, { functionCode: "asc" }],
    });

    return list.map((f) => ({
      functionId: f.functionId,
      functionCode: f.functionCode,
      functionName: f.functionName,
      sortOrder: f.sortOrder,
      wordName: f.wordName || f.functionName,
      isVisible: f.isVisible,
      appType: f.appType,
      remark: f.remark,
      lastUserId: f.lastUserId,
      updatedAt: f.updatedAt.toISOString().slice(0, 19).replace("T", " "),
    }));
  } catch (err) {
    console.error("Failed to getBiMenuFunctions:", err);
    return [];
  }
}

export async function saveBiMenuFunctions(
  items: BiMenuFunctionItem[]
): Promise<{ success: boolean; error?: string }> {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    for (const item of items) {
      const name = (item.functionName || "").trim();
      if (!name) continue;

      const code = (item.functionCode || "").trim() || `FN_${Date.now()}`;
      const sort = Number(item.sortOrder) || 1000;
      const wordName = (item.wordName ?? "").trim() || name;
      const isVisible = Boolean(item.isVisible);
      const appType = item.appType || "Web";
      const remark = item.remark || "";
      const lastUserId = currentUser.email || currentUser.userId;

      if (item.isNew || !item.functionId) {
        const functionId = item.functionId?.trim() || `FN_${code.toUpperCase().replace(/[^A-Z0-9_]/g, "")}`;
        await db.menuFunction.create({
          data: {
            functionId,
            functionCode: code,
            functionName: name,
            sortOrder: sort,
            wordName,
            isVisible,
            appType,
            remark,
            lastUserId,
          },
        });
      } else {
        await db.menuFunction.update({
          where: { functionId: item.functionId },
          data: {
            functionName: name,
            sortOrder: sort,
            wordName,
            isVisible,
            appType,
            remark,
            lastUserId,
          },
        });
      }
    }

    revalidatePath("/admin/menus");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err: unknown) {
    console.error("Failed to saveBiMenuFunctions:", err);
    return { success: false, error: err instanceof Error ? err.message : "저장 실패" };
  }
}

export async function deleteBiMenuFunction(
  functionId: string
): Promise<{ success: boolean; error?: string }> {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    await db.$transaction(async (tx) => {
      // Unlink menus
      await tx.menu.updateMany({
        where: { functionId },
        data: { functionId: null, processId: null },
      });
      // Delete processes
      await tx.menuProcess.deleteMany({
        where: { functionId },
      });
      // Delete function
      await tx.menuFunction.delete({
        where: { functionId },
      });
    });

    revalidatePath("/admin/menus");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err: unknown) {
    console.error("Failed to deleteBiMenuFunction:", err);
    return { success: false, error: err instanceof Error ? err.message : "삭제 실패" };
  }
}

/* =========================================================
   Tab 2: 메뉴프로세스등록 (DuksanBI Menu Process Registry)
========================================================= */

export async function getBiMenuProcesses(functionId: string): Promise<{
  allProcesses: BiMenuProcessItem[];
  rootProcesses: BiMenuProcessItem[];
}> {
  const currentUser = await getCurrentUser("ADMIN");
  const db = getPrisma(currentUser?.database ?? "default");

  try {
    if (!currentUser || currentUser.role === "USER") return { allProcesses: [], rootProcesses: [] };
    const [list, programs] = await Promise.all([
      db.menuProcess.findMany({
        where: { functionId },
        orderBy: [{ processSort: "asc" }, { processName: "asc" }],
      }),
      db.program.findMany({
        where: { isActive: true },
        select: { programId: true, programName: true },
      }),
    ]);

    const progMap = new Map(programs.map((p) => [p.programId, p.programName]));

    const allProcesses: BiMenuProcessItem[] = list.map((p) => ({
      processId: p.processId,
      functionId: p.functionId,
      parentProcessId: p.parentProcessId,
      processName: p.processName,
      processSort: p.processSort,
      wordName: p.wordName || p.processName,
      defaultProgramId: p.defaultProgramId,
      defaultProgramName: p.defaultProgramId ? progMap.get(p.defaultProgramId) || p.defaultProgramId : null,
      remark: p.remark,
    }));

    const rootProcesses = allProcesses.filter((p) => !p.parentProcessId);

    return { allProcesses, rootProcesses };
  } catch (err) {
    console.error("Failed to getBiMenuProcesses:", err);
    return { allProcesses: [], rootProcesses: [] };
  }
}

export async function saveBiMenuProcesses(
  functionId: string,
  items: BiMenuProcessItem[]
): Promise<{ success: boolean; error?: string }> {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    for (const item of items) {
      const name = (item.processName || "").trim();
      if (!name) continue;

      const sort = Number(item.processSort) || 1;
      const wordName = (item.wordName ?? "").trim() || name;
      const parent = item.parentProcessId?.trim() || null;
      const defPgm = item.defaultProgramId?.trim() || null;
      const remark = item.remark || "";

      if (item.isNew || !item.processId) {
        const processId = `PROC_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
        await db.menuProcess.create({
          data: {
            processId,
            functionId,
            parentProcessId: parent,
            processName: name,
            processSort: sort,
            wordName,
            defaultProgramId: defPgm,
            remark,
          },
        });
      } else {
        await db.menuProcess.update({
          where: { processId: item.processId },
          data: {
            processName: name,
            parentProcessId: parent,
            processSort: sort,
            wordName,
            defaultProgramId: defPgm,
            remark,
          },
        });
      }
    }

    revalidatePath("/admin/menus");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err: unknown) {
    console.error("Failed to saveBiMenuProcesses:", err);
    return { success: false, error: err instanceof Error ? err.message : "저장 실패" };
  }
}

export async function deleteBiMenuProcess(
  processId: string
): Promise<{ success: boolean; error?: string }> {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    await db.$transaction(async (tx) => {
      // Find all child process ids
      const children = await tx.menuProcess.findMany({
        where: { parentProcessId: processId },
        select: { processId: true },
      });
      const idsToDelete = [processId, ...children.map((c) => c.processId)];

      // Unlink menus
      await tx.menu.updateMany({
        where: { processId: { in: idsToDelete } },
        data: { processId: null },
      });

      // Delete child processes then parent process
      await tx.menuProcess.deleteMany({
        where: { processId: { in: idsToDelete } },
      });
    });

    revalidatePath("/admin/menus");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err: unknown) {
    console.error("Failed to deleteBiMenuProcess:", err);
    return { success: false, error: err instanceof Error ? err.message : "삭제 실패" };
  }
}

/* =========================================================
   Tab 3: 메뉴등록 (DuksanBI Menu Program Mapping)
========================================================= */

export async function getBiMenuProgramTree(functionId?: string): Promise<{
  functions: BiMenuFunctionItem[];
  processes: BiMenuProcessItem[];
  assignedPrograms: BiAssignedProgramItem[];
}> {
  const currentUser = await getCurrentUser("ADMIN");
  const db = getPrisma(currentUser?.database ?? "default");

  try {
    if (!currentUser || currentUser.role === "USER") return { functions: [], processes: [], assignedPrograms: [] };
    const isAll = !functionId || functionId === "ALL";

    await db.$executeRaw`
      UPDATE dbo.DuksanPortal_Menu
      SET sortOrder = 1
      WHERE code = 'STDCOST_0005' AND sortOrder = 3
    `.catch(() => {});

    const [allFuncs, procs, menus] = await Promise.all([
      db.menuFunction.findMany({
        where: isAll ? { isVisible: true } : { functionId, isVisible: true },
        orderBy: [{ sortOrder: "asc" }, { functionCode: "asc" }],
      }),
      db.menuProcess.findMany({
        where: isAll ? undefined : { functionId },
        orderBy: [{ processSort: "asc" }, { processName: "asc" }],
      }),
      db.menu.findMany({
        where: isAll
          ? { processId: { not: null } }
          : { functionId, processId: { not: null } },
        include: { program: true },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      }),
    ]);

    const functions: BiMenuFunctionItem[] = allFuncs.map((f) => ({
      functionId: f.functionId,
      functionCode: f.functionCode,
      functionName: f.functionName,
      sortOrder: f.sortOrder,
      wordName: f.wordName || f.functionName,
      isVisible: f.isVisible,
      appType: f.appType,
      remark: f.remark,
      lastUserId: f.lastUserId,
      updatedAt: f.updatedAt.toISOString().slice(0, 19).replace("T", " "),
    }));

    const processes: BiMenuProcessItem[] = procs.map((p) => ({
      processId: p.processId,
      functionId: p.functionId,
      parentProcessId: p.parentProcessId,
      processName: p.processName,
      processSort: p.processSort,
      wordName: p.wordName || p.processName,
      defaultProgramId: p.defaultProgramId,
      remark: p.remark,
    }));

    const assignedPrograms: BiAssignedProgramItem[] = menus
      .filter((m) => Boolean(m.processId))
      .map((m) => ({
        menuId: m.id,
        functionId: m.functionId!,
        processId: m.processId!,
        programId: m.programId || m.id,
        programCode: m.program?.programCode || m.code,
        programName: m.name,
        path: m.path || m.program?.path || "",
        icon: m.icon || m.program?.icon || "AppWindow",
        sortOrder: m.sortOrder,
      }));

    return { functions, processes, assignedPrograms };
  } catch (err) {
    console.error("Failed to getBiMenuProgramTree:", err);
    return { functions: [], processes: [], assignedPrograms: [] };
  }
}

export async function createBiMenuProcess(data: {
  functionId: string;
  processName: string;
  parentProcessId?: string | null;
}): Promise<{ success: boolean; process?: BiMenuProcessItem; error?: string }> {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    const name = data.processName.trim();
    if (!name) return { success: false, error: "프로세스 폴더명을 입력해 주세요." };

    const parentId = data.parentProcessId?.trim() || null;
    const siblings = await db.menuProcess.findMany({
      where: { functionId: data.functionId, parentProcessId: parentId },
    });
    const maxSort = siblings.reduce((max, s) => Math.max(max, s.processSort || 0), 0);

    const safeFuncSuffix = data.functionId.replace(/^FN_/, "").toUpperCase().slice(0, 8);
    const randSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
    const processId = `PROC_${safeFuncSuffix}_${Date.now().toString(36).toUpperCase()}_${randSuffix}`;

    const created = await db.menuProcess.create({
      data: {
        processId,
        functionId: data.functionId,
        parentProcessId: parentId,
        processName: name,
        processSort: maxSort + 1,
        wordName: name,
        remark: "",
      },
    });

    revalidatePath("/admin/menus");
    revalidatePath("/user-dashboard");

    return {
      success: true,
      process: {
        processId: created.processId,
        functionId: created.functionId,
        parentProcessId: created.parentProcessId,
        processName: created.processName,
        processSort: created.processSort,
        wordName: created.wordName,
        defaultProgramId: created.defaultProgramId,
        remark: created.remark,
      },
    };
  } catch (err: unknown) {
    console.error("Failed to createBiMenuProcess:", err);
    return { success: false, error: err instanceof Error ? err.message : "프로세스 폴더 생성 실패" };
  }
}

export async function renameBiMenuProcess(data: {
  processId: string;
  processName: string;
}): Promise<{ success: boolean; error?: string }> {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    const name = data.processName.trim();
    if (!name) return { success: false, error: "변경할 폴더명을 입력해 주세요." };

    await db.menuProcess.update({
      where: { processId: data.processId },
      data: {
        processName: name,
        wordName: name,
      },
    });

    revalidatePath("/admin/menus");
    revalidatePath("/user-dashboard");

    return { success: true };
  } catch (err: unknown) {
    console.error("Failed to renameBiMenuProcess:", err);
    return { success: false, error: err instanceof Error ? err.message : "폴더명 변경 실패" };
  }
}

export async function reorderBiMenuProcess(data: {
  processId: string;
  direction: "UP" | "DOWN";
}): Promise<{ success: boolean; error?: string }> {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    const current = await db.menuProcess.findUnique({
      where: { processId: data.processId },
    });
    if (!current) return { success: false, error: "프로세스를 찾을 수 없습니다." };

    const siblings = await db.menuProcess.findMany({
      where: {
        functionId: current.functionId,
        parentProcessId: current.parentProcessId,
      },
      orderBy: [{ processSort: "asc" }, { processName: "asc" }],
    });

    const index = siblings.findIndex((s) => s.processId === current.processId);
    if (index === -1) return { success: false, error: "위치를 찾을 수 없습니다." };

    const targetIndex = data.direction === "UP" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= siblings.length) {
      return { success: true };
    }

    const reordered = [...siblings];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);

    await db.$transaction(
      reordered.map((item, idx) =>
        db.menuProcess.update({
          where: { processId: item.processId },
          data: { processSort: idx + 1 },
        })
      )
    );

    revalidatePath("/admin/menus");
    revalidatePath("/user-dashboard");

    return { success: true };
  } catch (err: unknown) {
    console.error("Failed to reorderBiMenuProcess:", err);
    return { success: false, error: err instanceof Error ? err.message : "순서 변경 실패" };
  }
}

export async function reorderBiAssignedProgram(data: {
  menuId: string;
  direction: "UP" | "DOWN";
}): Promise<{ success: boolean; error?: string }> {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    const current = await db.menu.findUnique({
      where: { id: data.menuId },
    });
    if (!current || !current.processId) return { success: false, error: "메뉴를 찾을 수 없습니다." };

    const siblings = await db.menu.findMany({
      where: {
        processId: current.processId,
      },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    });

    const index = siblings.findIndex((s) => s.id === current.id);
    if (index === -1) return { success: false, error: "위치를 찾을 수 없습니다." };

    const targetIndex = data.direction === "UP" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= siblings.length) {
      return { success: true };
    }

    const reordered = [...siblings];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);

    await db.$transaction(
      reordered.map((item, idx) =>
        db.menu.update({
          where: { id: item.id },
          data: { sortOrder: idx + 1 },
        })
      )
    );

    revalidatePath("/admin/menus");
    revalidatePath("/user-dashboard");

    return { success: true };
  } catch (err: unknown) {
    console.error("Failed to reorderBiAssignedProgram:", err);
    return { success: false, error: err instanceof Error ? err.message : "프로그램 순서 변경 실패" };
  }
}

export async function createQuickBiMenuFunction(data: {
  functionName: string;
}): Promise<{ success: boolean; function?: BiMenuFunctionItem; error?: string }> {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    const name = data.functionName.trim();
    if (!name) return { success: false, error: "메뉴기능명을 입력해 주세요." };

    const all = await db.menuFunction.findMany();
    const maxSort = all.reduce((max, f) => Math.max(max, f.sortOrder || 0), 0);
    const codeSuffix = Date.now().toString(36).toUpperCase();
    const functionId = `FN_${codeSuffix}`;

    const created = await db.menuFunction.create({
      data: {
        functionId,
        functionCode: functionId,
        functionName: name,
        sortOrder: maxSort + 10,
        wordName: name,
        isVisible: true,
        appType: "Web",
        remark: "",
      },
    });

    revalidatePath("/admin/menus");
    revalidatePath("/user-dashboard");

    return {
      success: true,
      function: {
        functionId: created.functionId,
        functionCode: created.functionCode,
        functionName: created.functionName,
        sortOrder: created.sortOrder,
        wordName: created.wordName,
        isVisible: created.isVisible,
        appType: created.appType,
        remark: created.remark,
      },
    };
  } catch (err: unknown) {
    console.error("Failed to createQuickBiMenuFunction:", err);
    return { success: false, error: err instanceof Error ? err.message : "메뉴기능 생성 실패" };
  }
}

export async function searchBiPrograms(query: {
  codeOrName?: string;
  unassignedOnly?: boolean;
  functionId?: string;
}): Promise<BiProgramItem[]> {
  const currentUser = await getCurrentUser("ADMIN");
  const db = getPrisma(currentUser?.database ?? "default");

  try {
    if (!currentUser || currentUser.role === "USER") return [];
    const q = query.codeOrName?.trim().toLowerCase();

    const [allPrograms, assignedMenus] = await Promise.all([
      db.program.findMany({
        where: { isActive: true },
        orderBy: [{ category: "asc" }, { programName: "asc" }],
      }),
      db.menu.findMany({
        where: query.functionId ? { functionId: query.functionId, processId: { not: null } } : { processId: { not: null } },
        select: { programId: true, code: true },
      }),
    ]);

    const assignedSet = new Set(
      assignedMenus.map((m) => m.programId).filter(Boolean).concat(assignedMenus.map((m) => m.code))
    );

    let filtered = allPrograms;

    if (q) {
      filtered = filtered.filter(
        (p) =>
          p.programName.toLowerCase().includes(q) ||
          p.programCode.toLowerCase().includes(q) ||
          (p.category && p.category.toLowerCase().includes(q))
      );
    }

    if (query.unassignedOnly) {
      filtered = filtered.filter((p) => !assignedSet.has(p.programId) && !assignedSet.has(p.programCode));
    }

    return filtered.map((p) => ({
      programId: p.programId,
      programCode: p.programCode,
      programName: p.programName,
      category: p.category,
      path: p.path,
      icon: p.icon,
      description: p.description,
      isActive: p.isActive,
      isAssigned: assignedSet.has(p.programId) || assignedSet.has(p.programCode),
    }));
  } catch (err) {
    console.error("Failed to searchBiPrograms:", err);
    return [];
  }
}

export async function getBiProgramCatalogMasterTree(): Promise<BiProgramCatalogCategory[]> {
  const currentUser = await getCurrentUser("ADMIN");
  const db = getPrisma(currentUser?.database ?? "default");

  const categoryNames: Record<string, string> = {
    sale: "영업관리 (Sale)",
    product: "생산관리 (Product)",
    purchase: "구매관리 (Purchase)",
    finance: "재무회계 (Finance)",
    budget: "예산관리 (Budget)",
    cost: "실제원가(재무) (Cost)",
    stdcost: "표준원가 (StdCost)",
    hr: "인사관리 (HR)",
    lab: "실험실 (Lab)",
    system: "시스템관리 (System)",
    common: "공통업무 (Common)",
  };

  try {
    // 기본 프로그램 인프라 보장
    if (!currentUser || currentUser.role === "USER") return [];
    const { ensureBaseProgramInfrastructure } = await import("@/app/actions/admin-programs");
    await ensureBaseProgramInfrastructure(db, currentUser.database ?? "default");

    const retiredTestCodes = new Set(["OLAP_TEST", "SIDE_SUB_OLAP_TEST", "PGM_OLAP_TEST", "SIDE_OLAP"]);

    // db.menu에 등록된 화면들도 db.program에 자동 동기화
    try {
      const menuPrograms = await db.menu.findMany({
        where: {
          OR: [
            { type: "PROGRAM" },
            { type: "SIDE_SUB" },
            { path: { not: null } },
          ],
        },
      });

      for (const mp of menuPrograms) {
        if (
          !mp.code ||
          mp.type.includes("MAIN") ||
          retiredTestCodes.has(mp.code.toUpperCase()) ||
          mp.path === "/user-dashboard/lab/olap-test"
        ) {
          continue;
        }
        await db.program.upsert({
          where: { programCode: mp.code },
          update: {
            programName: mp.name,
            category: mp.category,
            path: mp.path || "",
            icon: mp.icon,
            isActive: true,
          },
          create: {
            programId: `PGM_${mp.code.toUpperCase().replace(/[^A-Z0-9_]/g, "")}`,
            programCode: mp.code,
            programName: mp.name,
            category: mp.category,
            path: mp.path || "",
            icon: mp.icon,
            isActive: true,
          },
        }).catch(() => {});
      }
    } catch {}

    const programs = await db.program.findMany({
      where: { isActive: true },
      orderBy: [{ category: "asc" }, { programName: "asc" }],
    });

    const categoryMap = new Map<string, BiProgramItem[]>();

    for (const p of programs) {
      const cat = p.category?.toLowerCase() || "common";
      if (!categoryMap.has(cat)) {
        categoryMap.set(cat, []);
      }
      categoryMap.get(cat)!.push({
        programId: p.programId,
        programCode: p.programCode,
        programName: p.programName,
        category: p.category,
        path: p.path,
        icon: p.icon,
        description: p.description,
        isActive: p.isActive,
      });
    }

    const result: BiProgramCatalogCategory[] = [];
    for (const [cat, progs] of categoryMap.entries()) {
      result.push({
        category: cat,
        categoryName: categoryNames[cat] || cat.toUpperCase(),
        programs: progs,
      });
    }

    return result;
  } catch (err) {
    console.error("Failed to getBiProgramCatalogMasterTree:", err);
    return [];
  }
}

export async function assignBiProgramToProcess(data: {
  functionId: string;
  processId: string;
  programId: string;
}): Promise<{ success: boolean; error?: string }> {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    const program = await db.program.findUnique({
      where: { programId: data.programId },
    });
    if (!program) {
      return { success: false, error: "프로그램을 찾을 수 없습니다." };
    }

    // Check if already mapped to this exact process
    const existingInProcess = await db.menu.findFirst({
      where: {
        functionId: data.functionId,
        processId: data.processId,
        OR: [{ programId: program.programId }, { code: program.programCode }],
      },
    });

    if (existingInProcess) {
      return { success: true }; // already assigned
    }

    const siblings = await db.menu.findMany({
      where: { processId: data.processId },
      orderBy: { sortOrder: "desc" },
      take: 1,
    });
    const nextSort = siblings.length > 0 ? siblings[0].sortOrder + 1 : 1;

    const targetFunc = await db.menuFunction.findUnique({
      where: { functionId: data.functionId },
      select: { appType: true },
    });
    const isMobileFunc = targetFunc?.appType === "Mobile";

    // 미배치(processId == null) 상태인 기존 메뉴 레코드가 있으면 우선 재사용
    const unassignedMenu = await db.menu.findFirst({
      where: {
        processId: null,
        OR: [{ code: program.programCode }, { programId: program.programId }],
      },
    });

    // 동일 기능(functionId) 내부에서의 이동이거나, 미배치 레코드인 경우 업데이트
    const sameFuncExisting = !unassignedMenu
      ? await db.menu.findFirst({
          where: {
            functionId: data.functionId,
            OR: [{ code: program.programCode }, { programId: program.programId }],
          },
        })
      : null;

    const reusableMenu = unassignedMenu || sameFuncExisting;

    if (reusableMenu) {
      await db.menu.update({
        where: { id: reusableMenu.id },
        data: {
          functionId: data.functionId,
          processId: data.processId,
          programId: program.programId,
          name: program.programName,
          category: program.category,
          path: program.path,
          icon: program.icon || reusableMenu.icon || "AppWindow",
          sortOrder: nextSort,
          isVisible: true,
        },
      });

      try {
        const groups = await db.permissionGroup.findMany({
          where: { code: { in: ["GRP_SYSTEM", "GRP_ADMIN", "ADMIN"] } },
          select: { id: true },
        });
        for (const g of groups) {
          await db.groupMenuPermission.upsert({
            where: { groupId_menuId: { groupId: g.id, menuId: reusableMenu.id } },
            update: {},
            create: { groupId: g.id, menuId: reusableMenu.id },
          }).catch(() => {});
        }
      } catch {}

      revalidatePath("/admin/menus");
      revalidatePath("/user-dashboard");
      return { success: true };
    }

    // 다른 기능(예: PC Web 메뉴 ↔ 모바일 Mobile 메뉴)에 이미 배치되어 있다면
    // 기존 PC 메뉴 배치를 뺏지 않고 다중 배치(Multi-Placement) 레코드를 별도 생성
    const baseCode = program.programCode || `MNU_${Date.now().toString(36)}`;
    let menuCode = isMobileFunc ? `MOB_${baseCode}` : baseCode;
    const codeCollision = await db.menu.findUnique({ where: { code: menuCode } });
    if (codeCollision) {
      menuCode = `${isMobileFunc ? "MOB_" : ""}${baseCode}__${Date.now().toString(36).toUpperCase()}`;
    }

    const primaryMenu = await db.menu.findFirst({
      where: {
        OR: [{ code: program.programCode }, { programId: program.programId }],
      },
      include: { groupPermissions: true },
    });

    const newMenu = await db.menu.create({
      data: {
        code: menuCode,
        name: program.programName,
        type: "SIDE_SUB",
        category: program.category,
        path: program.path,
        icon: program.icon || "AppWindow",
        sortOrder: nextSort,
        functionId: data.functionId,
        processId: data.processId,
        programId: program.programId,
        isVisible: true,
      },
    });

    // 원본 프로그램에 부여되어 있던 그룹 권한 및 시스템 관리자 권한을 함께 승계
    try {
      const adminGroups = await db.permissionGroup.findMany({
        where: { code: { in: ["GRP_SYSTEM", "GRP_ADMIN", "ADMIN"] } },
        select: { id: true },
      });
      const groupIdSet = new Set<string>(adminGroups.map((g) => g.id));
      if (primaryMenu?.groupPermissions) {
        for (const gp of primaryMenu.groupPermissions) {
          groupIdSet.add(gp.groupId);
        }
      }
      for (const gid of groupIdSet) {
        await db.groupMenuPermission.upsert({
          where: { groupId_menuId: { groupId: gid, menuId: newMenu.id } },
          update: {},
          create: { groupId: gid, menuId: newMenu.id },
        }).catch(() => {});
      }
    } catch {}

    revalidatePath("/admin/menus");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err: unknown) {
    console.error("Failed to assignBiProgramToProcess:", err);
    return { success: false, error: err instanceof Error ? err.message : "배치 실패" };
  }
}

export async function detachBiProgramFromProcess(
  menuId: string
): Promise<{ success: boolean; error?: string }> {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    const targetMenu = await db.menu.findFirst({
      where: {
        OR: [
          { id: menuId },
          { code: menuId },
          { programId: menuId },
        ],
      },
    });

    if (!targetMenu) {
      return { success: true };
    }

    const realId = targetMenu.id;

    // 1. 권한 외래키 제약조건 충돌 방지를 위해 연결된 권한 레코드 먼저 정리
    await db.groupMenuPermission.deleteMany({
      where: { menuId: realId },
    }).catch(() => {});

    await db.userMenuPermission.deleteMany({
      where: { menuId: realId },
    }).catch(() => {});

    // 2. 프로세스 및 기능 연결 해제 (processId, functionId -> null 처리)
    // processId가 null이 되면 계층 트리와 사용자 대시보드에서 즉각 제외됨
    await db.menu.update({
      where: { id: realId },
      data: {
        processId: null,
        functionId: null,
        parentId: null,
        isVisible: false,
      },
    });

    // 3. 만약 신규 동적 생성 메뉴(MNU_, MOB_, 다중배치 __ 등)라면 레코드 완전 삭제 시도
    if (
      targetMenu.code.startsWith("MNU_") ||
      targetMenu.code.startsWith("MOB_") ||
      targetMenu.code.includes("__")
    ) {
      await db.menu.delete({
        where: { id: realId },
      }).catch(() => {});
    }

    revalidatePath("/admin/menus");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err: unknown) {
    console.error("Failed to detachBiProgramFromProcess:", err);
    return { success: false, error: err instanceof Error ? err.message : "제외 실패" };
  }
}
