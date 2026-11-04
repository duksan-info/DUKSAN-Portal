import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  createVerificationToken,
  verifyVerificationToken,
  clearOtpAttempts,
} from "../src/lib/password-reset";
import {
  checkLoginLockout,
  recordLoginFailure,
  clearLoginFailures,
} from "../src/lib/login-rate-limit";

describe("Security Patches Verification (보안 취약점 패치 검증)", () => {
  beforeEach(() => {
    clearOtpAttempts();
    clearLoginFailures("user:default:testuser");
  });

  describe("1. 비밀번호 재설정 OTP 무차별 대입(Brute-force) 방어", () => {
    it("올바른 6자리 OTP 입력 시 정상 검증되어야 한다", () => {
      const token = createVerificationToken({
        userId: "emp001",
        email: "emp001",
        database: "default",
        code: "123456",
      });

      const result = verifyVerificationToken(token, "123456");
      expect(result.success).toBe(true);
      expect(result.payload?.userId).toBe("emp001");
    });

    it("5회 연속 오입력 시 토큰이 즉시 무효화되어 이후 정답을 입력해도 차단되어야 한다", () => {
      const token = createVerificationToken({
        userId: "emp001",
        email: "emp001",
        database: "default",
        code: "654321",
      });

      // 1~4회 실패: 남은 시도 횟수 안내
      for (let i = 1; i <= 4; i++) {
        const res = verifyVerificationToken(token, "000000");
        expect(res.success).toBe(false);
        expect(res.error).toContain(`남은 시도 횟수: ${5 - i}회`);
      }

      // 5회째 실패: 토큰 만료(무효화)
      const fifthRes = verifyVerificationToken(token, "000000");
      expect(fifthRes.success).toBe(false);
      expect(fifthRes.error).toContain("초과하여 토큰이 만료되었습니다");

      // 6회째: 실제 정답('654321')을 입력하더라도 이미 무효화되어 실패해야 함
      const sixthRes = verifyVerificationToken(token, "654321");
      expect(sixthRes.success).toBe(false);
      expect(sixthRes.error).toContain("초과하여 토큰이 만료되었습니다");
    });
  });

  describe("2. 로그인 무차별 대입(Brute-force) 계정 잠금(Lockout) 방어", () => {
    it("5회 연속 로그인 실패 시 계정이 일시 잠금(Lockout) 상태가 되어야 한다", () => {
      const key = "user:default:testuser";
      expect(checkLoginLockout(key)).toBe(false);

      for (let i = 1; i <= 4; i++) {
        const locked = recordLoginFailure(key, 5, 60_000);
        expect(locked).toBe(false);
        expect(checkLoginLockout(key)).toBe(false);
      }

      // 5번째 실패 시 잠금 활성화
      const fifthLocked = recordLoginFailure(key, 5, 60_000);
      expect(fifthLocked).toBe(true);
      expect(checkLoginLockout(key)).toBe(true);

      // 로그인 성공 시 잠금 해제 확인
      clearLoginFailures(key);
      expect(checkLoginLockout(key)).toBe(false);
    });
  });

  describe("3. OTP devCode 클라이언트 노출 제거 및 계정 열거(User Enumeration) 방지 검증", () => {
    it("비밀번호 재설정 액션 응답에 devCode 필드가 포함되지 않고 통합 에러 메시지를 사용해야 한다", () => {
      const resetActionCode = readFileSync(
        join(process.cwd(), "src/app/actions/user-reset-password.ts"),
        "utf8"
      );
      expect(resetActionCode).not.toContain("devCode:");
      expect(resetActionCode).toContain("UNIFIED_ACCOUNT_MISMATCH_MESSAGE");
    });
  });

  describe("4. Server Actions 권한 검증 및 SP 해시 미반환 무결성 검증", () => {
    it("관리자 및 재무 Server Actions에 세션/권한 검증 로직이 적용되어 있어야 한다", () => {
      const adminScreensCode = readFileSync(
        join(process.cwd(), "src/app/actions/admin-screens.ts"),
        "utf8"
      );
      const financePosCode = readFileSync(
        join(process.cwd(), "src/app/actions/finance/financial-position.ts"),
        "utf8"
      );
      const spUserCode = readFileSync(
        join(process.cwd(), "Database_SP/01_DuksanBI_USER.sql"),
        "utf8"
      );

      expect(adminScreensCode).toContain("requireAdminSession");
      expect(financePosCode).toContain("await getCurrentUser()");
      expect(spUserCode).not.toContain("A.LoginPwd                    AS LoginPwd");
    });
  });
});
