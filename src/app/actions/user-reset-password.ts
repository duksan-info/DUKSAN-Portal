"use server";

import { getPrisma } from "@/lib/db";
import { getLoginPolicy } from "@/lib/admin-data";
import { checkPasswordPolicy } from "@/lib/password-policy";
import {
  generateOtpCode,
  createVerificationToken,
  verifyVerificationToken,
  createResetAuthorizedToken,
  verifyResetAuthorizedToken,
  consumeResetAuthorizedToken,
} from "@/lib/password-reset";

import { sendPasswordResetEmail } from "@/lib/email";

export type RequestResetResult = {
  success: boolean;
  message: string;
  verificationToken?: string;
  email?: string;
  name?: string;
  isSmtpConfigured?: boolean;
};

export type VerifyOtpResult = {
  success: boolean;
  message: string;
  resetToken?: string;
};

export type ConfirmResetResult = {
  success: boolean;
  message: string;
  errors?: string[];
};

const UNIFIED_ACCOUNT_MISMATCH_MESSAGE =
  "입력하신 계정 정보(사용자 ID 또는 이름)가 일치하지 않습니다.";

/**
 * 1단계: 계정 본인 확인 (DB, 이메일, 이름 일치 여부) 및 보안 인증코드 발급
 */
export async function requestPasswordResetAction(
  database: string,
  email: string,
  name: string
): Promise<RequestResetResult> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = name.trim();
  const dbName = database || "default";

  if (!cleanEmail || !cleanName) {
    return {
      success: false,
      message: "이메일과 가입 시 등록한 이름을 모두 입력해주세요.",
    };
  }

  try {
    const db = getPrisma(dbName);
    const user = await db.user.findUnique({
      where: { userId: cleanEmail },
      select: {
        userId: true,
        userName: true,
      },
    });

    if (!user) {
      return {
        success: false,
        message: UNIFIED_ACCOUNT_MISMATCH_MESSAGE,
      };
    }

    const userName = user.userName || user.userId;

    // 이름 일치 확인 (공백 제거 후 비교) - 계정 열거(User Enumeration) 방지를 위해 동일한 에러 메시지 반환
    if (userName.replace(/\s+/g, "") !== cleanName.replace(/\s+/g, "")) {
      return {
        success: false,
        message: UNIFIED_ACCOUNT_MISMATCH_MESSAGE,
      };
    }

    // 6자리 보안 인증코드 발급
    const otpCode = generateOtpCode();
    const verificationToken = createVerificationToken({
      userId: user.userId,
      email: user.userId,
      database: dbName,
      code: otpCode,
      ttlSeconds: 600, // 10분
    });

    // 이메일 발송 실행
    const emailResult = await sendPasswordResetEmail(user.userId, userName, otpCode);

    if (!emailResult.isConfigured && process.env.NODE_ENV !== "production") {
      console.info(`[DEV ONLY] Password Reset OTP for '${user.userId}': ${otpCode}`);
    }

    // 감사 로그 기록
    try {
      await db.auditEvent.create({
        data: {
          action: "PASSWORD_RESET_REQUEST",
          actorEmail: user.userId,
          target: `User:${user.userId}`,
        },
      });
    } catch (auditErr) {
      console.error("Failed to log audit event:", auditErr);
    }

    return {
      success: true,
      message: `${user.userId} 계정에 대한 6자리 보안 인증번호를 발송했습니다.`,
      verificationToken,
      email: user.userId,
      name: userName,
      isSmtpConfigured: emailResult.isConfigured,
    };
  } catch (err: unknown) {
    console.error("requestPasswordResetAction error:", err);
    return {
      success: false,
      message: "본인 확인 처리 중 오류가 발생했습니다. 데이터베이스 연결 상태를 확인해주세요.",
    };
  }
}

/**
 * 2단계: 6자리 보안 인증번호 검증
 */
export async function verifyResetOtpAction(
  verificationToken: string,
  enteredCode: string
): Promise<VerifyOtpResult> {
  const cleanCode = enteredCode.trim();
  if (!verificationToken || !cleanCode) {
    return {
      success: false,
      message: "인증번호 6자리를 올바르게 입력해주세요.",
    };
  }

  const result = verifyVerificationToken(verificationToken, cleanCode);
  if (!result.success || !result.payload) {
    return {
      success: false,
      message: result.error || "인증번호 검증에 실패했습니다.",
    };
  }

  // 일회용 비밀번호 재설정 권한 토큰 발급
  const resetToken = createResetAuthorizedToken({
    userId: result.payload.userId,
    email: result.payload.email,
    database: result.payload.database,
    ttlSeconds: 900, // 15분
  });

  return {
    success: true,
    message: "본인 인증이 성공적으로 완료되었습니다. 새로운 비밀번호를 설정해주세요.",
    resetToken,
  };
}

/**
 * 3단계: 새 비밀번호 설정 및 정책 검증 후 최종 DB 저장
 */
export async function confirmPasswordResetAction(
  resetToken: string,
  newPassword: string,
  confirmPassword: string
): Promise<ConfirmResetResult> {
  if (!resetToken || !newPassword || !confirmPassword) {
    return {
      success: false,
      message: "모든 필수 입력값을 작성해주세요.",
    };
  }

  if (newPassword !== confirmPassword) {
    return {
      success: false,
      message: "새 비밀번호와 비밀번호 확인이 서로 일치하지 않습니다.",
    };
  }

  // 재설정 토큰 검증
  const authCheck = verifyResetAuthorizedToken(resetToken);
  if (!authCheck.success || !authCheck.payload) {
    return {
      success: false,
      message: authCheck.error || "비밀번호 재설정 권한이 유효하지 않습니다. 처음부터 다시 진행해주세요.",
    };
  }

  const { userId, database } = authCheck.payload;

  // 관리자 설정 비밀번호 정책 검증
  const policy = await getLoginPolicy(database);
  const validation = checkPasswordPolicy(newPassword, policy);

  if (!validation.isValid) {
    return {
      success: false,
      message: "새 비밀번호가 시스템 보안 정책 기준에 부합하지 않습니다.",
      errors: validation.errors,
    };
  }

  try {
    const db = getPrisma(database);
    const user = await db.user.findUnique({
      where: { userId },
    });

    if (!user) {
      return {
        success: false,
        message: "사용자 정보를 찾을 수 없습니다.",
      };
    }

    // ERP _TCAUser 비밀번호 해시(SHA2_512) 업데이트
    await db.$executeRaw`
      UPDATE dbo._TCAUser
      SET LoginPwd = CONVERT(VARCHAR(MAX), HASHBYTES('SHA2_512', ${newPassword}), 2)
      WHERE UserId = ${userId}
    `;

    // 일회용 재설정 토큰 즉시 소진(Replay 방지)
    consumeResetAuthorizedToken(resetToken);

    // 감사 로그 기록
    try {
      await db.auditEvent.create({
        data: {
          action: "USER_PASSWORD_RESET_SUCCESS",
          actorEmail: userId,
          target: `User:${userId}`,
        },
      });
    } catch (auditErr) {
      console.error("Failed to log audit event:", auditErr);
    }

    return {
      success: true,
      message: "비밀번호가 안전하게 성공적으로 재설정되었습니다! 새 비밀번호로 로그인해주세요.",
    };
  } catch (err: unknown) {
    console.error("confirmPasswordResetAction error:", err);
    return {
      success: false,
      message: "비밀번호 저장 중 데이터베이스 오류가 발생했습니다.",
    };
  }
}
