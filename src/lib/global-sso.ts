import { createPublicKey, createVerify, type KeyObject } from "node:crypto";
import {
  extractDatabaseNameFromUrl,
  getDatabaseOptions,
  getDatabaseUrl,
} from "@/lib/db-config";

/**
 * DuksanGlobal 통합 인증 게이트웨이의 기본 RS256 공개키 (kid: duksan-rs256-a6cc6ee5)
 * - 공개키(Public Key)이므로 서명 검증만 가능하며 티켓 위조에는 사용할 수 없습니다.
 * - 운영 환경에서 키 교체 시 GLOBAL_SSO_PUBLIC_KEY 또는 GLOBAL_SSO_JWKS_URL 환경변수로 오버라이드 가능합니다.
 */
const DEFAULT_GLOBAL_SSO_PUBLIC_KEY_PEM = `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAtWZM8EJrtxSjsKOvqeVH
tLNMMrfG9EW8cilenCGAH1MVSQSJ4gEtLurJ3MA63AMjiTe1z81AHIzrvPdPp7Cv
w9ntB19bxndfF/+xMVh8ti7GPWKjd+S15WU3gSxAlo83p6pt47FUrbz+u/Y91rEp
OETf8Adgw28CkBnIxNUrXvZYln7sTkqJE9ah2RALJShs09ZaY5Qds64LzstWeUyl
qe42vTM3lpOvwoXIEeaN00u0vUNJiTbpClPdPPOLD/SpooIpncB5Ba4ykJniGXVi
P88G1gxmad5JYvWXtaNEuveh6zG1v+yKp0RflqyiFNwMt09s44wUpnGnWL/N+04p
7QIDAQAB
-----END PUBLIC KEY-----`;

export type GlobalSsoClaims = {
  iss: string;
  aud: string;
  sub: string;
  jti: string;
  iat: number;
  exp: number;
  name?: string;
  email?: string;
  accountType?: "ERP" | "GLOBAL_STAFF" | "PARTNER";
  empSeq?: number;
  partnerCustSeq?: number | null;
  partnerName?: string | null;
  countryCode?: string | null;
  dbName?: string | null;
  lang?: string;
  services?: {
    portal?: boolean;
    bi?: boolean;
    wms?: boolean;
  };
};

export type VerifySsoResult =
  | { valid: true; claims: GlobalSsoClaims }
  | { valid: false; reason: string };

const consumedJtiCache = new Map<string, number>();
let jwksCache: { expiresAt: number; keys: Map<string, KeyObject> } | null = null;

function cleanupConsumedJtis() {
  const now = Date.now();
  for (const [jti, expiresAt] of consumedJtiCache.entries()) {
    if (expiresAt <= now) {
      consumedJtiCache.delete(jti);
    }
  }
}

async function resolveCandidatePublicKeys(kid?: string): Promise<KeyObject[]> {
  const candidates: KeyObject[] = [];

  // 1. 환경변수 PEM 직접 지정 우선
  const envPem = (process.env.GLOBAL_SSO_PUBLIC_KEY || "").trim();
  if (envPem) {
    try {
      candidates.push(createPublicKey(envPem.replace(/\\n/g, "\n")));
    } catch (err) {
      console.error("[GlobalSSO] Invalid GLOBAL_SSO_PUBLIC_KEY:", err);
    }
  }

  // 2. JWKS 엔드포인트 설정 시 공개키 캐시 조회 (선택)
  const jwksUrl = (process.env.GLOBAL_SSO_JWKS_URL || "").trim();
  if (jwksUrl) {
    try {
      if (!jwksCache || jwksCache.expiresAt <= Date.now()) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3500);
        try {
          const res = await fetch(jwksUrl, { cache: "no-store", signal: controller.signal });
          if (res.ok) {
            const data = (await res.json()) as { keys?: Array<Record<string, unknown>> };
            const map = new Map<string, KeyObject>();
            for (const jwk of data.keys || []) {
              const keyObj = createPublicKey({ key: jwk as never, format: "jwk" });
              map.set(String(jwk.kid || "default"), keyObj);
            }
            jwksCache = { expiresAt: Date.now() + 10 * 60 * 1000, keys: map };
          }
        } finally {
          clearTimeout(timer);
        }
      }
      if (jwksCache) {
        if (kid && jwksCache.keys.has(kid)) {
          candidates.push(jwksCache.keys.get(kid)!);
        } else {
          for (const k of jwksCache.keys.values()) candidates.push(k);
        }
      }
    } catch {
      // 네트워크 단절 시 내장 공개키로 폴백
    }
  }

  // 3. 내장 기본 공개키
  try {
    candidates.push(createPublicKey(DEFAULT_GLOBAL_SSO_PUBLIC_KEY_PEM));
  } catch {
    // 무시
  }

  return candidates;
}

