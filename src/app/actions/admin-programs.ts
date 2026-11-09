"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { ensureStdCostInfrastructure } from "@/app/actions/stdcost/stdcost-setup";

export type ProgramItem = {
  id: string;
  code: string;
  name: string;
  type: string;
  category: string | null;
  parentId: string | null;
  parentName?: string | null;
  path: string | null;
  icon: string | null;
  sortOrder: number;
};

/**
 * OLAP 대메뉴 및 OLAP_TEST 프로그램 기본 데이터 보장
 */
export async function ensureOlapMenuAndProgram(
  db: ReturnType<typeof getPrisma>,
  dbKey: string = "default"
) {
  try {
    // 1. 대메뉴 SIDE_OLAP 보장
    let olapMenu = await db.menu.findFirst({
      where: {
        OR: [{ code: "SIDE_OLAP" }, { code: "OLAP" }],
      },
    });

    if (!olapMenu) {
      olapMenu = await db.menu.create({
        data: {
          code: "SIDE_OLAP",
          name: "OLAP",
          type: "SIDE_MAIN",
          category: "lab",
          icon: "BarChart3",
          sortOrder: 50,
        },
      });
    }

    // 2. 3-Tier MenuFunction / MenuProcess 보장 (실험실 -> OLAP)
    let labFunc = await db.menuFunction.findFirst({
      where: {
        OR: [
          { functionName: "실험실" },
          { functionCode: "FN_LAB" },
          { functionId: "FN_LAB" },
        ],
      },
    });

    if (!labFunc) {
      labFunc = await db.menuFunction.create({
        data: {
          functionId: "FN_LAB",
          functionCode: "FN_LAB",
          functionName: "실험실",
          sortOrder: 130,
          isVisible: true,
          remark: "실험실",
        },
      });
    }

    let olapProc = await db.menuProcess.findFirst({
      where: {
        functionId: labFunc.functionId,
        processName: "OLAP",
      },
    });

    if (!olapProc) {
      olapProc = await db.menuProcess.create({
        data: {
          processId: "PROC_LAB_OLAP",
          functionId: labFunc.functionId,
          processName: "OLAP",
          processSort: 1,
        },
      });
    }

    // 3. Program 자산 테이블 (db.program) 보장
    await db.program.upsert({
      where: { programCode: "OLAP_TEST" },
      update: {
        programName: "OLAP TEST",
        category: "lab",
        path: "/user-dashboard/lab/olap-test",
        icon: "BarChart3",
        isActive: true,
      },
      create: {
        programId: "PGM_OLAP_TEST",
        programCode: "OLAP_TEST",
        programName: "OLAP TEST",
        category: "lab",
        path: "/user-dashboard/lab/olap-test",
        icon: "BarChart3",
        isActive: true,
      },
    });

    // 4. Menu 테이블 (db.menu)의 하위 메뉴로 OLAP_TEST 연결
    // 주의: 사용자가 메뉴등록 화면에서 프로그램을 자유롭게 배치하거나 제외(해제)할 수 있으므로,
    // 이미 한 번 생성되었거나 사용자가 조작 중인 경우 processId를 강제로 재연결(덮어쓰기)하지 않습니다.
    const existingSub = await db.menu.findFirst({
      where: {
        OR: [{ code: "OLAP_TEST" }, { code: "SIDE_SUB_OLAP_TEST" }],
      },
    });

    if (existingSub) {
      // 기존 메뉴가 있다면 권한 그룹 연결만 보장
      try {
        const groups = await db.permissionGroup.findMany({
          where: { code: { in: ["GRP_SYSTEM", "GRP_ADMIN", "ADMIN"] } },
          select: { id: true },
        });
        if (olapMenu && groups.length > 0) {
          for (const g of groups) {
            await db.groupMenuPermission.upsert({
              where: { groupId_menuId: { groupId: g.id, menuId: existingSub.id } },
              update: {},
              create: { groupId: g.id, menuId: existingSub.id },
            }).catch(() => {});
          }
        }
      } catch {}
    }
    // 5. 표준원가(stdcost) 테이블, MSSQL SP 3종 및 7개 프로그램(STDCOST_0001~0007) 보장
    await ensureStdCostInfrastructure(dbKey);
  } catch (e) {
    console.error("ensureOlapMenuAndProgram failed:", e);
  }
}

/**
 * 등록된 전체 프로그램 목록 및 대메뉴 정보 조회
 */
