"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { getPrisma } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/password";
import { getLoginPolicy } from "@/lib/admin-data";
import { checkPasswordPolicy } from "@/lib/password-policy";

export type ChangePasswordState = {
  success: boolean;
  message: string;
  errors?: string[];
};

export async function changePasswordDirect(data: {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<ChangePasswordState> {
  const formData = new FormData();
  formData.set("currentPassword", data.currentPassword);
  formData.set("newPassword", data.newPassword);
  formData.set("confirmPassword", data.confirmPassword);
  return changeUserPassword({ success: false, message: "" }, formData);
}

export async function changeUserPassword(
  prevState: ChangePasswordState,
  formData: FormData
): Promise<ChangePasswordState> {
  const sessionUser = (await getCurrentUser("USER")) || (await getCurrentUser("ADMIN")) || (await getCurrentUser());

  if (!sessionUser) {
    return {
      success: false,
      message: "로그인 세션이 만료되었습니다. 다시 로그인해 주세요.",
    };
  }

  const currentPassword = String(formData.get("currentPassword") || "");
  const newPassword = String(formData.get("newPassword") || "");
  const confirmPassword = String(formData.get("confirmPassword") || "");

  if (!currentPassword || !newPassword || !confirmPassword) {
    return {
      success: false,
      message: "모든 필수 입력값을 작성해 주세요.",
    };
  }

  if (newPassword !== confirmPassword) {
    return {
      success: false,
      message: "새 비밀번호와 비밀번호 확인이 일치하지 않습니다.",
    };
  }

  if (currentPassword === newPassword) {
    return {
      success: false,
      message: "현재 사용 중인 비밀번호와 다른 새로운 비밀번호를 설정해야 합니다.",
    };
  }

  const db = getPrisma(sessionUser.database ?? "default");

  // 사용자 조회
  const targetUserId = sessionUser.userId || sessionUser.id;
  const user = await db.user.findUnique({
    where: { userId: targetUserId },
  });

  if (!user) {
    return {
      success: false,
      message: "사용자 정보를 찾을 수 없습니다.",
    };
  }

  // 현재 비밀번호 검증 (ERP Stored Procedure 활용)
  const spCheck = await db.$queryRaw<
    Array<{
      UserId: string;
      LoginStatus: number;
    }>
  >`EXEC [dbo].[DuksanPortal_USER] @InputUserid = ${targetUserId}, @InputPWD = ${currentPassword}, @UserName = '', @IsReturn = 1`;

  if (!spCheck || spCheck.length === 0 || spCheck[0].LoginStatus !== 1) {
    return {
      success: false,
      message: "현재 비밀번호가 올바르지 않습니다.",
    };
  }

  // 관리자 설정 로그인 정책 검증
  const policy = await getLoginPolicy();
  const validation = checkPasswordPolicy(newPassword, policy);

  if (!validation.isValid) {
    return {
      success: false,
      message: "새 비밀번호가 보안 정책 기준에 부합하지 않습니다.",
      errors: validation.errors,
    };
  }

  // ERP _TCAUser 비밀번호 해시(SHA2_512) 업데이트
  await db.$executeRaw`
    UPDATE dbo._TCAUser
    SET LoginPwd = CONVERT(VARCHAR(MAX), HASHBYTES('SHA2_512', ${newPassword}), 2)
    WHERE UserId = ${targetUserId}
  `;

  // 감사 로그 기록
  try {
    await db.auditEvent.create({
      data: {
        action: "USER_PASSWORD_CHANGE",
        actorEmail: targetUserId,
        target: `User:${targetUserId}`,
      },
    });
  } catch (err) {
    console.error("Failed to log audit event:", err);
  }

  revalidatePath("/user-dashboard/settings");

  return {
    success: true,
    message: "비밀번호가 성공적으로 변경되었습니다. 다음 로그인 시 새 비밀번호를 사용하세요.",
  };
}
