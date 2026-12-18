import crypto from "crypto";

const VAULT_PREFIX = "v1";
const SALT = "duksan-portal-mail-credential-vault-v1";

function deriveVaultKey(): Buffer {
  const secret =
    process.env.MAIL_VAULT_SECRET ||
    process.env.AUTH_SECRET ||
    "duksan-portal-dev-local-secret-key-change-in-prod";
  return crypto.scryptSync(secret, SALT, 32);
}

/**
 * 메일 계정 비밀번호를 AES-256-GCM으로 암호화하여 DB 저장용 문자열로 변환합니다.
 */
export function encryptMailSecret(plainText: string): string {
  const key = deriveVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${VAULT_PREFIX}:${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

/**
 * 암호화된 메일 계정 비밀번호를 복호화합니다. (서버 사이드 IMAP/SMTP 연결 시에만 사용)
 */
export function decryptMailSecret(payload: string): string {
  const trimmed = String(payload || "").trim();
  if (!trimmed) return "";
  const parts = trimmed.split(":");
  if (parts.length !== 4 || parts[0] !== VAULT_PREFIX) {
    throw new Error("저장된 메일 인증 정보 형식이 올바르지 않습니다. 비밀번호를 다시 저장해 주세요.");
  }
  const [, ivHex, tagHex, dataHex] = parts;
  const key = deriveVaultKey();
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, "hex")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

