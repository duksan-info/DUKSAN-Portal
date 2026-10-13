import { describe, it, expect } from "vitest";
import { createHmac } from "node:crypto";

function base64UrlToBytes(str: string): Uint8Array {
  let base64 = str.replace(/-/g, "+").replace(/_/g, "/");
  while (base64.length % 4) {
    base64 += "=";
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

const TEST_SECRET = "super-secure-production-test-secret-2026";

function signToken(payload: object, secret: string): string {
  const json = JSON.stringify(payload);
  const encodedPayload = Buffer.from(json).toString("base64url");
  const signature = createHmac("sha256", secret).update(encodedPayload).digest("base64url");
  return `${encodedPayload}.${signature}`;
}

async function verifyTokenWithWebCrypto(token: string, secret: string): Promise<any | null> {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) return null;

  try {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );

    const sigBytes = base64UrlToBytes(signature);
    const dataBytes = encoder.encode(encodedPayload);
    const isValid = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes as unknown as BufferSource,
      dataBytes as unknown as BufferSource
    );
    if (!isValid) return null;

    const payloadBytes = base64UrlToBytes(encodedPayload);
    const payloadJson = new TextDecoder().decode(payloadBytes);
    const payload = JSON.parse(payloadJson);

    if (!payload || typeof payload.expiresAt !== "number" || payload.expiresAt < Date.now()) {
      return null;
    }

    return payload.user;
  } catch {
    return null;
  }
}

describe("Web Crypto HMAC Session Verification (세션 보안 검증)", () => {
  it("유효한 HMAC 서명이 첨부된 토큰을 Web Crypto로 성공적으로 검증해야 한다", async () => {
    const validUser = {
      id: "usr_admin_01",
      userId: "admin",
      role: "ADMIN",
      database: "default",
    };
    const expiresAt = Date.now() + 1000 * 60 * 60; // 1시간 뒤
    const token = signToken({ user: validUser, expiresAt }, TEST_SECRET);

    const result = await verifyTokenWithWebCrypto(token, TEST_SECRET);
    expect(result).not.toBeNull();
    expect(result.userId).toBe("admin");
    expect(result.role).toBe("ADMIN");
  });

  it("변조된 페이로드는 HMAC 서명 검증에서 실패해야 한다", async () => {
    const user = { id: "usr_normal", userId: "guest", role: "USER" };
    const expiresAt = Date.now() + 1000 * 60 * 60;
    const token = signToken({ user, expiresAt }, TEST_SECRET);

    const [encodedPayload, signature] = token.split(".");
    // 권한을 ADMIN으로 변조한 가짜 페이로드
    const tamperedUser = { id: "usr_normal", userId: "guest", role: "ADMIN" };
    const tamperedPayload = Buffer.from(JSON.stringify({ user: tamperedUser, expiresAt })).toString("base64url");
    const tamperedToken = `${tamperedPayload}.${signature}`;

    const result = await verifyTokenWithWebCrypto(tamperedToken, TEST_SECRET);
    expect(result).toBeNull(); // 위변조 차단 확인
  });

  it("만료 기한(expiresAt)이 지난 세션 토큰은 거부되어야 한다", async () => {
    const expiredUser = { id: "usr_02", userId: "testuser", role: "USER" };
    const expiredAt = Date.now() - 1000 * 60; // 1분 전 만료
    const token = signToken({ user: expiredUser, expiresAt: expiredAt }, TEST_SECRET);

    const result = await verifyTokenWithWebCrypto(token, TEST_SECRET);
    expect(result).toBeNull();
  });

  it("다른 시크릿 키로 서명된 토큰은 거부되어야 한다", async () => {
    const user = { id: "usr_03", userId: "attacker", role: "ADMIN" };
    const expiresAt = Date.now() + 1000 * 60 * 60;
    const token = signToken({ user, expiresAt }, "wrong-secret-key-12345");

    const result = await verifyTokenWithWebCrypto(token, TEST_SECRET);
    expect(result).toBeNull();
  });
});
