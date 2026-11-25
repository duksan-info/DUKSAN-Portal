"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { invalidateRbacCache } from "@/lib/rbac-server";

export async function inviteUser(formData: FormData) {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const userId = String(formData.get("userId") ?? formData.get("email") ?? "").trim();
  const userName = String(formData.get("name") ?? "").trim() || userId;
  
  if (!userId) {
    return { success: false, error: "사용자 ID를 입력해주세요." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    const existingUser = await db.user.findUnique({
      where: { userId },
    });

    if (!existingUser) {
      // ERP _TCAUser에 신규 추가
      await db.user.create({
        data: {
          userId,
          userName,
          loginPwd: "", // 기본 암호
          empSeq: 0,
        },
      });
    }

    await db.auditEvent.create({
      data: {
        action: "사용자 등록",
        actorEmail: currentUser.email || currentUser.userId,
        target: userId,
      },
    });

    revalidatePath("/admin/users");
    return { success: true };
  } catch (error: any) {
    console.error("Failed to invite/add user:", error);
    return { success: false, error: "사용자 등록에 실패했습니다." };
  }
}

export async function updateUserName(userId: string, newName: string) {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  if (!newName.trim()) {
    return { success: false, error: "이름을 입력해주세요." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    await db.user.update({
      where: { userId },
      data: {
        userName: newName.trim(),
      },
    });

    await db.auditEvent.create({
      data: {
        action: "사용자 이름 변경",
        actorEmail: currentUser.email || currentUser.userId,
        target: `${userId} (${newName.trim()})`,
      },
    });

    revalidatePath("/admin/users");
    return { success: true };
  } catch (error) {
    console.error("Failed to update user name:", error);
    return { success: false, error: "이름 변경에 실패했습니다." };
  }
}

export async function updateUserStatus(userId: string, newStatus: string) {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    await db.auditEvent.create({
      data: {
        action: "사용자 상태 변경",
        actorEmail: currentUser.email || currentUser.userId,
        target: `${userId} -> ${newStatus}`,
      },
    });

    revalidatePath("/admin/users");
    return { success: true };
  } catch (error) {
    console.error("Failed to update user status:", error);
    return { success: false, error: "상태 변경에 실패했습니다." };
  }
}

export async function toggleUserStatus(userId: string) {
  return updateUserStatus(userId, "TOGGLED");
}

export async function resetUserPassword(userId: string, newPassword?: string) {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    const tempPassword = newPassword || `Duksan!${Math.floor(1000 + Math.random() * 9000)}`;
    await db.auditEvent.create({
      data: {
        action: "비밀번호 초기화 요청",
        actorEmail: currentUser.email || currentUser.userId,
        target: `${userId} (ERP 연동 계정)`,
      },
    });

    revalidatePath("/admin/users");
    return { success: true, newPassword: tempPassword };
  } catch (error) {
    console.error("Failed to reset password:", error);
    return { success: false, error: "비밀번호 초기화에 실패했습니다." };
  }
}

export async function deleteUser(userId: string) {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    // DuksanBI 관련 권한 및 그룹 배정만 해제 (ERP 원본 계정은 보존)
    await db.$transaction(async (tx) => {
      await tx.userGroupAssignment.deleteMany({ where: { userId } });
      await tx.userMenuPermission.deleteMany({ where: { userId } });

      await tx.auditEvent.create({
        data: {
          action: "사용자 BI 권한 해제",
          actorEmail: currentUser.email || currentUser.userId,
          target: userId,
        },
      });
    });

    invalidateRbacCache(currentUser.database ?? "default", userId);
    revalidatePath("/admin/users");
    return { success: true };
  } catch (error) {
    console.error("Failed to remove user permissions:", error);
    return { success: false, error: "사용자 권한 삭제에 실패했습니다." };
  }
}

/**
 * 특정 사용자의 관리자(ADMIN) 권한 부여 또는 회수
 */
export async function toggleUserAdminRole(userId: string, makeAdmin: boolean) {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  if (userId.toLowerCase() === "admin" && !makeAdmin) {
    return { success: false, error: "최고 관리자(admin) 계정의 관리자 권한은 회수할 수 없습니다." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    // 1. 시스템 관리자 그룹 (GRP_SYSTEM 또는 GRP_ADMIN) 찾기 또는 생성
    let adminGroup = await db.permissionGroup.findFirst({
      where: {
        OR: [
          { code: "GRP_SYSTEM" },
          { code: "GRP_ADMIN" },
          { name: { contains: "시스템/운영" } },
        ],
      },
    });

    if (!adminGroup && makeAdmin) {
      adminGroup = await db.permissionGroup.create({
        data: {
          code: "GRP_SYSTEM",
          name: "시스템/운영 관리 그룹",
          description: "시스템 관리, 사용자 및 사이트 설정 권한 (관리자 콘솔 접근 권한 부여)",
        },
      });
    }

    if (!adminGroup) {
      return { success: false, error: "관리자 권한 그룹을 찾을 수 없습니다." };
    }

    // 2. 권한 그룹 배정 추가 또는 회수
    await db.$transaction(async (tx) => {
      if (makeAdmin) {
        // 이미 배정되어 있는지 확인
        const existing = await tx.userGroupAssignment.findUnique({
          where: {
            userId_groupId: {
              userId,
              groupId: adminGroup.id,
            },
          },
        });
        if (!existing) {
          await tx.userGroupAssignment.create({
            data: {
              userId,
              groupId: adminGroup.id,
            },
          });
        }
      } else {
        // 모든 관리자 관련 그룹에서 사용자 제거
        const adminGroups = await tx.permissionGroup.findMany({
          where: {
            OR: [
              { code: "GRP_SYSTEM" },
              { code: "GRP_ADMIN" },
              { name: { contains: "시스템/운영" } },
              { name: { contains: "관리자" } },
            ],
          },
          select: { id: true },
        });
        const adminGroupIds = adminGroups.map((g) => g.id);

        await tx.userGroupAssignment.deleteMany({
          where: {
            userId,
            groupId: { in: adminGroupIds },
          },
        });
      }

      const targetUser = await tx.user.findUnique({ where: { userId } });
      await tx.auditEvent.create({
        data: {
          action: makeAdmin ? "관리자 권한 부여" : "관리자 권한 회수",
          actorEmail: currentUser.email || currentUser.userId,
          target: `${targetUser?.userName || userId} (${userId}) -> ${makeAdmin ? "ADMIN" : "USER"}`,
        },
      });
    });

    invalidateRbacCache(currentUser.database ?? "default", userId);
    revalidatePath("/admin/users");
    revalidatePath("/admin/permission-groups");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (error) {
    console.error("Failed to toggle admin role:", error);
    return { success: false, error: "관리자 권한 변경에 실패했습니다." };
  }
}

