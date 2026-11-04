import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  createVerificationToken,
  verifyVerificationToken,
  createResetAuthorizedToken,
  verifyResetAuthorizedToken,
  consumeResetAuthorizedToken,
  clearOtpAttempts,
} from "../src/lib/password-reset";
import {
  checkLoginLockout,
  recordLoginFailure,
  clearLoginFailures,
} from "../src/lib/login-rate-limit";
import { normalizeDatabaseKey } from "../src/lib/db-config";

describe("Security Patches Verification (1차 & 2차 심층 보안 취약점 패치 검증)", () => {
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

      for (let i = 1; i <= 4; i++) {
        const res = verifyVerificationToken(token, "000000");
        expect(res.success).toBe(false);
        expect(res.error).toContain(`남은 시도 횟수: ${5 - i}회`);
      }

      const fifthRes = verifyVerificationToken(token, "000000");
      expect(fifthRes.success).toBe(false);
      expect(fifthRes.error).toContain("초과하여 토큰이 만료되었습니다");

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

      const fifthLocked = recordLoginFailure(key, 5, 60_000);
      expect(fifthLocked).toBe(true);
      expect(checkLoginLockout(key)).toBe(true);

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
    it("관리자, 재무, 프로그램 그리드 수정 Server Actions에 권한 검증 로직이 적용되어 있어야 한다", () => {
      const adminScreensCode = readFileSync(
        join(process.cwd(), "src/app/actions/admin-screens.ts"),
        "utf8"
      );
      const financePosCode = readFileSync(
        join(process.cwd(), "src/app/actions/finance/financial-position.ts"),
        "utf8"
      );
      const userMenusCode = readFileSync(
        join(process.cwd(), "src/app/actions/user-menus.ts"),
        "utf8"
      );
      const spUserCode = readFileSync(
        join(process.cwd(), "Database_SP/01_DuksanBI_USER.sql"),
        "utf8"
      );

      expect(adminScreensCode).toContain("requireAdminSession");
      expect(financePosCode).toContain("await getCurrentUser()");
      expect(userMenusCode).toContain("프로그램 수정은 시스템 관리자 권한이 필요합니다.");
      expect(spUserCode).not.toContain("A.LoginPwd                    AS LoginPwd");
    });
  });

  describe("5. 동적 DB 키 Allowlist 정규화 (커넥션 풀 고갈 DoS 방어)", () => {
    it("등록되지 않은 임의의 데이터베이스 키 주입 시 모두 'default'로 안전하게 정규화되어야 한다", () => {
      expect(normalizeDatabaseKey("random_attack_1")).toBe("default");
      expect(normalizeDatabaseKey("random_attack_2")).toBe("default");
      expect(normalizeDatabaseKey("db999")).toBe("default");
      expect(normalizeDatabaseKey("../../etc/passwd")).toBe("default");
      expect(normalizeDatabaseKey("")).toBe("default");
    });
  });

  describe("6. 일회용 비밀번호 재설정 토큰(resetToken) 재사용(Replay) 차단", () => {
    it("한 번 사용 완료된 resetToken은 유효시간이 남아 있더라도 재사용이 즉시 거부되어야 한다", () => {
      const resetToken = createResetAuthorizedToken({
        userId: "emp001",
        email: "emp001",
        database: "default",
      });

      // 최초 검증은 통과
      const firstCheck = verifyResetAuthorizedToken(resetToken);
      expect(firstCheck.success).toBe(true);

      // 비밀번호 변경 완료 후 토큰 소진 처리
      consumeResetAuthorizedToken(resetToken);

      // 동일 토큰 재사용(Replay) 시 거부
      const replayCheck = verifyResetAuthorizedToken(resetToken);
      expect(replayCheck.success).toBe(false);
      expect(replayCheck.error).toContain("이미 사용 완료된 일회용 재설정 토큰");
    });
  });

  describe("7. 느슨한 그룹명 부분 일치 제거 및 신규 메뉴 최소 권한 원칙 검증", () => {
    it("관리자 그룹 판별 시 모호한 '관리자' 부분 일치(contains)가 제거되고 명시적 코드만 허용해야 한다", () => {
      const authCode = readFileSync(
        join(process.cwd(), "src/lib/auth.ts"),
        "utf8"
      );
      const adminBiMenusCode = readFileSync(
        join(process.cwd(), "src/app/actions/admin-bi-menus.ts"),
        "utf8"
      );

      expect(authCode).not.toContain('{ name: { contains: "관리자" } }');
      expect(authCode).not.toContain('{ description: { contains: "관리자 콘솔" } }');
      expect(adminBiMenusCode).toContain('where: { code: { in: ["GRP_SYSTEM", "GRP_ADMIN", "ADMIN"] } }');
    });
  });
});