/**
 * DuksanGlobal이 발급한 일회용 RS256 SSO 티켓을 검증하고 즉시 1회 소비(재사용 차단)합니다.
 */
export async function verifyGlobalSsoTicket(ticket: string | null | undefined): Promise<VerifySsoResult> {
  cleanupConsumedJtis();

  const raw = String(ticket || "").trim();
  const parts = raw.split(".");
  if (parts.length !== 3) {
    return { valid: false, reason: "MALFORMED_TOKEN" };
  }

  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  let header: { alg?: string; kid?: string };
  let payload: GlobalSsoClaims;

  try {
    header = JSON.parse(Buffer.from(encodedHeader, "base64url").toString("utf8"));
    payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
  } catch {
    return { valid: false, reason: "INVALID_PAYLOAD" };
  }

  if (header.alg !== "RS256") {
    return { valid: false, reason: "UNSUPPORTED_ALG" };
  }

  const candidateKeys = await resolveCandidatePublicKeys(header.kid);
  const sigBytes = Buffer.from(encodedSignature, "base64url");
  const signingInput = `${encodedHeader}.${encodedPayload}`;

  let signatureVerified = false;
  for (const pubKey of candidateKeys) {
    try {
      const verifier = createVerify("RSA-SHA256");
      verifier.update(signingInput);
      verifier.end();
      if (verifier.verify(pubKey, sigBytes)) {
        signatureVerified = true;
        break;
      }
    } catch {
      // 다음 후보 키 시도
    }
  }

  if (!signatureVerified) {
    return { valid: false, reason: "INVALID_SIGNATURE" };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const clockSkewSec = 30;
  if (!payload.exp || payload.exp + clockSkewSec < nowSec) {
    return { valid: false, reason: "TOKEN_EXPIRED" };
  }
  if (payload.iat && payload.iat - 60 > nowSec) {
    return { valid: false, reason: "INVALID_IAT" };
  }
  if (payload.aud !== "portal") {
    return { valid: false, reason: "AUDIENCE_MISMATCH" };
  }
  if (!payload.sub || !String(payload.sub).trim()) {
    return { valid: false, reason: "EMPTY_SUBJECT" };
  }
  if (payload.services && payload.services.portal === false) {
    return { valid: false, reason: "FORBIDDEN_SERVICE" };
  }
  if (!payload.jti) {
    return { valid: false, reason: "MISSING_JTI" };
  }
  if (consumedJtiCache.has(payload.jti)) {
    return { valid: false, reason: "TICKET_ALREADY_USED" };
  }

  consumedJtiCache.set(payload.jti, (payload.exp + clockSkewSec + 60) * 1000);
  return { valid: true, claims: payload };
}

/**
 * SSO 티켓의 dbName(예: DUKSAN, DUKSANTEST1)과 일치하는 포털 DB 옵션 키를 찾고,
 * 운영 단일 DB 환경 등에서는 포털의 첫 번째 기본 DB("default")로 안전하게 매핑합니다.
 */
export function resolvePortalDatabaseKeyForSso(claimedDbName?: string | null): string {
  const options = getDatabaseOptions();
  const fallbackKey = options[0]?.key || "default";
  if (!claimedDbName) return fallbackKey;

  const targetUpper = claimedDbName.trim().toUpperCase();
  for (const opt of options) {
    const url = getDatabaseUrl(opt.key);
    const extracted = (extractDatabaseNameFromUrl(url) || "").trim().toUpperCase();
    if (extracted && extracted === targetUpper) {
      return opt.key;
    }
  }
  return fallbackKey;
}
