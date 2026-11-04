import { createHmac, timingSafeEqual, randomInt } from "node:crypto";

const otpAttemptsMap = new Map<string, number>();
const consumedResetTokens = new Set<string>();
const MAX_OTP_ATTEMPTS = 5;

export function clearOtpAttempts(codeHash?: string): void {
  if (codeHash) {
    otpAttemptsMap.delete(codeHash);
  } else {
    otpAttemptsMap.clear();
    consumedResetTokens.clear();
  }
}

export function consumeResetAuthorizedToken(token: string): void {
  const parts = token.split(".");
  if (parts[1]) {
    consumedResetTokens.add(parts[1]);
  }
}

function getResetSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret === "dev-secret-change-me" || secret === "replace-with-a-long-random-secret") {
    if (process.env.NODE_ENV === "production") {
      throw new Error("FATAL: AUTH_SECRET environment variable must be set to a secure secret in production!");
    }
    return "duksanbi-reset-dev-secret";
  }
  return secret;
}

function encode(value: string): string {
  return Buffer.from(value).toString("base64url");
}

function decode(value: string): string {
  return Buffer.from(value, "base64url").toString("utf8");
}

function sign(value: string): string {
  return createHmac("sha256", getResetSecret()).update(value).digest("base64url");
}

export type ResetVerificationPayload = {
  type: "VERIFY_CODE";
  userId: string;
  email: string;
  database: string;
  codeHash: string;
  expiresAt: number;
};

export type ResetAuthorizedPayload = {
  type: "RESET_AUTHORIZED";
  userId: string;
  email: string;
  database: string;
  expiresAt: number;
};

function hashOtpCode(code: string): string {
  return createHmac("sha256", getResetSecret()).update(`otp:${code}`).digest("hex");
}

/**
 * 6자리 보안 인증번호(OTP) 생성
 */
export function generateOtpCode(): string {
  const code = randomInt(100000, 999999).toString();
  return code;
}

/**
 * 1단계: 인증번호 확인을 위한 임시 토큰 발급 (유효시간: 기본 10분)
 */
export function createVerificationToken(params: {
  userId: string;
  email: string;
  database: string;
  code: string;
  ttlSeconds?: number;
}): string {
  const { userId, email, database, code, ttlSeconds = 600 } = params;
  const codeHash = hashOtpCode(code);
  otpAttemptsMap.delete(codeHash);

  const payload: ResetVerificationPayload = {
    type: "VERIFY_CODE",
    userId,
    email,
    database,
    codeHash,
    expiresAt: Date.now() + ttlSeconds * 1000,
  };

  const encoded = encode(JSON.stringify(payload));
  return `${encoded}.${sign(encoded)}`;
}

/**
 * 2단계: 인증번호 검증 (최대 5회 실패 시 토큰 즉시 무효화)
 */
export function verifyVerificationToken(
  token: string,
  enteredCode: string
): { success: boolean; payload?: ResetVerificationPayload; error?: string } {
  if (!token || !enteredCode) {
    return { success: false, error: "인증 토큰과 인증번호를 모두 입력해주세요." };
  }

  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) {
    return { success: false, error: "유효하지 않은 인증 토큰 형식입니다." };
  }

  const expectedSig = sign(encoded);
  const actualSigBuffer = Buffer.from(signature);
  const expectedSigBuffer = Buffer.from(expectedSig);

  if (
    actualSigBuffer.length !== expectedSigBuffer.length ||
    !timingSafeEqual(actualSigBuffer, expectedSigBuffer)
  ) {
    return { success: false, error: "인증 토큰 서명이 올바르지 않습니다." };
  }

  try {
    const payload = JSON.parse(decode(encoded)) as ResetVerificationPayload;
    if (payload.type !== "VERIFY_CODE") {
      return { success: false, error: "올바르지 않은 토큰 유형입니다." };
    }

    if (payload.expiresAt < Date.now()) {
      otpAttemptsMap.delete(payload.codeHash);
      return { success: false, error: "인증 유효시간(10분)이 만료되었습니다. 다시 시도해주세요." };
    }

    const expectedHash = payload.codeHash;
    const currentAttempts = otpAttemptsMap.get(expectedHash) || 0;

    if (currentAttempts >= MAX_OTP_ATTEMPTS) {
      return {
        success: false,
        error: "인증번호 입력 실패 횟수(5회)를 초과하여 토큰이 만료되었습니다. 처음부터 다시 요청해주세요.",
      };
    }

    const actualHash = hashOtpCode(enteredCode.trim());

    if (expectedHash !== actualHash) {
      const nextAttempts = currentAttempts + 1;
      otpAttemptsMap.set(expectedHash, nextAttempts);
      if (nextAttempts >= MAX_OTP_ATTEMPTS) {
        return {
          success: false,
          error: "인증번호 입력 실패 횟수(5회)를 초과하여 토큰이 만료되었습니다. 처음부터 다시 요청해주세요.",
        };
      }
      return {
        success: false,
        error: `인증번호 6자리가 일치하지 않습니다. (남은 시도 횟수: ${MAX_OTP_ATTEMPTS - nextAttempts}회)`,
      };
    }

    otpAttemptsMap.delete(expectedHash);
    return { success: true, payload };
  } catch {
    return { success: false, error: "인증 정보를 파싱하는 데 실패했습니다." };
  }
}

/**
 * 2단계 통과 후: 최종 새 비밀번호 변경을 위한 일회용 재설정 토큰 발급 (유효시간: 15분)
 */
export function createResetAuthorizedToken(params: {
  userId: string;
  email: string;
  database: string;
  ttlSeconds?: number;
}): string {
  const { userId, email, database, ttlSeconds = 900 } = params;
  const payload: ResetAuthorizedPayload = {
    type: "RESET_AUTHORIZED",
    userId,
    email,
    database,
    expiresAt: Date.now() + ttlSeconds * 1000,
  };

  const encoded = encode(JSON.stringify(payload));
  return `${encoded}.${sign(encoded)}`;
}

/**
 * 3단계: 최종 비밀번호 변경 시 재설정 토큰 검증
 */
export function verifyResetAuthorizedToken(
  token: string
): { success: boolean; payload?: ResetAuthorizedPayload; error?: string } {
  if (!token) {
    return { success: false, error: "재설정 인증 토큰이 존재하지 않습니다." };
  }

  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) {
    return { success: false, error: "유효하지 않은 토큰 형식입니다." };
  }

  if (consumedResetTokens.has(signature)) {
    return { success: false, error: "이미 사용 완료된 일회용 재설정 토큰입니다. 처음부터 다시 진행해주세요." };
  }

  const expectedSig = sign(encoded);
  const actualSigBuffer = Buffer.from(signature);
  const expectedSigBuffer = Buffer.from(expectedSig);

  if (
    actualSigBuffer.length !== expectedSigBuffer.length ||
    !timingSafeEqual(actualSigBuffer, expectedSigBuffer)
  ) {
    return { success: false, error: "인증 토큰 변조가 감지되었습니다." };
  }

  try {
    const payload = JSON.parse(decode(encoded)) as ResetAuthorizedPayload;
    if (payload.type !== "RESET_AUTHORIZED") {
      return { success: false, error: "비밀번호 재설정 권한이 없는 토큰입니다." };
    }

    if (payload.expiresAt < Date.now()) {
      return { success: false, error: "비밀번호 재설정 유효시간이 만료되었습니다. 처음부터 다시 진행해주세요." };
    }

    return { success: true, payload };
  } catch {
    return { success: false, error: "토큰 처리 중 오류가 발생했습니다." };
  }
}