export async function getPrograms() {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser) return [];

  const dbKey = currentUser.database ?? "default";
  const db = getPrisma(dbKey);
  try {
    await ensureOlapMenuAndProgram(db, dbKey);

    const [allMenus, allFuncs, allProcs] = await Promise.all([
      db.menu.findMany({
        orderBy: [{ type: "asc" }, { sortOrder: "asc" }],
      }),
      db.menuFunction.findMany({
        select: { functionId: true, functionName: true },
      }),
      db.menuProcess.findMany({
        select: { processId: true, processName: true, functionId: true },
      }),
    ]);

    const mainMenusMap = new Map<string, string>();
    allMenus
      .filter((m) => m.type.includes("MAIN") || (!m.parentId && !m.path))
      .forEach((m) => {
        mainMenusMap.set(m.code, m.name);
      });

    const funcMap = new Map(allFuncs.map((f) => [f.functionId, f.functionName]));
    const procMap = new Map(allProcs.map((p) => [p.processId, p]));

    // 프로그램 대상: path가 있거나, SUB 타입이거나, PROGRAM 타입인 항목
    const programs: ProgramItem[] = allMenus
      .filter((m) => Boolean(m.path) || m.type.includes("SUB") || m.type === "PROGRAM")
      .map((p) => {
        let parentName: string | null = null;
        let parentId: string | null = p.parentId;

        if (p.processId) {
          const proc = procMap.get(p.processId);
          const funcName = p.functionId
            ? funcMap.get(p.functionId)
            : proc?.functionId
            ? funcMap.get(proc.functionId)
            : null;
          if (funcName && proc) {
            parentName = `${funcName} > ${proc.processName}`;
          } else if (proc) {
            parentName = proc.processName;
          } else if (funcName) {
            parentName = funcName;
          }
          parentId = p.processId;
        } else if (p.parentId) {
          parentName = mainMenusMap.get(p.parentId) || p.parentId;
        }

        return {
          id: p.id,
          code: p.code,
          name: p.name,
          type: p.type,
          category: p.category || null,
          parentId,
          parentName,
          path: p.path,
          icon: p.icon,
          sortOrder: p.sortOrder,
        };
      });

    return programs;
  } catch (err) {
    console.error("Failed to fetch programs:", err);
    return [];
  }
}

/**
 * 프로그램 신규 등록
 */
