import net from "net";
import tls from "tls";
import nodemailer from "nodemailer";

/* ============================================================================
 * 1. RFC 3501 Modified UTF-7 인코더 / 디코더 (다우오피스 한글 메일함 완벽 호환)
 *    예: "임시보관함" <-> "&wqTTStN4uLC57A-"
 * ========================================================================== */

export function encodeImapUtf7(str: string): string {
  let out = "";
  let nonAsciiBuf: number[] = [];

  const flushNonAscii = () => {
    if (nonAsciiBuf.length === 0) return;
    const b = Buffer.alloc(nonAsciiBuf.length * 2);
    for (let i = 0; i < nonAsciiBuf.length; i++) {
      b.writeUInt16BE(nonAsciiBuf[i], i * 2);
    }
    const b64 = b.toString("base64").replace(/\//g, ",").replace(/=+$/, "");
    out += `&${b64}-`;
    nonAsciiBuf = [];
  };

  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code >= 0x20 && code <= 0x7e) {
      flushNonAscii();
      if (code === 0x26) {
        out += "&-";
      } else {
        out += str[i];
      }
    } else {
      nonAsciiBuf.push(code);
    }
  }
  flushNonAscii();
  return out;
}

export function decodeImapUtf7(str: string): string {
  return String(str || "").replace(/&([A-Za-z0-9+,]*)-/g, (_, b64Part: string) => {
    if (b64Part === "") return "&";
    const stdB64 = b64Part.replace(/,/g, "/");
    const padded = stdB64 + "=".repeat((4 - (stdB64.length % 4)) % 4);
    const buf = Buffer.from(padded, "base64");
    let decoded = "";
    for (let i = 0; i + 1 < buf.length; i += 2) {
      decoded += String.fromCharCode(buf.readUInt16BE(i));
    }
    return decoded;
  });
}

/* ============================================================================
 * 2. RFC 2047 / RFC 5322 MIME 메일 파서 (UTF-8, EUC-KR/CP949, Base64, QP 지원)
 * ========================================================================== */

function normalizeCharsetLabel(raw?: string | null): string {
  const c = String(raw || "utf-8")
    .trim()
    .toLowerCase()
    .replace(/^["']|["']$/g, "");
  if (
    c === "ks_c_5601-1987" ||
    c === "euc-kr" ||
    c === "euckr" ||
    c === "cp949" ||
    c === "ms949" ||
    c === "x-windows-949"
  ) {
    return "euc-kr";
  }
  if (c === "iso-8859-1" || c === "latin1" || c === "us-ascii") {
    return "latin1";
  }
  return "utf-8";
}

function decodeBufferWithCharset(buf: Buffer, charset?: string | null): string {
  const label = normalizeCharsetLabel(charset);
  try {
    return new TextDecoder(label, { fatal: false }).decode(buf);
  } catch {
    return buf.toString("utf8");
  }
}

function decodeQuotedPrintableToBuffer(input: string): Buffer {
  const cleaned = input.replace(/=[ \t]*\r?\n/g, "");
  const bytes: number[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    if (cleaned[i] === "=" && i + 2 < cleaned.length) {
      const hex = cleaned.slice(i + 1, i + 3);
      if (/^[0-9A-Fa-f]{2}$/.test(hex)) {
        bytes.push(parseInt(hex, 16));
        i += 2;
        continue;
      }
    }
    bytes.push(cleaned.charCodeAt(i) & 0xff);
  }
  return Buffer.from(bytes);
}

export function decodeMimeWords(raw: string): string {
  if (!raw) return "";
  // RFC 2047: 인접한 encoded-word 사이의 공백은 무시
  const joined = raw.replace(/(\?=)\s+(=\?)/g, "$1$2");
  return joined.replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_, charset, enc, text) => {
    const mode = String(enc).toUpperCase();
    if (mode === "B") {
      const buf = Buffer.from(text, "base64");
      return decodeBufferWithCharset(buf, charset);
    }
    const qText = String(text).replace(/_/g, " ");
    const buf = decodeQuotedPrintableToBuffer(qText);
    return decodeBufferWithCharset(buf, charset);
  });
}

export type ParsedEmailAddress = {
  name: string;
  address: string;
  raw: string;
};

