"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export async function getMenus() {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser) return [];

  const db = getPrisma(currentUser.database ?? "default");
  try {
    return await db.menu.findMany({
      orderBy: [{ type: "asc" }, { sortOrder: "asc" }],
    });
  } catch (err) {
    console.error("Failed to fetch menus:", err);
    return [];
  }
}

export async function saveUserPermissions(userId: string, menuIds: string[]) {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    // 트랜잭션으로 기존 권한 삭제 및 새 권한 추가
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
  const type = String(formData.get("type") ?? "TOP_MAIN");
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
  const type = String(formData.get("type") ?? "TOP_MAIN");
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
      select: { menuId: true },
    });
    return perms.map((p) => p.menuId);
  } catch (err) {
    console.error("Failed to get user permissions:", err);
    return [];
  }
}