export async function createProgram(data: {
  code: string;
  name: string;
  category?: string | null;
  path?: string | null;
  icon?: string | null;
  parentCode?: string | null;
  type?: string;
  sortOrder?: number;
}) {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const code = (data.code || "").trim();
  const name = (data.name || "").trim();
  const category = (data.category || "").trim().toLowerCase() || null;
  const path = (data.path || "").trim() || null;
  const icon = (data.icon || "").trim() || null;
  const parentId = (data.parentCode || "").trim() || null;

  if (!code || !name) {
    return { success: false, error: "프로그램 코드와 이름을 모두 입력해 주세요." };
  }

  // 코드 형식 검증 (알파벳, 숫자, 언더스코어, 하이픈)
  if (!/^[a-zA-Z0-9_\-]+$/.test(code)) {
    return { success: false, error: "프로그램 코드는 영문, 숫자, '_', '-'만 사용할 수 있습니다." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    const existing = await db.menu.findUnique({ where: { code } });
    if (existing) {
      return { success: false, error: `이미 등록된 코드입니다: ${code}` };
    }

    // parentId가 있으면 SIDE_SUB 설정, 없으면 PROGRAM
    const type = data.type || (parentId ? "SIDE_SUB" : "PROGRAM");

    await db.menu.create({
      data: {
        code,
        name,
        type,
        category,
        parentId,
        path,
        icon,
        sortOrder: data.sortOrder ?? 0,
      },
    });

    // 화면 자산 카탈로그(db.program)에도 동기화
    try {
      await db.program.upsert({
        where: { programCode: code },
        update: {
          programName: name,
          category,
          path: path || "",
          icon,
          isActive: true,
        },
        create: {
          programId: `PGM_${code.toUpperCase().replace(/[^A-Z0-9_]/g, "")}`,
          programCode: code,
          programName: name,
          category,
          path: path || "",
          icon,
          isActive: true,
        },
      });
    } catch {}

    try {
      await db.auditEvent.create({
        data: {
          action: "프로그램 등록",
          actorEmail: currentUser.email || currentUser.userId,
          target: `${name} (${code})`,
        },
      });
    } catch {}

    revalidatePath("/admin/programs");
    revalidatePath("/admin/menus");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err) {
    console.error("Failed to create program:", err);
    return { success: false, error: "프로그램 등록 중 오류가 발생했습니다." };
  }
}

/**
 * 프로그램 정보 수정 (프로그램 코드 변경 포함)
 */
export async function updateProgram(
  id: string,
  data: {
    code?: string;
    name: string;
    category?: string | null;
    path?: string | null;
    icon?: string | null;
    parentCode?: string | null;
    sortOrder?: number;
  }
) {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const rawCode = data.code !== undefined ? data.code.trim() : undefined;
  const name = (data.name || "").trim();
  const category = data.category === undefined ? undefined : ((data.category || "").trim().toLowerCase() || null);
  const path = (data.path || "").trim() || null;
  const icon = (data.icon || "").trim() || null;
  const parentId = data.parentCode === undefined ? undefined : (data.parentCode?.trim() || null);

  if (rawCode !== undefined) {
    if (!rawCode) {
      return { success: false, error: "프로그램 코드를 입력해 주세요." };
    }
    if (!/^[a-zA-Z0-9_\-]+$/.test(rawCode)) {
      return { success: false, error: "프로그램 코드는 영문, 숫자, '_', '-'만 사용할 수 있습니다." };
    }
  }

  if (!name) {
    return { success: false, error: "프로그램 이름을 입력해 주세요." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    const existing = await db.menu.findUnique({ where: { id } });
    if (!existing) {
      return { success: false, error: "해당 프로그램을 찾을 수 없습니다." };
    }

    const finalCode = rawCode || existing.code;
    const isCodeChanged = finalCode !== existing.code;

    if (isCodeChanged) {
      const duplicateMenu = await db.menu.findUnique({ where: { code: finalCode } });
      if (duplicateMenu && duplicateMenu.id !== existing.id) {
        return { success: false, error: `이미 등록된 코드입니다: ${finalCode}` };
      }

      const duplicateProg = await db.program.findUnique({ where: { programCode: finalCode } });
      if (duplicateProg && duplicateProg.programCode !== existing.code && duplicateProg.programId !== existing.programId) {
        return { success: false, error: `이미 등록된 프로그램 코드입니다: ${finalCode}` };
      }
    }

    let type = existing.type;
    if (parentId !== undefined) {
      if (parentId) {
        type = "SIDE_SUB";
      } else {
        type = "PROGRAM";
      }
    }

    await db.menu.update({
      where: { id },
      data: {
        code: finalCode,
        name,
        path,
        icon,
        ...(category !== undefined ? { category } : {}),
        ...(parentId !== undefined ? { parentId, type } : {}),
        ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
      },
    });

    // 화면 자산 카탈로그(db.program)에도 동기화 (코드 변경 시 기존 레코드 갱신)
    try {
      const existingProg = await db.program.findFirst({
        where: {
          OR: [
            { programCode: existing.code },
            ...(existing.programId ? [{ programId: existing.programId }] : []),
          ],
        },
      });

      if (existingProg) {
        await db.program.update({
          where: { programId: existingProg.programId },
          data: {
            programCode: finalCode,
            programName: name,
            path: path || existing.path || "",
            icon,
            ...(category !== undefined ? { category } : {}),
            isActive: true,
          },
        });
      } else {
        await db.program.upsert({
          where: { programCode: finalCode },
          update: {
            programName: name,
            path: path || existing.path || "",
            icon,
            ...(category !== undefined ? { category } : {}),
            isActive: true,
          },
          create: {
            programId: `PGM_${finalCode.toUpperCase().replace(/[^A-Z0-9_]/g, "")}`,
            programCode: finalCode,
            programName: name,
            category: category !== undefined ? category : existing.category,
            path: path || existing.path || "",
            icon,
            isActive: true,
          },
        });
      }
    } catch {}

    try {
      await db.auditEvent.create({
        data: {
          action: "프로그램 수정",
          actorEmail: currentUser.email || currentUser.userId,
          target: isCodeChanged
            ? `${name} (${existing.code} -> ${finalCode})`
            : `${name} (${finalCode})`,
        },
      });
    } catch {}

    revalidatePath("/admin/programs");
    revalidatePath("/admin/menus");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err) {
    console.error("Failed to update program:", err);
    return { success: false, error: "프로그램 수정 중 오류가 발생했습니다." };
  }
}

/**
 * 프로그램 삭제 (연결 권한 함께 정리)
 */
export async function deleteProgram(id: string) {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    const existing = await db.menu.findUnique({ where: { id } });
    if (!existing) {
      return { success: false, error: "해당 프로그램을 찾을 수 없습니다." };
    }

    await db.menu.delete({
      where: { id },
    });

    try {
      await db.program.deleteMany({
        where: { programCode: existing.code },
      });
    } catch {}

    try {
      await db.auditEvent.create({
        data: {
          action: "프로그램 삭제",
          actorEmail: currentUser.email || currentUser.userId,
          target: `${existing.name} (${existing.code})`,
        },
      });
    } catch {}

    revalidatePath("/admin/programs");
    revalidatePath("/admin/menus");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err) {
    console.error("Failed to delete program:", err);
    return { success: false, error: "프로그램 삭제 중 오류가 발생했습니다." };
  }
}
