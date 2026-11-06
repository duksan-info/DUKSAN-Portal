"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export type PermissionGroupItem = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  createdAt: Date;
  updatedAt: Date;
  menuCount: number;
  userCount: number;
  menus: {
    id: string;
    code: string;
    name: string;
    type: string;
    functionName?: string | null;
    processName?: string | null;
  }[];
  users: { id: string; name: string; email: string; role: string }[];
};

/**
 * 모든 권한 그룹 목록 및 각 그룹에 포함된 메뉴/사용자 정보 조회
 */
export async function getPermissionGroups(): Promise<PermissionGroupItem[]> {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser) return [];

  const db = getPrisma(currentUser.database ?? "default");

  try {
    const groups = await db.permissionGroup.findMany({
      include: {
        menus: {
          include: {
            menu: {
              include: {
                function: true,
                process: true,
              },
            },
          },
        },
        users: {
          include: {
            user: {
              select: {
                userId: true,
                userName: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: "asc" },
    });

    return groups.map((g) => {
      const validMenus = g.menus.filter(
        (m) => m.menu && !m.menu.type.includes("MAIN") && m.menu.isVisible !== false
      );

      return {
        id: g.id,
        code: g.code,
        name: g.name,
        description: g.description,
        createdAt: g.createdAt,
        updatedAt: g.updatedAt,
        menuCount: validMenus.length,
        userCount: g.users.length,
        menus: validMenus.map((m) => ({
          id: m.menu.id,
          code: m.menu.code,
          name: m.menu.name,
          type: m.menu.type,
          functionName: m.menu.function?.functionName || null,
          processName: m.menu.process?.processName || null,
        })),
        users: g.users
          .filter((u) => u.user || u.userId)
          .map((u) => {
            const uid = u.user?.userId || u.userId || "";
            return {
              id: uid,
              name: u.user?.userName || uid,
              email: uid,
              role: (
                uid.toLowerCase() === "admin" ||
                g.code === "GRP_SYSTEM" ||
                g.code === "GRP_ADMIN" ||
                g.code === "ADMIN" ||
                g.code.startsWith("GRP_ADMIN_") ||
                g.name === "시스템/운영 관리 그룹" ||
                g.name === "시스템 관리자" ||
                Boolean(g.description && g.description.includes("관리자 콘솔"))
              )
                ? "ADMIN"
                : "USER",
            };
          }),
      };
    });
  } catch (error) {
    console.error("Failed to fetch permission groups:", error);
    return [];
  }
}

/**
 * 신규 권한 그룹 생성
 */
export async function createPermissionGroup(data: {
  code: string;
  name: string;
  description?: string;
  menuIds?: string[];
}) {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const { code, name, description, menuIds = [] } = data;
  if (!code.trim() || !name.trim()) {
    return { success: false, error: "그룹 코드와 그룹명을 입력해주세요." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    const existing = await db.permissionGroup.findUnique({
      where: { code: code.trim() },
    });
    if (existing) {
      return { success: false, error: "이미 존재하는 그룹 코드입니다." };
    }

    await db.$transaction(async (tx) => {
      const group = await tx.permissionGroup.create({
        data: {
          code: code.trim(),
          name: name.trim(),
          description: description?.trim() || null,
        },
      });

      for (const menuId of menuIds) {
        await tx.groupMenuPermission.create({
          data: {
            groupId: group.id,
            menuId,
          },
        });
      }

      await tx.auditEvent.create({
        data: {
          action: "권한 그룹 생성",
          actorEmail: currentUser.email || currentUser.userId,
          target: `그룹: ${name} (${code})`,
        },
      });
    });

    revalidatePath("/admin/permission-groups");
    revalidatePath("/admin/users");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (error) {
    console.error("Failed to create permission group:", error);
    return { success: false, error: "권한 그룹 생성에 실패했습니다." };
  }
}

/**
 * 기존 권한 그룹 정보 수정
 */
export async function updatePermissionGroup(
  id: string,
  data: {
    name?: string;
    description?: string;
    menuIds?: string[];
  }
) {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    await db.$transaction(async (tx) => {
      await tx.permissionGroup.update({
        where: { id },
        data: {
          ...(data.name ? { name: data.name.trim() } : {}),
          ...(data.description !== undefined ? { description: data.description.trim() || null } : {}),
        },
      });

      if (data.menuIds !== undefined) {
        await tx.groupMenuPermission.deleteMany({
          where: { groupId: id },
        });

        for (const menuId of data.menuIds) {
          await tx.groupMenuPermission.create({
            data: {
              groupId: id,
              menuId,
            },
          });
        }
      }

      await tx.auditEvent.create({
        data: {
          action: "권한 그룹 수정",
          actorEmail: currentUser.email || currentUser.userId,
          target: `그룹 ID: ${id} (메뉴 ${data.menuIds?.length ?? 0}개)`,
        },
      });
    });

    revalidatePath("/admin/permission-groups");
    revalidatePath("/admin/users");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (error) {
    console.error("Failed to update permission group:", error);
    return { success: false, error: "권한 그룹 수정에 실패했습니다." };
  }
}

/**
 * 권한 그룹 삭제
 */
export async function deletePermissionGroup(id: string) {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    const group = await db.permissionGroup.findUnique({ where: { id } });
    if (!group) {
      return { success: false, error: "존재하지 않는 권한 그룹입니다." };
    }

    await db.$transaction(async (tx) => {
      await tx.permissionGroup.delete({
        where: { id },
      });

      await tx.auditEvent.create({
        data: {
          action: "권한 그룹 삭제",
          actorEmail: currentUser.email || currentUser.userId,
          target: `그룹: ${group.name} (${group.code})`,
        },
      });
    });

    revalidatePath("/admin/permission-groups");
    revalidatePath("/admin/users");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (error) {
    console.error("Failed to delete permission group:", error);
    return { success: false, error: "권한 그룹 삭제에 실패했습니다." };
  }
}

/**
 * 특정 사용자의 소속 권한 그룹 목록 조회
 */
export async function getUserAssignedGroups(userId: string): Promise<string[]> {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser) return [];

  const db = getPrisma(currentUser.database ?? "default");

  try {
    const assignments = await db.userGroupAssignment.findMany({
      where: { userId },
      select: { groupId: true },
    });
    return assignments.map((a) => a.groupId);
  } catch (error) {
    console.error("Failed to get user groups:", error);
    return [];
  }
}

/**
 * 특정 사용자에게 권한 그룹들 일괄 배정
 */
export async function assignUserToGroups(userId: string, groupIds: string[]) {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    await db.$transaction(async (tx) => {
      await tx.userGroupAssignment.deleteMany({
        where: { userId },
      });

      for (const groupId of groupIds) {
        await tx.userGroupAssignment.create({
          data: {
            userId,
            groupId,
          },
        });
      }

      const targetUser = await tx.user.findUnique({ where: { userId } });
      await tx.auditEvent.create({
        data: {
          action: "사용자 그룹 권한 변경",
          actorEmail: currentUser.email || currentUser.userId,
          target: `${targetUser?.userName || userId}에게 ${groupIds.length}개 그룹 배정`,
        },
      });
    });

    revalidatePath("/admin/users");
    revalidatePath("/admin/permission-groups");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (error) {
    console.error("Failed to assign groups to user:", error);
    return { success: false, error: "사용자 그룹 배정에 실패했습니다." };
  }
}
