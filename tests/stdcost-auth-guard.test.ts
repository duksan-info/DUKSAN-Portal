import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/**
 * 표준원가(stdcost) Server Action 인증 가드 회귀 테스트
 * - 세션이 없을 때 "default" DB / "ADMIN" 작업자로 대체 실행하던 취약점이 다시 생기지 않도록 소스 수준에서 검증합니다.
 */
const STDCOST_DIR = join(__dirname, "../src/app/actions/stdcost");
const actionFiles = readdirSync(STDCOST_DIR).filter((f) => /^stdcost-\d{4}\.ts$/.test(f));
const read = (file: string) => readFileSync(join(STDCOST_DIR, file), "utf-8");

describe("표준원가 Server Action 인증 가드", () => {
  it("검사 대상 액션 파일(stdcost-0001 ~ 0016)이 모두 존재해야 한다", () => {
    expect(actionFiles.length).toBe(16);
  });

  it.each(actionFiles)("%s: resolveStdCostContext가 requireStdCostUser로 세션을 강제해야 한다", (file) => {
    const src = read(file);
    const body = src.split("async function resolveStdCostContext")[1]?.split(/\n}\r?\n/)[0] ?? "";
    expect(body).toContain("await requireStdCostUser()");
    expect(body).not.toContain('user?.database ?? "default"');
    expect(body).not.toContain('|| "ADMIN"');
    expect(src).toContain('from "@/lib/stdcost-auth"');
  });

  it("ensureStdCostInfrastructure는 실행 전에 세션·DB 접근을 확인해야 한다", () => {
    const src = read("stdcost-setup.ts");
    const fnStart = src.indexOf("export async function ensureStdCostInfrastructure");
    const guardIdx = src.indexOf("await assertStdCostDatabaseAccess(dbKey)", fnStart);
    const cacheIdx = src.indexOf("const cacheKey", fnStart);
    expect(fnStart).toBeGreaterThan(-1);
    expect(guardIdx).toBeGreaterThan(fnStart);
    expect(guardIdx).toBeLessThan(cacheIdx);
  });

  it("stdcost-auth 헬퍼는 클라이언트 호출이 불가능한 일반 모듈이어야 한다", () => {
    const src = readFileSync(join(__dirname, "../src/lib/stdcost-auth.ts"), "utf-8");
    expect(src).not.toMatch(/^\s*["']use server["']/m);
    expect(src).toContain("throw new StdCostAuthError()");
  });
});
