"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { enrichMenusWithThreeTier, type EnrichedMenuItem } from "@/lib/menu-tree";
import { invalidateRbacCache } from "@/lib/rbac-server";

export async function getMenus(): Promise<EnrichedMenuItem[]> {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser) return [];

  const dbKey = currentUser.database ?? "default";
  const db = getPrisma(dbKey);
  try {
    const { ensureBaseProgramInfrastructure } = await import("@/app/actions/admin-programs");
    await ensureBaseProgramInfrastructure(db, dbKey);

    const [menus, functions, processes] = await Promise.all([
      db.menu.findMany({
        include: { program: true },
        orderBy: [{ type: "asc" }, { sortOrder: "asc" }],
      }),
      db.menuFunction.findMany({
        where: { isVisible: true },
        orderBy: [{ sortOrder: "asc" }, { functionCode: "asc" }],
      }),
      db.menuProcess.findMany({
        orderBy: [{ processSort: "asc" }, { processName: "asc" }],
      }),
    ]);

    return enrichMenusWithThreeTier({ menus, functions, processes });
  } catch (err) {
    console.error("Failed to fetch menus:", err);
    return [];
  }
}

/**
 * 메뉴 트리 전용 데이터 조회
 * - 대메뉴(Folder), 하위메뉴(Sub), 미배치 프로그램 분리 제공
 */
export async function getMenuTreeData() {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser) return { mainMenus: [], subMenus: [], unassignedPrograms: [] };

  const dbKey = currentUser.database ?? "default";
  const db = getPrisma(dbKey);
  try {
    const { ensureBaseProgramInfrastructure } = await import("@/app/actions/admin-programs");
    await ensureBaseProgramInfrastructure(db, dbKey);

    const all = await db.menu.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    });

    const mainMenus = all.filter(
      (m) => (m.type.includes("MAIN") || (!m.parentId && !m.path)) && m.type !== "PROGRAM"
    );

    const subMenus = all.filter(
      (m) => Boolean(m.parentId)
    );

    const unassignedPrograms = all.filter(
      (m) => !m.parentId && (m.type === "PROGRAM" || Boolean(m.path))
    );

    return { mainMenus, subMenus, unassignedPrograms };
  } catch (err) {
    console.error("Failed to fetch menu tree data:", err);
    return { mainMenus: [], subMenus: [], unassignedPrograms: [] };
  }
}

/**
 * 새 대메뉴(1차 메뉴 그룹) 생성
 */
