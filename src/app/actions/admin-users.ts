"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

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

    revalidatePath("/admin/users");
    return { success: true };
  } catch (error) {
    console.error("Failed to remove user permissions:", error);
    return { success: false, error: "사용자 권한 삭제에 실패했습니다." };
  }
}
