"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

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
 * 등록된 전체 프로그램 목록 및 대메뉴 정보 조회
 */
export async function getPrograms() {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser) return [];

  const db = getPrisma(currentUser.database ?? "default");
  try {
    const allMenus = await db.menu.findMany({
      orderBy: [{ type: "asc" }, { sortOrder: "asc" }],
    });

    const mainMenusMap = new Map<string, string>();
    allMenus
      .filter((m) => m.type.includes("MAIN") || (!m.parentId && !m.path))
      .forEach((m) => {
        mainMenusMap.set(m.code, m.name);
      });

    // 프로그램 대상: path가 있거나, SUB 타입이거나, PROGRAM 타입인 항목
    const programs: ProgramItem[] = allMenus
      .filter((m) => Boolean(m.path) || m.type.includes("SUB") || m.type === "PROGRAM")
      .map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        type: p.type,
        category: p.category || null,
        parentId: p.parentId,
        parentName: p.parentId ? mainMenusMap.get(p.parentId) || p.parentId : null,
        path: p.path,
        icon: p.icon,
        sortOrder: p.sortOrder,
      }));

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

    // parentId가 있으면 해당 대메뉴의 성격에 맞춰 SIDE_SUB 또는 TOP_SUB 설정, 없으면 PROGRAM
    const type = data.type || (parentId ? (parentId.startsWith("TOP") ? "TOP_SUB" : "SIDE_SUB") : "PROGRAM");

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
 * 프로그램 정보 수정
 */
export async function updateProgram(
  id: string,
  data: {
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

  const name = (data.name || "").trim();
  const category = data.category === undefined ? undefined : ((data.category || "").trim().toLowerCase() || null);
  const path = (data.path || "").trim() || null;
  const icon = (data.icon || "").trim() || null;
  const parentId = data.parentCode === undefined ? undefined : (data.parentCode?.trim() || null);

  if (!name) {
    return { success: false, error: "프로그램 이름을 입력해 주세요." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    const existing = await db.menu.findUnique({ where: { id } });
    if (!existing) {
      return { success: false, error: "해당 프로그램을 찾을 수 없습니다." };
    }

    let type = existing.type;
    if (parentId !== undefined) {
      if (parentId) {
        type = parentId.startsWith("TOP") ? "TOP_SUB" : "SIDE_SUB";
      } else {
        type = "PROGRAM";
      }
    }

    await db.menu.update({
      where: { id },
      data: {
        name,
        path,
        icon,
        ...(category !== undefined ? { category } : {}),
        ...(parentId !== undefined ? { parentId, type } : {}),
        ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
      },
    });

    try {
      await db.auditEvent.create({
        data: {
          action: "프로그램 수정",
          actorEmail: currentUser.email || currentUser.userId,
          target: `${name} (${existing.code})`,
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
