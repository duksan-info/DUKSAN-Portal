import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/**
 * 표준원가(stdcost) Server Action 인증 및 메뉴 권한(RBAC) 가드 회귀 테스트
 * - 비인증 대체 실행 차단뿐 아니라 각 화면(STDCOST_0001 ~ 0016)별 메뉴 접근 권한을
 *   서버에서 반드시 검증하는지 확인합니다.
 */
const STDCOST_DIR = join(__dirname, "../src/app/actions/stdcost");
const actionFiles = readdirSync(STDCOST_DIR)
  .filter((f) => /^stdcost-\d{4}\.ts$/.test(f))
  .sort();
const read = (file: string) => readFileSync(join(STDCOST_DIR, file), "utf-8");

describe("표준원가 Server Action 인증 및 메뉴 권한(RBAC) 가드", () => {
  it("검사 대상 액션 파일(stdcost-0001 ~ 0016)이 모두 존재해야 한다", () => {
    expect(actionFiles.length).toBe(16);
  });

  it.each(actionFiles)(
    "%s: resolveStdCostContext가 requireStdCostMenuAccess로 세션 및 화면별 메뉴 권한을 강제해야 한다",
    (file) => {
      const src = read(file);
      const codeNum = file.match(/stdcost-(\d{4})\.ts/)?.[1];
      const expectedCode = `STDCOST_${codeNum}`;
      const body =
        src.split("async function resolveStdCostContext")[1]?.split(/\n}\r?\n/)[0] ?? "";

      expect(body).toContain("await requireStdCostMenuAccess(");
      expect(src).toContain(`"${expectedCode}"`);
      expect(body).not.toContain('user?.database ?? "default"');
      expect(body).not.toContain('|| "ADMIN"');
      expect(src).toContain('from "@/lib/stdcost-auth"');
    }
  );

  it("ensureStdCostInfrastructure는 실행 전에 세션·DB 접근을 확인해야 한다", () => {
    const src = read("stdcost-setup.ts");
    const fnStart = src.indexOf("export async function ensureStdCostInfrastructure");
    const guardIdx = src.indexOf("await assertStdCostDatabaseAccess(dbKey)", fnStart);
    const cacheIdx = src.indexOf("const cacheKey", fnStart);
    expect(fnStart).toBeGreaterThan(-1);
    expect(guardIdx).toBeGreaterThan(fnStart);
    expect(guardIdx).toBeLessThan(cacheIdx);
  });

  it("stdcost-auth 헬퍼는 클라이언트 호출이 불가능한 일반 모듈이며 RBAC 검증을 수행해야 한다", () => {
    const src = readFileSync(join(__dirname, "../src/lib/stdcost-auth.ts"), "utf-8");
    expect(src).not.toMatch(/^\s*["']use server["']/m);
    expect(src).toContain("throw new StdCostAuthError()");
    expect(src).toContain("export async function requireStdCostMenuAccess");
    expect(src).toContain("evaluateMenuAccess");
  });
});