export async function createMainMenuNode(data: {
  code: string;
  name: string;
  type?: "SIDE_MAIN" | string;
  icon?: string | null;
  sortOrder?: number;
}) {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const code = (data.code || "").trim();
  const name = (data.name || "").trim();
  const type = data.type || "SIDE_MAIN";
  const icon = (data.icon || "").trim() || null;
  const sortOrder = Number(data.sortOrder ?? 0);

  if (!code || !name) {
    return { success: false, error: "대메뉴 코드와 이름을 모두 입력해 주세요." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    const existing = await db.menu.findUnique({ where: { code } });
    if (existing) {
      return { success: false, error: "이미 존재하는 메뉴 코드입니다." };
    }

    await db.menu.create({
      data: {
        code,
        name,
        type,
        parentId: null,
        path: null,
        icon,
        sortOrder,
      },
    });

    try {
      await db.auditEvent.create({
        data: {
          action: "대메뉴 생성",
          actorEmail: currentUser.email || currentUser.userId,
          target: `${name} (${code})`,
        },
      });
    } catch {}

    revalidatePath("/admin/menus");
    revalidatePath("/admin/programs");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err) {
    console.error("Failed to create main menu node:", err);
    return { success: false, error: "대메뉴 생성에 실패했습니다." };
  }
}

/**
 * 대메뉴 수정
 */
export async function updateMainMenuNode(
  id: string,
  data: {
    name: string;
    icon?: string | null;
    sortOrder?: number;
  }
) {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const name = (data.name || "").trim();
  const icon = (data.icon || "").trim() || null;
  if (!name) {
    return { success: false, error: "메뉴 이름을 입력해 주세요." };
  }

  const db = getPrisma(currentUser.database ?? "default");
  try {
    await db.menu.update({
      where: { id },
      data: {
        name,
        icon,
        ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
      },
    });

    revalidatePath("/admin/menus");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err) {
    console.error("Failed to update main menu node:", err);
    return { success: false, error: "대메뉴 수정에 실패했습니다." };
  }
}

/**
 * 대메뉴 삭제 (하위 프로그램은 미배치 상태로 안전하게 보존)
 */
export async function deleteMainMenuNode(id: string) {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const db = getPrisma(currentUser.database ?? "default");
  try {
    const target = await db.menu.findUnique({ where: { id } });
    if (!target) return { success: false, error: "대상을 찾을 수 없습니다." };

    // 하위 서브메뉴들을 미배치(PROGRAM) 상태로 분리
    await db.menu.updateMany({
      where: { parentId: target.code },
      data: {
        parentId: null,
        type: "PROGRAM",
      },
    });

    await db.menu.delete({ where: { id } });

    revalidatePath("/admin/menus");
    revalidatePath("/admin/programs");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err) {
    console.error("Failed to delete main menu node:", err);
    return { success: false, error: "대메뉴 삭제에 실패했습니다." };
  }
}

/**
 * 등록된 프로그램을 특정 대메뉴 하위에 연결 (메뉴 트리에 배치)
 */
export async function assignProgramToMenu(data: {
  programId: string;
  parentCode: string;
  sortOrder?: number;
  customName?: string;
}) {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const db = getPrisma(currentUser.database ?? "default");
  try {
    const program = await db.menu.findUnique({ where: { id: data.programId } });
    if (!program) return { success: false, error: "프로그램을 찾을 수 없습니다." };

    const parentCode = data.parentCode.trim();
    const type = "SIDE_SUB";

    await db.menu.update({
      where: { id: data.programId },
      data: {
        parentId: parentCode,
        type,
        ...(data.customName ? { name: data.customName.trim() } : {}),
        ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
      },
    });

    revalidatePath("/admin/menus");
    revalidatePath("/admin/programs");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err) {
    console.error("Failed to assign program to menu:", err);
    return { success: false, error: "메뉴 트리 배치에 실패했습니다." };
  }
}

/**
 * 메뉴 트리에서 하위 프로그램을 제외 (프로그램 자체는 보존, 미배치로 전환)
 */
export async function detachProgramFromMenu(programId: string) {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const db = getPrisma(currentUser.database ?? "default");
  try {
    await db.menu.update({
      where: { id: programId },
      data: {
        parentId: null,
        type: "PROGRAM",
      },
    });

    revalidatePath("/admin/menus");
    revalidatePath("/admin/programs");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err) {
    console.error("Failed to detach program from menu:", err);
    return { success: false, error: "메뉴 제외에 실패했습니다." };
  }
}

/**
 * 메뉴 노드 순서 변경 (위 / 아래)
 */
export async function reorderMenuNode(id: string, direction: "up" | "down") {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const db = getPrisma(currentUser.database ?? "default");
  try {
    const target = await db.menu.findUnique({ where: { id } });
    if (!target) return { success: false, error: "대상을 찾을 수 없습니다." };

    // 같은 계층(동일 parentId 및 타입 카테고리)의 형제 노드들 조회
    const siblings = await db.menu.findMany({
      where: {
        parentId: target.parentId,
        ...(target.parentId ? {} : { type: target.type }),
      },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });

    const currentIndex = siblings.findIndex((s) => s.id === id);
    if (currentIndex === -1) return { success: false, error: "순서를 찾을 수 없습니다." };

    const targetIndex = direction === "up" ? currentIndex - 1 : currentIndex + 1;
    if (targetIndex < 0 || targetIndex >= siblings.length) {
      return { success: true }; // 이미 맨 앞이거나 맨 끝
    }

    const swapWith = siblings[targetIndex];

    // 두 항목의 sortOrder 교환
    await db.$transaction([
      db.menu.update({
        where: { id: target.id },
        data: { sortOrder: swapWith.sortOrder },
      }),
      db.menu.update({
        where: { id: swapWith.id },
        data: { sortOrder: target.sortOrder },
      }),
    ]);

    revalidatePath("/admin/menus");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err) {
    console.error("Failed to reorder menu node:", err);
    return { success: false, error: "순서 변경에 실패했습니다." };
  }
}

export async function saveUserPermissions(userId: string, menuIds: string[]) {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    await db.$transaction(async (tx) => {
      await tx.userMenuPermission.deleteMany({
        where: { userId },
      });

      if (menuIds.length > 0) {
        for (const menuId of menuIds) {
          await tx.userMenuPermission.create({
            data: {
              userId,
              menuId,
            },
          });
        }
      }
    });

    const targetUser = await db.user.findUnique({ where: { userId } });
    if (targetUser) {
      await db.auditEvent.create({
        data: {
          action: "권한 변경",
          actorEmail: currentUser.email || currentUser.userId,
          target: targetUser.userId,
        },
      });
    }

    invalidateRbacCache(currentUser.database ?? "default", userId);
    revalidatePath("/admin/users");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err) {
    console.error("Failed to save permissions:", err);
    return { success: false, error: "권한 저장에 실패했습니다." };
  }
}