export function parseEmailAddressList(headerVal: string): ParsedEmailAddress[] {
  const decoded = decodeMimeWords(headerVal || "").trim();
  if (!decoded) return [];

  // 따옴표 밖의 쉼표/세미콜론 기준으로 분리
  const segments: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < decoded.length; i++) {
    const ch = decoded[i];
    if (ch === '"' && decoded[i - 1] !== "\\") {
      inQuotes = !inQuotes;
      cur += ch;
    } else if ((ch === "," || ch === ";") && !inQuotes) {
      if (cur.trim()) segments.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) segments.push(cur.trim());

  const out: ParsedEmailAddress[] = [];
  for (const seg of segments) {
    const angleMatch = seg.match(/^(.*?)<([^<>@\s]+@[^<>@\s]+)>\s*$/);
    if (angleMatch) {
      const name = angleMatch[1].trim().replace(/^["']|["']$/g, "").trim();
      const address = angleMatch[2].trim();
      out.push({ name: name || address.split("@")[0], address, raw: seg });
      continue;
    }
    const plainMatch = seg.match(/([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/);
    if (plainMatch) {
      const address = plainMatch[1].trim();
      const name = seg
        .replace(plainMatch[0], "")
        .replace(/[<>()"']/g, "")
        .trim();
      out.push({ name: name || address.split("@")[0], address, raw: seg });
    }
  }
  return out;
}

export function stripHtmlToPlainText(html: string): string {
  if (!html) return "";
  return html
    .replace(/<head[\s\S]*?<\/head>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&amp;/gi, "&")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(parseInt(num, 10)))
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function sanitizeEmailHtml(html: string): string {
  if (!html) return "";
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, "")
    .replace(/<object[\s\S]*?<\/object>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript\s*:/gi, "blocked:");
}

export type ParsedAttachmentMeta = {
  filename: string;
  contentType: string;
  sizeBytes: number;
};

export type ParsedMimeMail = {
  headers: Record<string, string>;
  messageId: string;
  inReplyTo: string;
  references: string;
  subject: string;
  date: Date;
  from: ParsedEmailAddress;
  replyTo: ParsedEmailAddress | null;
  toList: ParsedEmailAddress[];
  ccList: ParsedEmailAddress[];
  bodyText: string;
  bodyHtml: string;
  attachments: ParsedAttachmentMeta[];
};

function decodeHeaderBytesSmart(buf: Buffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return decodeBufferWithCharset(buf, "euc-kr");
  }
}

function splitHeaderAndBody(raw: Buffer): { headerBlock: string; bodyBuf: Buffer } {
  for (let i = 0; i < raw.length - 1; i++) {
    if (raw[i] === 0x0d && raw[i + 1] === 0x0a && raw[i + 2] === 0x0d && raw[i + 3] === 0x0a) {
      return {
        headerBlock: decodeHeaderBytesSmart(raw.subarray(0, i)),
        bodyBuf: raw.subarray(i + 4),
      };
    }
    if (raw[i] === 0x0a && raw[i + 1] === 0x0a) {
      return {
        headerBlock: decodeHeaderBytesSmart(raw.subarray(0, i)),
        bodyBuf: raw.subarray(i + 2),
      };
    }
  }
  return { headerBlock: decodeHeaderBytesSmart(raw), bodyBuf: Buffer.alloc(0) };
}

function parseHeadersMap(headerBlock: string): Record<string, string> {
  const unfolded = headerBlock.replace(/\r?\n[ \t]+/g, " ");
  const lines = unfolded.split(/\r?\n/);
  const map: Record<string, string> = {};
  for (const line of lines) {
    const colonIdx = line.indexOf(":");
    if (colonIdx <= 0) continue;
    const key = line.slice(0, colonIdx).trim().toLowerCase();
    const val = line.slice(colonIdx + 1).trim();
    if (map[key]) {
      map[key] = `${map[key]}, ${val}`;
    } else {
      map[key] = val;
    }
  }
  return map;
}

function extractParam(headerVal: string, paramName: string): string | null {
  if (!headerVal) return null;
  // RFC 2231 filename*=UTF-8''...
  const starRegex = new RegExp(`${paramName}\\*\\s*=\\s*([^;'"]+)`, "i");
  const starMatch = headerVal.match(starRegex);
  if (starMatch) {
    const rawVal = starMatch[1].trim();
    const parts = rawVal.split("''");
    if (parts.length === 2) {
      try {
        const pctBytes = Buffer.from(
          parts[1].replace(/%([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))),
          "latin1"
        );
        return decodeBufferWithCharset(pctBytes, parts[0]);
      } catch {
        return decodeURIComponent(parts[1]);
      }
    }
  }
  const regex = new RegExp(`${paramName}\\s*=\\s*(?:"([^"]+)"|'([^']+)'|([^;\\s]+))`, "i");
  const m = headerVal.match(regex);
  if (!m) return null;
  const val = m[1] ?? m[2] ?? m[3] ?? "";
  return decodeMimeWords(val);
}

function decodePartBody(bodyBuf: Buffer, transferEncoding: string): Buffer {
  const enc = (transferEncoding || "").trim().toLowerCase();
  if (enc === "base64") {
    const cleaned = bodyBuf.toString("latin1").replace(/[^A-Za-z0-9+/=]/g, "");
    return Buffer.from(cleaned, "base64");
  }
  if (enc === "quoted-printable") {
    return decodeQuotedPrintableToBuffer(bodyBuf.toString("latin1"));
  }
  return bodyBuf;
}

function splitMultipartBuffer(bodyBuf: Buffer, boundary: string): Buffer[] {
  const bodyLatin1 = bodyBuf.toString("latin1");
  const delim = `--${boundary}`;
  const parts: Buffer[] = [];
  let startPos = bodyLatin1.indexOf(delim);
  if (startPos === -1) return parts;

  while (startPos !== -1) {
    const afterDelim = startPos + delim.length;
    if (bodyLatin1.slice(afterDelim, afterDelim + 2) === "--") {
      break;
    }
    let contentStart = afterDelim;
    if (bodyLatin1.slice(contentStart, contentStart + 2) === "\r\n") {
      contentStart += 2;
    } else if (bodyLatin1[contentStart] === "\n") {
      contentStart += 1;
    }

    const nextPos = bodyLatin1.indexOf(`\n${delim}`, contentStart);
    if (nextPos === -1) break;
    let contentEnd = nextPos;
    if (bodyLatin1[contentEnd - 1] === "\r") {
      contentEnd -= 1;
    }
    parts.push(bodyBuf.subarray(contentStart, contentEnd));
    startPos = nextPos + 1;
  }
  return parts;
}

export function parseRawMimeMessage(rawInput: Buffer | string, fallbackDate?: Date): ParsedMimeMail {
  const rawBuf = Buffer.isBuffer(rawInput) ? rawInput : Buffer.from(rawInput, "utf8");
  const { headerBlock, bodyBuf } = splitHeaderAndBody(rawBuf);
  const headers = parseHeadersMap(headerBlock);

  const plainParts: string[] = [];
  const htmlParts: string[] = [];
  const attachments: ParsedAttachmentMeta[] = [];

  const walkPart = (partHeaders: Record<string, string>, partBody: Buffer, depth = 0) => {
    if (depth > 8) return;
    const ctRaw = partHeaders["content-type"] || "text/plain; charset=utf-8";
    const ctMain = ctRaw.split(";")[0].trim().toLowerCase();
    const dispRaw = partHeaders["content-disposition"] || "";
    const dispMain = dispRaw.split(";")[0].trim().toLowerCase();
    const cte = partHeaders["content-transfer-encoding"] || "";

    if (ctMain.startsWith("multipart/")) {
      const boundary = extractParam(ctRaw, "boundary");
      if (boundary) {
        const subBuffers = splitMultipartBuffer(partBody, boundary);
        for (const sb of subBuffers) {
          const sub = splitHeaderAndBody(sb);
          walkPart(parseHeadersMap(sub.headerBlock), sub.bodyBuf, depth + 1);
        }
        return;
      }
    }

    const filename =
      extractParam(dispRaw, "filename") || extractParam(ctRaw, "name") || "";
    const decodedBytes = decodePartBody(partBody, cte);

    const isAttachment =
      dispMain === "attachment" ||
      (Boolean(filename) && ctMain !== "text/plain" && ctMain !== "text/html");

    if (isAttachment) {
      attachments.push({
        filename: filename || "첨부파일",
        contentType: ctMain,
        sizeBytes: decodedBytes.length,
      });
      return;
    }

    const charset = extractParam(ctRaw, "charset") || "utf-8";
    if (ctMain === "text/plain") {
      plainParts.push(decodeBufferWithCharset(decodedBytes, charset));
    } else if (ctMain === "text/html") {
      htmlParts.push(decodeBufferWithCharset(decodedBytes, charset));
    } else if (filename) {
      attachments.push({
        filename,
        contentType: ctMain,
        sizeBytes: decodedBytes.length,
      });
    }
  };

  walkPart(headers, bodyBuf, 0);

  const rawHtml = htmlParts.join("\n").trim();
  const safeHtml = sanitizeEmailHtml(rawHtml);
  const plainText =
    plainParts.join("\n").trim() || (rawHtml ? stripHtmlToPlainText(rawHtml) : "");

  const subject = decodeMimeWords(headers["subject"] || "").trim() || "(제목 없음)";
  const fromList = parseEmailAddressList(headers["from"] || "");
  const from: ParsedEmailAddress = fromList[0] || {
    name: "알 수 없음",
    address: "unknown@unknown",
    raw: headers["from"] || "",
  };
  const replyToList = parseEmailAddressList(headers["reply-to"] || "");
  const toList = parseEmailAddressList(headers["to"] || "");
  const ccList = parseEmailAddressList(headers["cc"] || "");

  let parsedDate = fallbackDate || new Date();
  if (headers["date"]) {
    const d = new Date(headers["date"]);
    if (!Number.isNaN(d.getTime())) parsedDate = d;
  }

  return {
    headers,
    messageId: (headers["message-id"] || "").trim(),
    inReplyTo: (headers["in-reply-to"] || "").trim(),
    references: (headers["references"] || "").trim(),
    subject,
    date: parsedDate,
    from,
    replyTo: replyToList[0] || null,
    toList,
    ccList,
    bodyText: plainText,
    bodyHtml: safeHtml,
    attachments,
  };
}

/* ============================================================================
 * 3. 다우오피스 호환 IMAP 클라이언트 (BODY.PEEK 비파괴 조회 & 임시보관함/보낸메일함 APPEND)
 * ========================================================================== */

export type ImapConnectionConfig = {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
};

export type ImapMailboxInfo = {
  rawName: string;
  displayName: string;
  flags: string[];
};

export type ImapFetchedRawMail = {
  uid: number;
  flags: string[];
  internalDate: Date;
  rawMime: Buffer;
};

export type ImapFetchedWindowResult = {
  messages: ImapFetchedRawMail[];
  allLiveUids: number[];
};

function quoteImapString(val: string): string {
  return `"${String(val).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function formatImapSearchDate(date: Date): string {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const day = date.getDate();
  const mon = months[date.getMonth()];
  const yr = date.getFullYear();
  return `${day}-${mon}-${yr}`;
}

type ImapParsedRecord = {
  line: string;
  literals: Buffer[];
};

export class ImapSimpleClient {
  private socket: net.Socket | tls.TLSSocket | null = null;
  private rxBuf: Buffer = Buffer.alloc(0);
  private tagSeq = 1;
  private onBufferUpdate: (() => void) | null = null;
  private closedError: Error | null = null;

  async connectAndLogin(cfg: ImapConnectionConfig): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.destroy();
        reject(new Error(`IMAP 서버(${cfg.host}:${cfg.port}) 연결 시간이 초과되었습니다.`));
      }, 12000);

      const onConnected = () => {
        clearTimeout(timer);
        resolve();
      };

      const sock = cfg.secure
        ? tls.connect(
            {
              host: cfg.host,
              port: cfg.port,
              servername: cfg.host,
              rejectUnauthorized: false,
            },
            onConnected
          )
        : net.connect({ host: cfg.host, port: cfg.port }, onConnected);

      this.socket = sock;

      sock.on("data", (chunk: Buffer) => {
        this.rxBuf = Buffer.concat([this.rxBuf, chunk]);
        if (this.onBufferUpdate) this.onBufferUpdate();
      });

      sock.on("error", (err) => {
        clearTimeout(timer);
        this.closedError = err;
        if (this.onBufferUpdate) this.onBufferUpdate();
        reject(err);
      });

      sock.on("close", () => {
        if (!this.closedError) {
          this.closedError = new Error("IMAP 서버 연결이 종료되었습니다.");
        }
        if (this.onBufferUpdate) this.onBufferUpdate();
      });
    });

    // 서버 초기 Greeting (* OK ...) 수신 대기
    const greeting = await this.readNextRecord(10000);
    if (!greeting.line.startsWith("* OK") && !greeting.line.startsWith("* PREAUTH")) {
      throw new Error(`IMAP 서버 초기 응답 오류: ${greeting.line}`);
    }

    // 비밀번호에 특수문자가 있어도 안전하도록 LOGIN 수행
    const loginRes = await this.sendCommand(
      `LOGIN ${quoteImapString(cfg.user)} ${quoteImapString(cfg.pass)}`,
      15000
    );
    if (loginRes.status !== "OK") {
      throw new Error("다우오피스 IMAP 로그인에 실패했습니다. 이메일 계정·비밀번호 및 다우오피스 IMAP 허용 설정을 확인해 주세요.");
    }
  }

  private tryConsumeRecord(): ImapParsedRecord | null {
    let cursor = 0;
    let combinedLine = "";
    const literals: Buffer[] = [];

    while (true) {
      const lfIdx = this.rxBuf.indexOf(0x0a, cursor);
      if (lfIdx === -1) return null;

      const lineEnd = lfIdx > cursor && this.rxBuf[lfIdx - 1] === 0x0d ? lfIdx - 1 : lfIdx;
      const seg = this.rxBuf.subarray(cursor, lineEnd).toString("latin1");
      combinedLine += seg;
      cursor = lfIdx + 1;

      const litMatch = seg.match(/\{(\d+)\}$/);
      if (litMatch) {
        const litLen = parseInt(litMatch[1], 10);
        if (this.rxBuf.length < cursor + litLen) {
          return null; // 아직 literal 바이트가 모두 도착하지 않음
        }
        literals.push(Buffer.from(this.rxBuf.subarray(cursor, cursor + litLen)));
        cursor += litLen;
        combinedLine += ` [LITERAL_${ literals.length - 1 }]`;
        continue;
      }

      this.rxBuf = this.rxBuf.subarray(cursor);
      return { line: combinedLine, literals };
    }
  }

  private async readNextRecord(timeoutMs = 20000): Promise<ImapParsedRecord> {
    const immediate = this.tryConsumeRecord();
    if (immediate) return immediate;

    return new Promise<ImapParsedRecord>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.onBufferUpdate = null;
        reject(new Error("IMAP 응답 대기 시간이 초과되었습니다."));
      }, timeoutMs);

      const check = () => {
        const rec = this.tryConsumeRecord();
        if (rec) {
          clearTimeout(timer);
          this.onBufferUpdate = null;
          resolve(rec);
          return;
        }
        if (this.closedError) {
          clearTimeout(timer);
          this.onBufferUpdate = null;
          reject(this.closedError);
        }
      };

      this.onBufferUpdate = check;
      check();
    });
  }

  private writeRaw(data: string | Buffer): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!this.socket || this.socket.destroyed) {
        return reject(new Error("IMAP 소켓이 연결되어 있지 않습니다."));
      }
      this.socket.write(data, (err) => (err ? reject(err) : resolve()));
    });
  }

  private async sendCommand(
    command: string,
    timeoutMs = 25000
  ): Promise<{ status: "OK" | "NO" | "BAD"; taggedLine: string; records: ImapParsedRecord[] }> {
    const tag = `A${String(this.tagSeq++).padStart(4, "0")}`;
    await this.writeRaw(`${tag} ${command}\r\n`);

    const records: ImapParsedRecord[] = [];
    while (true) {
      const rec = await this.readNextRecord(timeoutMs);
      if (rec.line.startsWith(`${tag} `)) {
        const rest = rec.line.slice(tag.length + 1).trim();
        const statusWord = rest.split(/\s+/)[0]?.toUpperCase();
        const status =
          statusWord === "OK" ? "OK" : statusWord === "NO" ? "NO" : "BAD";
        return { status, taggedLine: rest, records };
      }
      records.push(rec);
    }
  }

  async listMailboxes(): Promise<{
    mailboxes: ImapMailboxInfo[];
    detectedDrafts: string | null;
    detectedSent: string | null;
  }> {
    const res = await this.sendCommand('LIST "" "*"');
    const mailboxes: ImapMailboxInfo[] = [];

    for (const rec of res.records) {
      // 예: * LIST (\HasNoChildren \Drafts) "/" "Drafts"
      const m = rec.line.match(/^\*\s+LIST\s+\(([^)]*)\)\s+(?:"[^"]*"|NIL)\s+(.+)$/i);
      if (!m) continue;
      const flags = m[1]
        .split(/\s+/)
        .map((f) => f.trim())
        .filter(Boolean);
      let rawName = m[2].trim();
      if (rec.literals.length > 0 && rawName.includes("[LITERAL_0]")) {
        rawName = rec.literals[0].toString("latin1");
      } else if (rawName.startsWith('"') && rawName.endsWith('"')) {
        rawName = rawName.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, "\\");
      }
      const displayName = decodeImapUtf7(rawName);
      mailboxes.push({ rawName, displayName, flags });
    }

    // 다우오피스 기본 임시보관함(Drafts / 임시보관함) 우선 탐지 ('임시 보관함' 띄어쓰기보다 기본 폴더 우선)
    const draftsCandidate =
      mailboxes.find((b) => b.flags.some((f) => f.toLowerCase() === "\\drafts")) ||
      mailboxes.find((b) => b.displayName.toLowerCase() === "drafts") ||
      mailboxes.find((b) => b.displayName === "임시보관함") ||
      mailboxes.find((b) => b.displayName.replace(/\s+/g, "") === "임시보관함");

    const sentCandidate =
      mailboxes.find((b) => b.flags.some((f) => f.toLowerCase() === "\\sent")) ||
      mailboxes.find((b) => b.displayName.toLowerCase() === "sent" || b.displayName.toLowerCase() === "sent messages") ||
      mailboxes.find((b) => b.displayName === "보낸메일함") ||
      mailboxes.find((b) => b.displayName.replace(/\s+/g, "") === "보낸메일함");

    return {
      mailboxes,
      detectedDrafts: draftsCandidate?.displayName || null,
      detectedSent: sentCandidate?.displayName || null,
    };
  }

  /**
   * EXAMINE(읽기 전용 오픈) + BODY.PEEK[] 방식으로 메일을 수집하여
   * 다우오피스 웹메일의 '안 읽음' 표시를 절대 변경하지 않습니다.
   */
  async fetchRecentMessages(params: {
    mailbox: string;
    lookbackDays: number;
    maxCount?: number;
  }): Promise<ImapFetchedWindowResult> {
    const encodedBox = encodeImapUtf7(params.mailbox || "INBOX");
    const exam = await this.sendCommand(`EXAMINE ${quoteImapString(encodedBox)}`);
    if (exam.status !== "OK") {
      throw new Error(`메일함('${params.mailbox}')을 열 수 없습니다: ${exam.taggedLine}`);
    }

    const since = new Date();
    since.setDate(since.getDate() - Math.max(1, params.lookbackDays || 3));
    const searchRes = await this.sendCommand(
      `UID SEARCH UNDELETED SINCE ${formatImapSearchDate(since)}`
    );
    if (searchRes.status !== "OK") {
      return { messages: [], allLiveUids: [] };
    }

    const uids: number[] = [];
    for (const rec of searchRes.records) {
      if (rec.line.toUpperCase().startsWith("* SEARCH")) {
        const nums = rec.line
          .slice(8)
          .trim()
          .split(/\s+/)
          .map((n) => parseInt(n, 10))
          .filter((n) => Number.isFinite(n) && n > 0);
        uids.push(...nums);
      }
    }

    if (uids.length === 0) return { messages: [], allLiveUids: [] };
    uids.sort((a, b) => a - b);
    const limit = Math.max(1, Math.min(40, params.maxCount || 20));
    const targetUids = uids.slice(-limit);

    const results: ImapFetchedRawMail[] = [];
    for (const uid of targetUids) {
      const fetchRes = await this.sendCommand(
        `UID FETCH ${uid} (UID FLAGS INTERNALDATE BODY.PEEK[])`,
        30000
      );
      if (fetchRes.status !== "OK") continue;

      for (const rec of fetchRes.records) {
        if (!/^\*\s+\d+\s+FETCH\b/i.test(rec.line)) continue;
        const rawMime = rec.literals[0];
        if (!rawMime || rawMime.length === 0) continue;

        const uidMatch = rec.line.match(/\bUID\s+(\d+)/i);
        const parsedUid = uidMatch ? parseInt(uidMatch[1], 10) : uid;
        const flagMatch = rec.line.match(/\bFLAGS\s+\(([^)]*)\)/i);
        const flags = flagMatch
          ? flagMatch[1].split(/\s+/).filter(Boolean)
          : [];
        if (flags.some((f) => f.toLowerCase() === "\\deleted")) {
          continue;
        }
        const dateMatch = rec.line.match(/\bINTERNALDATE\s+"([^"]+)"/i);
        const internalDate =
          dateMatch && !Number.isNaN(new Date(dateMatch[1]).getTime())
            ? new Date(dateMatch[1])
            : new Date();

        results.push({
          uid: parsedUid,
          flags,
          internalDate,
          rawMime,
        });
      }
    }

    return {
      messages: results.sort((a, b) => b.uid - a.uid),
      allLiveUids: uids,
    };
  }

  /**
   * 다우오피스 임시보관함(Drafts) 또는 보낸메일함(Sent)에 MIME 메일을 직접 저장합니다.
   */
  async appendMessage(params: {
    mailbox: string;
    rawMime: Buffer;
    flags?: string[];
  }): Promise<void> {
    const tag = `A${String(this.tagSeq++).padStart(4, "0")}`;
    const encodedBox = encodeImapUtf7(params.mailbox);
    const flagList = (params.flags && params.flags.length > 0 ? params.flags : ["\\Seen"]).join(" ");

    await this.writeRaw(
      `${tag} APPEND ${quoteImapString(encodedBox)} (${flagList}) {${params.rawMime.length}}\r\n`
    );

    // 서버 Continuation 응답(+ ...) 대기
    while (true) {
      const rec = await this.readNextRecord(15000);
      if (rec.line.startsWith("+")) break;
      if (rec.line.startsWith(`${tag} `)) {
        throw new Error(`IMAP 폴더('${params.mailbox}') 저장 거부: ${rec.line}`);
      }
    }

    await this.writeRaw(params.rawMime);
    await this.writeRaw("\r\n");

    while (true) {
      const rec = await this.readNextRecord(20000);
      if (rec.line.startsWith(`${tag} `)) {
        const rest = rec.line.slice(tag.length + 1).trim();
        if (!rest.toUpperCase().startsWith("OK")) {
          throw new Error(`IMAP 폴더('${params.mailbox}') 저장 실패: ${rest}`);
        }
        break;
      }
    }

    // 다우오피스(테라스메일) 웹메일 폴더 인덱스가 즉시 동기화되도록 SELECT + CHECK 체크포인트 수행
    await this.sendCommand(`SELECT ${quoteImapString(encodedBox)}`, 10000).catch(() => {});
    await this.sendCommand("CHECK", 10000).catch(() => {});
  }

  async logout(): Promise<void> {
    try {
      if (this.socket && !this.socket.destroyed) {
        await this.sendCommand("LOGOUT", 4000).catch(() => {});
      }
    } finally {
      this.destroy();
    }
  }

  destroy(): void {
    try {
      if (this.socket && !this.socket.destroyed) {
        this.socket.destroy();
      }
    } catch {}
    this.socket = null;
  }
}

/* ============================================================================
 * 4. 답장 MIME 빌드(원본 인용구 + 서명 포함) 및 다우오피스 SMTP 발송기
 * ========================================================================== */

function escapeHtml(text: string): string {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export type ReplyComposePayload = {
  fromName: string;
  fromAddress: string;
  to: string;
  cc?: string;
  subject: string;
  draftBodyText: string;
  signatureText?: string | null;
  inReplyTo?: string | null;
  references?: string | null;
  originalFrom?: string | null;
  originalSentAt?: string | null;
  originalSubject?: string | null;
  originalBodyText?: string | null;
};

export function formatReplyHtmlAndText(payload: ReplyComposePayload): {
  text: string;
  html: string;
} {
  const sig = (payload.signatureText || "").trim();
  const mainText = payload.draftBodyText.trim();
  const quoteHeader = payload.originalFrom
    ? `\n\n----- Original Message -----\nFrom: ${payload.originalFrom}\nSent: ${payload.originalSentAt || ""}\nSubject: ${payload.originalSubject || ""}\n\n`
    : "";
  const quotedOriginal = payload.originalBodyText
    ? payload.originalBodyText
        .trim()
        .slice(0, 4000)
        .split("\n")
        .map((line) => `> ${line}`)
        .join("\n")
    : "";

  const fullText = [
    mainText,
    sig ? `\n--\n${sig}` : "",
    quoteHeader ? `${quoteHeader}${quotedOriginal}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const paragraphsHtml = mainText
    .split(/\n{2,}/)
    .map(
      (para) =>
        `<p style="margin:0 0 12px 0;line-height:1.65;font-family:'Malgun Gothic','Apple SD Gothic Neo',sans-serif;font-size:14px;color:#1e293b;">${escapeHtml(para).replace(/\n/g, "<br/>")}</p>`
    )
    .join("");

  const sigHtml = sig
    ? `<div style="margin-top:20px;padding-top:12px;border-top:1px solid #e2e8f0;font-family:'Malgun Gothic',sans-serif;font-size:12px;color:#475569;line-height:1.5;">${escapeHtml(sig).replace(/\n/g, "<br/>")}</div>`
    : "";

  const quoteHtml = payload.originalBodyText
    ? `<div style="margin-top:24px;padding:12px 14px;border-left:3px solid #cbd5e1;background:#f8fafc;font-family:'Malgun Gothic',sans-serif;font-size:12px;color:#64748b;">
        <div style="margin-bottom:8px;font-weight:600;color:#475569;">----- Original Message -----</div>
        ${payload.originalFrom ? `<div><b>From:</b> ${escapeHtml(payload.originalFrom)}</div>` : ""}
        ${payload.originalSentAt ? `<div><b>Sent:</b> ${escapeHtml(payload.originalSentAt)}</div>` : ""}
        ${payload.originalSubject ? `<div style="margin-bottom:8px;"><b>Subject:</b> ${escapeHtml(payload.originalSubject)}</div>` : ""}
        <div style="white-space:pre-wrap;line-height:1.55;">${escapeHtml(payload.originalBodyText.trim().slice(0, 4000))}</div>
      </div>`
    : "";

  return {
    text: fullText,
    html: `<div>${paragraphsHtml}${sigHtml}${quoteHtml}</div>`,
  };
}

export async function buildReplyMimeBuffer(payload: ReplyComposePayload): Promise<Buffer> {
  const { text, html } = formatReplyHtmlAndText(payload);
  const streamTransport = nodemailer.createTransport({
    streamTransport: true,
    newline: "windows",
    buffer: true,
  });

  const headers: Record<string, string> = {};
  if (payload.inReplyTo) headers["In-Reply-To"] = payload.inReplyTo;
  if (payload.references) headers["References"] = payload.references;

  const info = await streamTransport.sendMail({
    from: payload.fromName
      ? `"${payload.fromName.replace(/"/g, "")}" <${payload.fromAddress}>`
      : payload.fromAddress,
    to: payload.to,
    cc: payload.cc || undefined,
    subject: payload.subject,
    text,
    html,
    headers,
  });

  return Buffer.isBuffer(info.message)
    ? info.message
    : Buffer.from(String(info.message || ""), "utf8");
}

export async function sendReplyViaSmtp(params: {
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  authUser: string;
  authPass: string;
  compose: ReplyComposePayload;
}): Promise<{ messageId: string; rawMime: Buffer }> {
  const { text, html } = formatReplyHtmlAndText(params.compose);
  const rawMime = await buildReplyMimeBuffer(params.compose);

  const headers: Record<string, string> = {};
  if (params.compose.inReplyTo) headers["In-Reply-To"] = params.compose.inReplyTo;
  if (params.compose.references) headers["References"] = params.compose.references;

  const mailOptions = {
    from: params.compose.fromName
      ? `"${params.compose.fromName.replace(/"/g, "")}" <${params.compose.fromAddress}>`
      : params.compose.fromAddress,
    to: params.compose.to,
    cc: params.compose.cc || undefined,
    subject: params.compose.subject,
    text,
    html,
    headers,
  };

  // 포트 25/587은 Implicit SSL이 아닌 STARTTLS(secure: false)로 동작하며,
  // 465/587 연결 거부(ECONNREFUSED) 시 사내 구축형 다우오피스 표준 포트(25 -> 587)로 자동 폴백
  const primaryPort = Number(params.smtpPort || 25);
  const primarySecure = primaryPort === 465 ? true : primaryPort === 25 || primaryPort === 587 ? false : Boolean(params.smtpSecure);

  const attempts: Array<{ port: number; secure: boolean }> = [
    { port: primaryPort, secure: primarySecure },
  ];
  if (primaryPort !== 25) attempts.push({ port: 25, secure: false });
  if (primaryPort !== 587) attempts.push({ port: 587, secure: false });

  let lastErr: any = null;
  for (const att of attempts) {
    try {
      const transporter = nodemailer.createTransport({
        host: params.smtpHost,
        port: att.port,
        secure: att.secure,
        auth: {
          user: params.authUser,
          pass: params.authPass,
        },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 20000,
        tls: {
          rejectUnauthorized: false,
        },
      });

      const info = await transporter.sendMail(mailOptions);
      return {
        messageId: String(info.messageId || ""),
        rawMime,
      };
    } catch (err: any) {
      lastErr = err;
      const code = String(err?.code || "");
      const msg = String(err?.message || "");
      // 포트 연결 거부/타임아웃일 때만 대체 SMTP 포트로 폴백하고, 인증 오류(EAUTH) 등은 즉시 중단
      if (code === "ECONNREFUSED" || code === "ETIMEDOUT" || msg.includes("ECONNREFUSED")) {
        continue;
      }
      throw err;
    }
  }

  throw lastErr || new Error("SMTP 서버에 연결할 수 없습니다.");
}