export async function createMenu(formData: FormData) {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const code = String(formData.get("code") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const type = String(formData.get("type") ?? "SIDE_MAIN");
  const parentId = String(formData.get("parentId") ?? "").trim() || null;
  const path = String(formData.get("path") ?? "").trim() || null;
  const icon = String(formData.get("icon") ?? "").trim() || null;
  const sortOrder = Number(formData.get("sortOrder") ?? 0);

  if (!code || !name) {
    return { success: false, error: "메뉴 코드와 이름을 입력해주세요." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    const existing = await db.menu.findUnique({ where: { code } });
    if (existing) {
      return { success: false, error: "이미 존재하는 메뉴 코드입니다." };
    }

    await db.menu.create({
      data: {
        code,
        name,
        type,
        parentId,
        path,
        icon,
        sortOrder,
      },
    });

    revalidatePath("/admin/menus");
    revalidatePath("/admin/programs");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err) {
    console.error("Failed to create menu:", err);
    return { success: false, error: "메뉴 생성에 실패했습니다." };
  }
}

export async function updateMenu(id: string, formData: FormData) {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const name = String(formData.get("name") ?? "").trim();
  const type = String(formData.get("type") ?? "SIDE_MAIN");
  const parentId = String(formData.get("parentId") ?? "").trim() || null;
  const path = String(formData.get("path") ?? "").trim() || null;
  const icon = String(formData.get("icon") ?? "").trim() || null;
  const sortOrder = Number(formData.get("sortOrder") ?? 0);

  if (!name) {
    return { success: false, error: "메뉴 이름을 입력해주세요." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    await db.menu.update({
      where: { id },
      data: {
        name,
        type,
        parentId,
        path,
        icon,
        sortOrder,
      },
    });

    revalidatePath("/admin/menus");
    revalidatePath("/admin/programs");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err) {
    console.error("Failed to update menu:", err);
    return { success: false, error: "메뉴 수정에 실패했습니다." };
  }
}

export async function deleteMenu(id: string) {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    await db.menu.delete({
      where: { id },
    });

    revalidatePath("/admin/menus");
    revalidatePath("/admin/programs");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err) {
    console.error("Failed to delete menu:", err);
    return { success: false, error: "메뉴 삭제에 실패했습니다." };
  }
}

export async function getUserPermissions(userId: string): Promise<string[]> {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser) return [];

  const db = getPrisma(currentUser.database ?? "default");
  try {
    const perms = await db.userMenuPermission.findMany({
      where: { userId },
      include: {
        menu: {
          select: {
            id: true,
            type: true,
            isVisible: true,
          },
        },
      },
    });
    return perms
      .filter((p) => p.menu && !p.menu.type.includes("MAIN") && p.menu.isVisible !== false)
      .map((p) => p.menuId);
  } catch (err) {
    console.error("Failed to get user permissions:", err);
    return [];
  }
}
