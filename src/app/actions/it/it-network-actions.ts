"use server";

import { execFile } from "node:child_process";
import dns from "node:dns/promises";
import os from "node:os";
import { promisify } from "node:util";
import { getPrisma } from "@/lib/db";
import { requireItTeamAccess } from "@/lib/it-asset-auth";
import { IT_SUBNET_PRESETS } from "@/lib/it-asset-config";
import { ensureItAssetInfrastructure } from "./it-setup";

const execFileAsync = promisify(execFile);

const DEFAULT_EXT_RULES: Record<string, number[]> = {
  영업부: [2],
  품질: [3, 4],
  연구소: [4],
  관리부: [5],
  생산: [6],
};

const DEFAULT_PHONE_RANGES: [string, string][] = [
  ["070-8858-9100", "070-8858-9199"],
  ["070-8856-1100", "070-8856-1199"],
];

const EXT_MIN = 200;
const EXT_MAX = 899;

export type SeenIpInfo = {
  by: string;
  mac: string;
  host: string;
  last: string;
  subnet: string;
};

export type PhoneReservation = {
  number: string;
  reason: string;
};

export type AutoAssignConfig = {
  phoneRanges: [string, string][];
  phoneReservations: PhoneReservation[];
  extRules: Record<string, number[]>;
};

export type ScanSeenStore = {
  lastScanBySubnet: Record<string, string>;
  seen: Record<string, SeenIpInfo>;
};

export type PhonePersonDto = {
  itemId: string;
  ext: number;
  name: string;
  dept: string;
  ip: string;
  mode: "static" | "dhcp";
  src: "기존" | "신규";
  at: string;
  phones: string[];
  status: string;
  createdBy: string | null;
  createdAt: string;
  updatedBy: string | null;
  updatedAt: string;
};

export type PhonePoolRowDto = {
  number: string;
  status: string;
  exts: string;
  detail: string;
  isInPool: boolean;
  isReserved: boolean;
  isShared: boolean;
  createdBy: string | null;
  createdAt: string;
  updatedBy: string | null;
  updatedAt: string;
};

export type IpScanRowDto = {
  ip: string;
  hostOctet: number;
  state: "REGISTERED" | "DETECTED_UNREGISTERED" | "FREE";
  stateLabel: string;
  by: string;
  mac: string;
  host: string;
  lastSeen: string;
  ledgerInfo: string;
  ledgerId: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedBy: string | null;
  updatedAt: string;
};

function fmtAuditTs(val: Date | string | null | undefined): string {
  if (!val) return "";
  if (val instanceof Date) return val.toISOString().slice(0, 19).replace("T", " ");
  return String(val).slice(0, 19).replace("T", " ");
}

function nowStamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function parseJsonSafe<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function validateSubnetPrefix(prefix: string): string {
  const clean = prefix.trim().endsWith(".") ? prefix.trim() : `${prefix.trim()}.`;
  const m = clean.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.$/);
  if (!m) throw new Error("올바른 IP 대역 형식이 아닙니다 (예: 192.168.101.)");
  const octets = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (octets.some((o) => o < 0 || o > 255)) {
    throw new Error("IP 옥텟 범위(0~255)를 벗어났습니다.");
  }
  return `${octets[0]}.${octets[1]}.${octets[2]}.`;
}

function isValidIpv4(ip: string): boolean {
  const m = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  return [1, 2, 3, 4].every((i) => Number(m[i]) >= 0 && Number(m[i]) <= 255);
}

function normalizePhone(val: string): string {
  const digits = val.replace(/[-\s]/g, "");
  if (!/^070\d{8}$/.test(digits)) {
    throw new Error(`070 번호는 070-8858-9112처럼 11자리로 입력하세요. (입력값: ${val})`);
  }
  return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
}

function buildPhonePool(ranges: [string, string][]): string[] {
  const pool: string[] = [];
  const seen = new Set<string>();
  for (const pair of ranges) {
    if (!Array.isArray(pair) || pair.length !== 2) continue;
    const start = normalizePhone(pair[0]);
    const end = normalizePhone(pair[1]);
    if (start.slice(0, 9) !== end.slice(0, 9) || start > end) {
      throw new Error("070 대역의 시작/끝 번호는 같은 국번이어야 하며 시작 번호가 작아야 합니다.");
    }
    const prefix = start.slice(0, 9);
    const s = parseInt(start.slice(9), 10);
    const e = parseInt(end.slice(9), 10);
    for (let n = s; n <= e; n++) {
      const num = `${prefix}${String(n).padStart(4, "0")}`;
      if (!seen.has(num)) {
        seen.add(num);
        pool.push(num);
      }
    }
  }
  return pool;
}

function getLocalIpv4List(): string[] {
  const ifaces = os.networkInterfaces();
  const ips = new Set<string>();
  for (const list of Object.values(ifaces)) {
    if (!list) continue;
    for (const info of list) {
      if (info.family === "IPv4" && !info.internal && info.address) {
        ips.add(info.address);
      }
    }
  }
  return Array.from(ips).sort();
}

async function pingIpOnce(ip: string, timeoutMs = 450): Promise<boolean> {
  if (!isValidIpv4(ip)) return false;
  try {
    const args =
      process.platform === "win32"
        ? ["-n", "1", "-w", String(timeoutMs), ip]
        : ["-c", "1", "-W", String(Math.max(1, Math.ceil(timeoutMs / 1000))), ip];
    const { stdout } = await execFileAsync("ping", args, {
      timeout: timeoutMs + 1500,
      windowsHide: true,
    });
    return /TTL\s*=/i.test(stdout);
  } catch (err: any) {
    if (err?.stdout && /TTL\s*=/i.test(String(err.stdout))) return true;
    return false;
  }
}

async function pingIpChecked(ip: string, count = 2, timeoutMs = 500): Promise<boolean> {
  for (let i = 0; i < count; i++) {
    if (await pingIpOnce(ip, timeoutMs)) return true;
  }
  return false;
}

async function readArpTable(subnetPrefix: string): Promise<Record<string, string>> {
  const found: Record<string, string> = {};
  try {
    const { stdout } = await execFileAsync("arp", ["-a"], {
      timeout: 5000,
      windowsHide: true,
    });
    for (const line of stdout.split(/\r?\n/)) {
      const m = line.match(
        /\s*(\d+\.\d+\.\d+\.\d+)\s+([0-9a-fA-F]{2}(?:[-:][0-9a-fA-F]{2}){5})(?:\s|$)/
      );
      if (!m) continue;
      const ip = m[1];
      const mac = m[2].toLowerCase().replace(/:/g, "-");
      if (!ip.startsWith(subnetPrefix)) continue;
      const lastOctet = parseInt(ip.split(".")[3], 10);
      if (lastOctet < 2 || lastOctet > 254) continue;
      const firstByte = parseInt(mac.slice(0, 2), 16);
      if (mac !== "00-00-00-00-00-00" && (firstByte & 1) === 0) {
        found[ip] = mac;
      }
    }
  } catch {}
  return found;
}

async function resolveHostnameBounded(ip: string, timeoutMs = 700): Promise<string> {
  if (!isValidIpv4(ip)) return "";
  try {
    const result = await Promise.race([
      dns.reverse(ip).then((names) => names[0] || ""),
      new Promise<string>((resolve) => setTimeout(() => resolve(""), timeoutMs)),
    ]);
    return result || "";
  } catch {
    return "";
  }
}

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const current = idx++;
      results[current] = await fn(items[current]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return results;
}

async function loadSettingJson<T>(
  db: ReturnType<typeof getPrisma>,
  key: string,
  fallback: T
): Promise<T> {
  const row = await db.systemSetting.findUnique({ where: { key } });
  return parseJsonSafe<T>(row?.value, fallback);
}

async function saveSettingJson(
  db: ReturnType<typeof getPrisma>,
  key: string,
  val: unknown
) {
  const str = JSON.stringify(val);
  await db.systemSetting.upsert({
    where: { key },
    update: { value: str },
    create: { key, value: str },
  });
}

function extractPhonesFromFields(fields: Record<string, string>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (n: string) => {
    try {
      const norm = normalizePhone(n);
      if (!seen.has(norm)) {
        seen.add(norm);
        out.push(norm);
      }
    } catch {}
  };

  if (fields["070 전체번호"]) {
    for (const token of fields["070 전체번호"].split(/[,;\n]+/)) {
      if (token.trim()) add(token.trim());
    }
  }
  if (out.length === 0) {
    const c91 = (fields["8858-91XX"] || "").trim();
    if (/^\d{4}$/.test(c91)) add(`070-8858-${c91}`);
    else if (/^\d{8}$/.test(c91)) add(`070-${c91.slice(0, 4)}-${c91.slice(4)}`);
    const c11 = (fields["8856-11XX"] || "").trim();
    if (/^\d{4}$/.test(c11)) add(`070-8856-${c11}`);
  }
  return out;
}

function extractPhoneIp(fields: Record<string, string>): string {
  const full = (fields["IP 전체"] || "").trim();
  if (full && isValidIpv4(full)) return full;
  const raw = (fields["IP 원문"] || "").trim();
  if (!raw || raw.toUpperCase() === "DHCP" || raw === "외") return "";
  if (/^\d{1,3}$/.test(raw)) {
    const n = parseInt(raw, 10);
    if (n >= 1 && n <= 254) return `192.168.1.${n}`;
  }
  if (/^\d{1,3}\.\d{1,3}$/.test(raw)) return `192.168.${raw}`;
  if (isValidIpv4(raw)) return raw;
  return "";
}

function extractLedgerFullIp(
  sheetKey: string,
  fields: Record<string, string>
): string[] {
  const ips: string[] = [];
  if (sheetKey === "PHONE") {
    const pIp = extractPhoneIp(fields);
    if (pIp) ips.push(pIp);
  } else if (sheetKey === "IP_ASSIGN") {
    const gw = (fields["Gateway 원문"] || "").trim();
    const end = (fields["IP 또는 끝자리"] || "").trim();
    const cat = (fields["구분"] || "").trim();
    if (isValidIpv4(end)) {
      ips.push(end);
    } else if (/^\d{1,3}$/.test(end)) {
      if (/^\d{1,3}$/.test(gw)) ips.push(`192.168.${gw}.${end}`);
      else if (cat.includes("100번대")) ips.push(`192.168.100.${end}`);
    }
  } else if (sheetKey === "PUBLIC_IP") {
    const inner = (fields["내부IP 원문"] || "").trim();
    const extra = (fields["그 외 대역폭"] || "").trim();
    for (const txt of [inner, extra]) {
      const matches = txt.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g);
      if (matches) ips.push(...matches.filter(isValidIpv4));
    }
  }
  return ips;
}

async function loadActivePhonePeople(
  db: ReturnType<typeof getPrisma>
): Promise<PhonePersonDto[]> {
  const rows = await db.$queryRaw<any[]>`
    SELECT id, status, fieldsJson, createdBy, createdAt, updatedBy, updatedAt
    FROM dbo.DuksanPortal_IT_LedgerItem
    WHERE sheetKey = 'PHONE' AND status <> N'종료'
    ORDER BY sortOrder ASC
  `;

  const people: PhonePersonDto[] = [];
  for (const r of rows) {
    const f = parseJsonSafe<Record<string, string>>(r.fieldsJson, {});
    const extNum = parseInt(String(f["내선"] || "").trim(), 10);
    if (!Number.isInteger(extNum) || extNum < 100 || extNum > 999) continue;
    const ip = extractPhoneIp(f);
    const mode: "static" | "dhcp" =
      f["IP 방식"] === "dhcp" || (!ip && (f["IP 원문"] || "").toUpperCase() === "DHCP")
        ? "dhcp"
        : ip
        ? "static"
        : "dhcp";
    people.push({
      itemId: String(r.id),
      ext: extNum,
      name: String(f["이름"] || "").trim(),
      dept: String(f["부서"] || "").trim(),
      ip,
      mode,
      src: f["구분"] === "신규" ? "신규" : "기존",
      at: String(f["추가일"] || "").trim(),
      phones: extractPhonesFromFields(f),
      status: String(r.status || "미확인"),
      createdBy: r.createdBy ? String(r.createdBy) : null,
      createdAt: fmtAuditTs(r.createdAt),
      updatedBy: r.updatedBy ? String(r.updatedBy) : null,
      updatedAt: fmtAuditTs(r.updatedAt),
    });
  }
  return people.sort((a, b) => a.ext - b.ext);
}

async function loadSubnetLedgerMap(
  db: ReturnType<typeof getPrisma>,
  subnetPrefix: string
): Promise<
  Map<
    string,
    {
      id: string;
      label: string;
      createdBy: string | null;
      createdAt: string;
      updatedBy: string | null;
      updatedAt: string;
    }
  >
> {
  const rows = await db.$queryRaw<any[]>`
    SELECT id, sheetKey, title, primaryKey, status, fieldsJson, createdBy, createdAt, updatedBy, updatedAt
    FROM dbo.DuksanPortal_IT_LedgerItem
    WHERE sheetKey IN ('PHONE', 'IP_ASSIGN', 'PUBLIC_IP') AND status <> N'종료'
  `;
  const map = new Map<
    string,
    {
      id: string;
      label: string;
      createdBy: string | null;
      createdAt: string;
      updatedBy: string | null;
      updatedAt: string;
    }
  >();
  for (const r of rows) {
    const f = parseJsonSafe<Record<string, string>>(r.fieldsJson, {});
    const ips = extractLedgerFullIp(String(r.sheetKey), f);
    for (const ip of ips) {
      if (!ip.startsWith(subnetPrefix)) continue;
      let label = "";
      if (r.sheetKey === "PHONE") {
        label = `내선 ${f["내선"] || ""} · ${f["이름"] || ""}`.trim();
      } else if (r.sheetKey === "IP_ASSIGN") {
        label = [f["부서"], f["이름"] || f["장비명"]].filter(Boolean).join(" / ") || String(r.title || r.id);
      } else {
        label = `서버: ${f["서버명"] || r.title || r.id}`;
      }
      if (!map.has(ip)) {
        map.set(ip, {
          id: String(r.id),
          label,
          createdBy: r.createdBy ? String(r.createdBy) : null,
          createdAt: fmtAuditTs(r.createdAt),
          updatedBy: r.updatedBy ? String(r.updatedBy) : null,
          updatedAt: fmtAuditTs(r.updatedAt),
        });
      }
    }
  }
  return map;
}

async function appendItChangeLog(
  db: ReturnType<typeof getPrisma>,
  params: {
    targetSheet: string;
    targetId: string;
    fieldName: string;
    beforeValue?: string | null;
    afterValue?: string | null;
    changedBy: string;
    reason?: string | null;
  }
) {
  const id = `CHG-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  await db.$executeRaw`
    INSERT INTO dbo.DuksanPortal_IT_ChangeLog
      (id, changedDate, targetSheet, targetId, fieldName, beforeValue, afterValue, changedBy, reason, isAuto, createdAt)
    VALUES
      (${id}, ${todayIso()}, ${params.targetSheet}, ${params.targetId}, ${params.fieldName},
       ${params.beforeValue ?? null}, ${params.afterValue ?? null}, ${params.changedBy},
       ${params.reason ?? null}, 1, GETDATE())
  `;
}

// ============================================================================
// Public Server Actions (IT_0002, GRP_IT 전용)
// ============================================================================

export async function getItNetworkAssignState(): Promise<{
  serverIps: string[];
  config: AutoAssignConfig;
  scanStore: ScanSeenStore;
  people: PhonePersonDto[];
  phoneRows: PhonePoolRowDto[];
  nextFreePhone: string | null;
  freePhoneCount: number;
  poolTotalCount: number;
  currentUserName: string;
}> {
  const user = await requireItTeamAccess("IT_0002");
  const dbKey = user.database ?? "default";
  await ensureItAssetInfrastructure(dbKey);
  const db = getPrisma(dbKey);

  const [config, scanStore, people] = await Promise.all([
    loadSettingJson<AutoAssignConfig>(db, "IT_AUTO_ASSIGN_CONFIG", {
      phoneRanges: DEFAULT_PHONE_RANGES,
      phoneReservations: [],
      extRules: DEFAULT_EXT_RULES,
    }),
    loadSettingJson<ScanSeenStore>(db, "IT_IP_SCAN_SEEN", {
      lastScanBySubnet: {},
      seen: {},
    }),
    loadActivePhonePeople(db),
  ]);

  const pool = buildPhonePool(config.phoneRanges || DEFAULT_PHONE_RANGES);
  const poolSet = new Set(pool);
  const owners = new Map<string, PhonePersonDto[]>();
  for (const p of people) {
    for (const num of p.phones) {
      if (!owners.has(num)) owners.set(num, []);
      owners.get(num)!.push(p);
    }
  }
  const held = new Map<string, string[]>();
  for (const r of config.phoneReservations || []) {
    if (!held.has(r.number)) held.set(r.number, []);
    held.get(r.number)!.push(r.reason);
  }

  const extraNums = Array.from(new Set([...owners.keys(), ...held.keys()]))
    .filter((n) => !poolSet.has(n))
    .sort();
  const allNumbers = [...pool, ...extraNums];

  const phoneRows: PhonePoolRowDto[] = allNumbers.map((number) => {
    const list = owners.get(number) || [];
    const reasons = held.get(number) || [];
    const isReserved = reasons.length > 0;
    const isShared = list.length > 1;
    let status = isShared ? "공유 사용" : list.length === 1 ? "사용 중" : isReserved ? "보류" : "빈 번호";
    if (list.length > 0 && isReserved) status += " / 보류";
    const names = list.map((p) => p.name || "이름 없음").join(" / ");
    const reasonStr = reasons.join(" / ");
    const firstOwner = list[0];
    return {
      number,
      status,
      exts: list.map((p) => String(p.ext)).join(", "),
      detail: [names, reasonStr].filter(Boolean).join(" · "),
      isInPool: poolSet.has(number),
      isReserved,
      isShared,
      createdBy: firstOwner?.createdBy ?? null,
      createdAt: firstOwner?.createdAt ?? "",
      updatedBy: firstOwner?.updatedBy ?? null,
      updatedAt: firstOwner?.updatedAt ?? "",
    };
  });

  const nextFree = phoneRows.find((r) => r.isInPool && r.status === "빈 번호")?.number || null;
  const freePhoneCount = phoneRows.filter((r) => r.isInPool && r.status === "빈 번호").length;

  return {
    serverIps: getLocalIpv4List(),
    config,
    scanStore,
    people,
    phoneRows,
    nextFreePhone: nextFree,
    freePhoneCount,
    poolTotalCount: pool.length,
    currentUserName: user.name || user.userId,
  };
}

export async function checkSubnetReachability(subnetPrefix: string): Promise<{
  subnet: string;
  serverIps: string[];
  sameSubnet: boolean;
  gatewayReplied: boolean;
  message: string;
}> {
  await requireItTeamAccess("IT_0002");
  const subnet = validateSubnetPrefix(subnetPrefix);
  const serverIps = getLocalIpv4List();
  const sameSubnet = serverIps.some((ip) => ip.startsWith(subnet));
  const gatewayIp = `${subnet}1`;
  const gatewayReplied = await pingIpOnce(gatewayIp, 600);

  let message = "";
  if (sameSubnet && gatewayReplied) {
    message = `동일 대역(${subnet}x) 연결됨 · 게이트웨이(${gatewayIp}) 응답 정상 — Ping + ARP 실시간 스캔 가능`;
  } else if (gatewayReplied) {
    message = `라우팅 경유 도달 가능 · 게이트웨이(${gatewayIp}) 응답 정상 — Ping 실시간 스캔 가능`;
  } else {
    message = `현재 서버(${serverIps.join(", ") || "알 수 없음"})에서 게이트웨이(${gatewayIp}) ICMP 응답 없음 — 방화벽/VLAN 분리 대역일 수 있습니다. 대장+감지기록 기준 배정을 권장합니다.`;
  }

  return { subnet, serverIps, sameSubnet, gatewayReplied, message };
}

export async function getSubnetScanMatrix(subnetPrefix: string): Promise<{
  subnet: string;
  lastScan: string;
  rows: IpScanRowDto[];
  summary: { total: number; registered: number; detectedUnregistered: number; free: number };
}> {
  const user = await requireItTeamAccess("IT_0002");
  const db = getPrisma(user.database ?? "default");
  const subnet = validateSubnetPrefix(subnetPrefix);

  const [scanStore, ledgerMap] = await Promise.all([
    loadSettingJson<ScanSeenStore>(db, "IT_IP_SCAN_SEEN", { lastScanBySubnet: {}, seen: {} }),
    loadSubnetLedgerMap(db, subnet),
  ]);

  const rows: IpScanRowDto[] = [];
  let registered = 0;
  let detectedUnregistered = 0;
  let free = 0;

  for (let n = 2; n <= 254; n++) {
    const ip = `${subnet}${n}`;
    const ledger = ledgerMap.get(ip);
    const seen = scanStore.seen[ip];
    if (ledger) {
      registered++;
      rows.push({
        ip,
        hostOctet: n,
        state: "REGISTERED",
        stateLabel: "대장 등록됨",
        by: seen?.by || "-",
        mac: seen?.mac || "",
        host: seen?.host || "",
        lastSeen: seen?.last || "",
        ledgerInfo: ledger.label,
        ledgerId: ledger.id,
        createdBy: ledger.createdBy,
        createdAt: ledger.createdAt,
        updatedBy: ledger.updatedBy,
        updatedAt: ledger.updatedAt,
      });
    } else if (seen) {
      detectedUnregistered++;
      rows.push({
        ip,
        hostOctet: n,
        state: "DETECTED_UNREGISTERED",
        stateLabel: "미등록 · 네트워크 감지됨",
        by: seen.by,
        mac: seen.mac,
        host: seen.host,
        lastSeen: seen.last,
        ledgerInfo: "",
        ledgerId: null,
        createdBy: null,
        createdAt: "",
        updatedBy: null,
        updatedAt: "",
      });
    } else {
      free++;
      rows.push({
        ip,
        hostOctet: n,
        state: "FREE",
        stateLabel: "응답 없음 (빈 IP 후보)",
        by: "",
        mac: "",
        host: "",
        lastSeen: "",
        ledgerInfo: "",
        ledgerId: null,
        createdBy: null,
        createdAt: "",
        updatedBy: null,
        updatedAt: "",
      });
    }
  }

  return {
    subnet,
    lastScan: scanStore.lastScanBySubnet[subnet] || "",
    rows,
    summary: { total: 253, registered, detectedUnregistered, free },
  };
}

export async function runLiveSubnetScan(subnetPrefix: string): Promise<{
  subnet: string;
  scannedAt: string;
  pingReplyCount: number;
  arpCount: number;
  newlyDetectedCount: number;
  matrix: Awaited<ReturnType<typeof getSubnetScanMatrix>>;
}> {
  const user = await requireItTeamAccess("IT_0002");
  const db = getPrisma(user.database ?? "default");
  const subnet = validateSubnetPrefix(subnetPrefix);

  const hosts = Array.from({ length: 253 }, (_, i) => `${subnet}${i + 2}`);
  const replies = new Set<string>();

  await runWithConcurrency(hosts, 64, async (ip) => {
    if (await pingIpOnce(ip, 450)) {
      replies.add(ip);
    }
  });

  const arp = await readArpTable(subnet);
  const detected = Array.from(new Set([...replies, ...Object.keys(arp)]));
  const timestamp = nowStamp();

  const hostnames = new Map<string, string>();
  await runWithConcurrency(detected, 32, async (ip) => {
    const h = await resolveHostnameBounded(ip, 650);
    if (h) hostnames.set(ip, h);
  });

  const [scanStore, ledgerMap] = await Promise.all([
    loadSettingJson<ScanSeenStore>(db, "IT_IP_SCAN_SEEN", { lastScanBySubnet: {}, seen: {} }),
    loadSubnetLedgerMap(db, subnet),
  ]);

  let newlyDetectedCount = 0;
  for (const ip of detected) {
    if (!scanStore.seen[ip] && !ledgerMap.has(ip)) newlyDetectedCount++;
    scanStore.seen[ip] = {
      by: replies.has(ip) ? (arp[ip] ? "ping+arp" : "ping") : "arp",
      mac: arp[ip] || scanStore.seen[ip]?.mac || "",
      host: hostnames.get(ip) || scanStore.seen[ip]?.host || "",
      last: timestamp,
      subnet,
    };
  }
  scanStore.lastScanBySubnet[subnet] = timestamp;
  await saveSettingJson(db, "IT_IP_SCAN_SEEN", scanStore);

  const matrix = await getSubnetScanMatrix(subnet);
  return {
    subnet,
    scannedAt: timestamp,
    pingReplyCount: replies.size,
    arpCount: Object.keys(arp).length,
    newlyDetectedCount,
    matrix,
  };
}

export async function clearSubnetScanSeen(
  subnetPrefix: string,
  targetIps?: string[]
): Promise<{ success: boolean; clearedCount: number }> {
  const user = await requireItTeamAccess("IT_0002");
  const db = getPrisma(user.database ?? "default");
  const subnet = validateSubnetPrefix(subnetPrefix);

  const scanStore = await loadSettingJson<ScanSeenStore>(db, "IT_IP_SCAN_SEEN", {
    lastScanBySubnet: {},
    seen: {},
  });

  let clearedCount = 0;
  if (targetIps && targetIps.length > 0) {
    for (const ip of targetIps) {
      if (scanStore.seen[ip]) {
        delete scanStore.seen[ip];
        clearedCount++;
      }
    }
  } else {
    for (const ip of Object.keys(scanStore.seen)) {
      if (ip.startsWith(subnet)) {
        delete scanStore.seen[ip];
        clearedCount++;
      }
    }
  }

  await saveSettingJson(db, "IT_IP_SCAN_SEEN", scanStore);
  return { success: true, clearedCount };
}

export type AutoAssignInput = {
  name: string;
  department: string;
  assignPhoneSystem: boolean;
  phoneIpMode: "static" | "dhcp";
  assign070: boolean;
  verifyPhoneNetwork: boolean;
  assignPcIp: boolean;
  pcSubnetPrefix?: string;
  verifyPcNetwork: boolean;
  remark?: string;
};

export type AutoAssignResult = {
  success: boolean;
  error?: string;
  warnings: string[];
  logs: string[];
  assigned?: {
    name: string;
    department: string;
    ext?: number;
    phoneItemId?: string;
    phoneIp?: string;
    phoneMode?: "static" | "dhcp";
    phone070?: string;
    pcItemId?: string;
    pcIp?: string;
    pcSubnet?: string;
  };
};

export async function autoAssignEmployeeResources(
  input: AutoAssignInput
): Promise<AutoAssignResult> {
  const user = await requireItTeamAccess("IT_0002");
  const dbKey = user.database ?? "default";
  await ensureItAssetInfrastructure(dbKey);
  const db = getPrisma(dbKey);
  const actor = `${user.name || user.userId} (${user.userId})`;

  const name = (input.name || "").trim();
  const department = (input.department || "").trim();
  const warnings: string[] = [];
  const logs: string[] = [];

  if (!name) return { success: false, error: "이름을 입력하세요.", warnings, logs };
  if (!department) return { success: false, error: "부서를 선택하거나 입력하세요.", warnings, logs };
  if (!input.assignPhoneSystem && !input.assignPcIp) {
    return { success: false, error: "내선/전화기 배정 또는 사내 PC IP 배정 중 하나 이상을 선택하세요.", warnings, logs };
  }

  const [config, scanStore, people] = await Promise.all([
    loadSettingJson<AutoAssignConfig>(db, "IT_AUTO_ASSIGN_CONFIG", {
      phoneRanges: DEFAULT_PHONE_RANGES,
      phoneReservations: [],
      extRules: DEFAULT_EXT_RULES,
    }),
    loadSettingJson<ScanSeenStore>(db, "IT_IP_SCAN_SEEN", { lastScanBySubnet: {}, seen: {} }),
    loadActivePhonePeople(db),
  ]);

  let scanDirty = false;
  let assignedExt: number | undefined;
  let assignedPhoneIp = "";
  let assigned070 = "";
  let assignedPcIp = "";
  let pcSubnet = "";

  // 1. 내선 + 070 + 전화기 IP 계산
  if (input.assignPhoneSystem) {
    const usedExts = new Set(people.map((p) => p.ext));
    const bands = (config.extRules || DEFAULT_EXT_RULES)[department] || [];
    for (const band of bands) {
      const start = Math.max(EXT_MIN, band * 100);
      const end = Math.min(EXT_MAX, band * 100 + 99);
      for (let ext = start; ext <= end; ext++) {
        if (!usedExts.has(ext)) {
          assignedExt = ext;
          break;
        }
      }
      if (assignedExt !== undefined) break;
    }
    if (assignedExt === undefined) {
      for (let ext = EXT_MIN; ext <= EXT_MAX; ext++) {
        if (!usedExts.has(ext)) {
          assignedExt = ext;
          if (bands.length > 0) {
            warnings.push(
              `${department} 지정 대역(${bands.map((b) => `${b * 100}`).join("·")}번대)이 꽉 차서 ${ext}번을 배정했습니다.`
            );
          }
          break;
        }
      }
    }
    if (assignedExt === undefined) {
      return { success: false, error: "200~899에 남은 내선번호가 없습니다.", warnings, logs };
    }
    logs.push(`내선번호 후보 선정 완료 → ${assignedExt}번 (${department})`);

    if (input.assign070) {
      const pool = buildPhonePool(config.phoneRanges || DEFAULT_PHONE_RANGES);
      const usedPhones = new Set<string>();
      for (const p of people) p.phones.forEach((n) => usedPhones.add(n));
      for (const r of config.phoneReservations || []) usedPhones.add(r.number);
      const free070 = pool.find((n) => !usedPhones.has(n));
      if (!free070) {
        return {
          success: false,
          error: "자동 배정 대역에 남은 070 번호가 없습니다. 배정을 중단했습니다.",
          warnings,
          logs,
        };
      }
      assigned070 = free070;
      logs.push(`070 번호 선정 완료 → ${assigned070}`);
    }

    if (input.phoneIpMode === "static") {
      const phoneSubnet = "192.168.1.";
      const usedPhoneIps = new Set(people.map((p) => p.ip).filter(Boolean));
      const candidates: string[] = [];
      for (let n = 2; n <= 254; n++) {
        const ip = `${phoneSubnet}${n}`;
        if (!usedPhoneIps.has(ip) && !scanStore.seen[ip]) {
          candidates.push(ip);
        }
      }
      for (const ip of candidates.slice(0, 30)) {
        if (!input.verifyPhoneNetwork) {
          assignedPhoneIp = ip;
          logs.push(`${ip} 네트워크 스캔 생략 → 대장 기준 배정`);
          warnings.push("전화기 망(192.168.1.x) 실시간 스캔을 생략하고 대장·감지기록 기준으로 배정했습니다.");
          break;
        }
        logs.push(`${ip} ping / ARP 확인 중...`);
        const replied = await pingIpChecked(ip, 2, 450);
        const arp = await readArpTable(phoneSubnet);
        const mac = arp[ip] || "";
        if (replied || mac) {
          const by = replied ? (mac ? "ping+arp" : "ping") : "arp";
          const host = await resolveHostnameBounded(ip, 500);
          scanStore.seen[ip] = { by, mac, host, last: nowStamp(), subnet: phoneSubnet };
          scanDirty = true;
          logs.push(`${ip} 응답 있음(${by}) → 건너뜀`);
        } else {
          assignedPhoneIp = ip;
          logs.push(`${ip} 응답 없음 → 전화기 IP 배정 확정`);
          break;
        }
      }
      if (!assignedPhoneIp) {
        if (scanDirty) await saveSettingJson(db, "IT_IP_SCAN_SEEN", scanStore);
        return {
          success: false,
          error: "192.168.1.x에서 빈 전화기 IP를 찾지 못했습니다. [실시간 IP 스캔] 탭에서 전체 스캔을 먼저 진행하세요.",
          warnings,
          logs,
        };
      }
    } else {
      logs.push("전화기 IP 방식: DHCP (고정 IP 생략)");
    }
  }

  // 2. 사내 PC IP 자동 배정 (선택 시)
  if (input.assignPcIp) {
    pcSubnet = validateSubnetPrefix(input.pcSubnetPrefix || "192.168.101.");
    const ledgerMap = await loadSubnetLedgerMap(db, pcSubnet);
    const candidates: string[] = [];
    for (let n = 2; n <= 254; n++) {
      const ip = `${pcSubnet}${n}`;
      if (!ledgerMap.has(ip) && !scanStore.seen[ip]) {
        candidates.push(ip);
      }
    }
    for (const ip of candidates.slice(0, 30)) {
      if (!input.verifyPcNetwork) {
        assignedPcIp = ip;
        logs.push(`PC IP ${ip} 네트워크 스캔 생략 → 대장 기준 배정`);
        warnings.push(`PC IP 대역(${pcSubnet}x) 실시간 스캔을 생략하고 대장 기준으로 배정했습니다.`);
        break;
      }
      logs.push(`PC IP ${ip} ping / ARP 확인 중...`);
      const replied = await pingIpChecked(ip, 2, 450);
      const arp = await readArpTable(pcSubnet);
      const mac = arp[ip] || "";
      if (replied || mac) {
        const by = replied ? (mac ? "ping+arp" : "ping") : "arp";
        const host = await resolveHostnameBounded(ip, 500);
        scanStore.seen[ip] = { by, mac, host, last: nowStamp(), subnet: pcSubnet };
        scanDirty = true;
        logs.push(`PC IP ${ip} 응답 있음(${by}) → 건너뜀`);
      } else {
        assignedPcIp = ip;
        logs.push(`PC IP ${ip} 응답 없음 → PC IP 배정 확정`);
        break;
      }
    }
    if (!assignedPcIp) {
      if (scanDirty) await saveSettingJson(db, "IT_IP_SCAN_SEEN", scanStore);
      return {
        success: false,
        error: `${pcSubnet}x 대역에서 빈 PC IP를 찾지 못했습니다.`,
        warnings,
        logs,
      };
    }
  }

  // 3. DB 저장 (PHONE / IP_ASSIGN + ChangeLog)
  const today = todayIso();
  let phoneItemId: string | undefined;
  let pcItemId: string | undefined;

  if (input.assignPhoneSystem && assignedExt !== undefined) {
    const existingIds = await db.$queryRaw<any[]>`
      SELECT id, sortOrder FROM dbo.DuksanPortal_IT_LedgerItem WHERE sheetKey = 'PHONE'
    `;
    let maxNum = existingIds.length;
    let maxSort = existingIds.length;
    for (const r of existingIds) {
      maxSort = Math.max(maxSort, Number(r.sortOrder || 0));
      const m = String(r.id).match(/^TEL-(\d+)$/);
      if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
    }
    phoneItemId = `TEL-${String(maxNum + 1).padStart(4, "0")}`;
    const ipShort = assignedPhoneIp.startsWith("192.168.1.") ? assignedPhoneIp.slice(10) : assignedPhoneIp;
    const c91 = assigned070.startsWith("070-8858-") ? assigned070.slice(9) : "";
    const c11 = assigned070.startsWith("070-8856-") ? assigned070.slice(9) : "";

    const phoneFields: Record<string, string> = {
      내선: String(assignedExt),
      이름: name,
      "원문 상태": "정상",
      부서: department,
      "IP 원문": input.phoneIpMode === "dhcp" ? "DHCP" : ipShort,
      "IP 전체": assignedPhoneIp,
      "IP 방식": input.phoneIpMode,
      구분: "신규",
      추가일: today,
      "070 전체번호": assigned070,
      "8858-91XX": c91,
      "8856-11XX": c11,
    };
    const searchText = [phoneItemId, String(assignedExt), name, department, assignedPhoneIp, assigned070, c91, c11]
      .filter(Boolean)
      .join(" ");

    await db.$executeRaw`
      INSERT INTO dbo.DuksanPortal_IT_LedgerItem
        (id, sheetKey, sortOrder, category, subCategory, primaryKey, title,
         status, ownerName, checkedAt, docId, fieldsJson, searchText, remark,
         createdBy, updatedBy, createdAt, updatedAt)
      VALUES
        (${phoneItemId}, 'PHONE', ${maxSort + 1}, ${department}, N'정상', ${String(assignedExt)}, ${name},
         N'확인완료', ${user.name || user.userId}, ${today}, 'DOC-002',
         ${JSON.stringify(phoneFields)}, ${searchText}, ${input.remark || "자동 배정"},
         ${actor}, ${actor}, GETDATE(), GETDATE())
    `;

    if (assignedPhoneIp && scanStore.seen[assignedPhoneIp]) {
      delete scanStore.seen[assignedPhoneIp];
      scanDirty = true;
    }

    await appendItChangeLog(db, {
      targetSheet: "전화번호",
      targetId: phoneItemId,
      fieldName: "자동 배정(내선/IP/070)",
      afterValue: `${name}(${department}) / 내선 ${assignedExt} / ${assignedPhoneIp || "DHCP"} / ${assigned070 || "070 없음"}`,
      changedBy: actor,
      reason: input.remark || "신규 인원 자동 배정",
    });
  }

  if (input.assignPcIp && assignedPcIp) {
    const preset = IT_SUBNET_PRESETS.find((p) => p.prefix === pcSubnet);
    const existingIds = await db.$queryRaw<any[]>`
      SELECT id, sortOrder FROM dbo.DuksanPortal_IT_LedgerItem WHERE sheetKey = 'IP_ASSIGN'
    `;
    let maxNum = existingIds.length;
    let maxSort = existingIds.length;
    for (const r of existingIds) {
      maxSort = Math.max(maxSort, Number(r.sortOrder || 0));
      const m = String(r.id).match(/^IP-(\d+)$/);
      if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
    }
    pcItemId = `IP-${String(maxNum + 1).padStart(4, "0")}`;
    const octets = assignedPcIp.split(".");
    const gwOctet = octets[2];
    const lastOctet = octets[3];
    const kindLabel = pcSubnet === "192.168.100." ? "100번대 IP" : "일반 IP";

    const pcFields: Record<string, string> = {
      구분: kindLabel,
      "공장 또는 건물": preset?.factory || "안산",
      층: preset?.floor || "",
      "Gateway 원문": gwOctet,
      부서: department,
      이름: name,
      "IP 또는 끝자리": lastOctet,
      비고: input.remark || `자동 배정 (${today}, ${assignedPcIp})`,
      장비명: `${name} PC`,
      Hostname: "",
      MAC: "",
      제조사: "",
      NetBIOS: "",
    };
    const searchText = [pcItemId, kindLabel, preset?.factory, department, name, assignedPcIp, gwOctet, lastOctet]
      .filter(Boolean)
      .join(" ");

    await db.$executeRaw`
      INSERT INTO dbo.DuksanPortal_IT_LedgerItem
        (id, sheetKey, sortOrder, category, subCategory, primaryKey, title,
         status, ownerName, checkedAt, docId, fieldsJson, searchText, remark,
         createdBy, updatedBy, createdAt, updatedAt)
      VALUES
        (${pcItemId}, 'IP_ASSIGN', ${maxSort + 1}, ${kindLabel}, ${preset?.factory || "안산"},
         ${`${gwOctet}.${lastOctet}`}, ${name},
         N'확인완료', ${user.name || user.userId}, ${today}, ${pcSubnet === "192.168.100." ? "DOC-004" : "DOC-003"},
         ${JSON.stringify(pcFields)}, ${searchText}, ${pcFields["비고"]},
         ${actor}, ${actor}, GETDATE(), GETDATE())
    `;

    if (scanStore.seen[assignedPcIp]) {
      delete scanStore.seen[assignedPcIp];
      scanDirty = true;
    }

    await appendItChangeLog(db, {
      targetSheet: "IP_배정",
      targetId: pcItemId,
      fieldName: "PC IP 자동 배정",
      afterValue: `${name}(${department}) / ${assignedPcIp} (${preset?.label || pcSubnet})`,
      changedBy: actor,
      reason: input.remark || "신규 인원 PC IP 자동 배정",
    });
  }

  if (scanDirty) {
    await saveSettingJson(db, "IT_IP_SCAN_SEEN", scanStore);
  }

  return {
    success: true,
    warnings,
    logs,
    assigned: {
      name,
      department,
      ext: assignedExt,
      phoneItemId,
      phoneIp: assignedPhoneIp || (input.assignPhoneSystem ? "DHCP" : undefined),
      phoneMode: input.assignPhoneSystem ? input.phoneIpMode : undefined,
      phone070: assigned070 || undefined,
      pcItemId,
      pcIp: assignedPcIp || undefined,
      pcSubnet: pcSubnet || undefined,
    },
  };
}

export async function updatePerson070Numbers(
  itemId: string,
  numbersText: string
): Promise<{ success: boolean; error?: string }> {
  const user = await requireItTeamAccess("IT_0002");
  const db = getPrisma(user.database ?? "default");
  const actor = `${user.name || user.userId} (${user.userId})`;

  try {
    const rawTokens = numbersText
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const normalized = rawTokens.map(normalizePhone);
    if (normalized.length !== new Set(normalized).size) {
      return { success: false, error: "같은 070 번호를 중복 입력했습니다." };
    }

    const [config, people] = await Promise.all([
      loadSettingJson<AutoAssignConfig>(db, "IT_AUTO_ASSIGN_CONFIG", {
        phoneRanges: DEFAULT_PHONE_RANGES,
        phoneReservations: [],
        extRules: DEFAULT_EXT_RULES,
      }),
      loadActivePhonePeople(db),
    ]);

    const target = people.find((p) => p.itemId === itemId);
    if (!target) return { success: false, error: "해당 내선 인원을 찾을 수 없습니다." };

    const prevSet = new Set(target.phones);
    const usedByOthers = new Set<string>();
    for (const p of people) {
      if (p.itemId === itemId) continue;
      p.phones.forEach((n) => usedByOthers.add(n));
    }
    for (const r of config.phoneReservations || []) usedByOthers.add(r.number);

    const conflicts = normalized.filter((n) => !prevSet.has(n) && usedByOthers.has(n));
    if (conflicts.length > 0) {
      return {
        success: false,
        error: `이미 사용 중이거나 보류된 번호입니다: ${conflicts.join(", ")}`,
      };
    }

    const row = await db.$queryRaw<any[]>`
      SELECT fieldsJson FROM dbo.DuksanPortal_IT_LedgerItem WHERE id = ${itemId}
    `;
    const fields = parseJsonSafe<Record<string, string>>(row[0]?.fieldsJson, {});
    fields["070 전체번호"] = normalized.join(", ");
    fields["8858-91XX"] = normalized
      .filter((n) => n.startsWith("070-8858-"))
      .map((n) => n.slice(9))
      .join(", ");
    fields["8856-11XX"] = normalized
      .filter((n) => n.startsWith("070-8856-"))
      .map((n) => n.slice(9))
      .join(", ");

    const searchText = [itemId, ...Object.values(fields).filter(Boolean)].join(" ");
    await db.$executeRaw`
      UPDATE dbo.DuksanPortal_IT_LedgerItem
      SET fieldsJson = ${JSON.stringify(fields)}, searchText = ${searchText},
          updatedBy = ${actor}, updatedAt = GETDATE()
      WHERE id = ${itemId}
    `;

    await appendItChangeLog(db, {
      targetSheet: "전화번호",
      targetId: itemId,
      fieldName: "070 번호 수정",
      beforeValue: target.phones.join(", ") || "(없음)",
      afterValue: normalized.join(", ") || "(해제)",
      changedBy: actor,
      reason: `내선 ${target.ext} (${target.name}) 070 번호 변경`,
    });

    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "수정 실패" };
  }
}

export async function saveItPhoneRanges(
  rangesText: string
): Promise<{ success: boolean; error?: string }> {
  const user = await requireItTeamAccess("IT_0002");
  const db = getPrisma(user.database ?? "default");
  const actor = `${user.name || user.userId} (${user.userId})`;

  try {
    const parsed: [string, string][] = [];
    for (const line of rangesText.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const parts = trimmed.split("~").map((s) => s.trim());
      if (parts.length !== 2) {
        return { success: false, error: "각 줄을 '070-8858-9100 ~ 070-8858-9199' 형식으로 입력하세요." };
      }
      parsed.push([normalizePhone(parts[0]), normalizePhone(parts[1])]);
    }
    buildPhonePool(parsed);

    const config = await loadSettingJson<AutoAssignConfig>(db, "IT_AUTO_ASSIGN_CONFIG", {
      phoneRanges: DEFAULT_PHONE_RANGES,
      phoneReservations: [],
      extRules: DEFAULT_EXT_RULES,
    });
    const before = config.phoneRanges.map((r) => r.join("~")).join(", ");
    config.phoneRanges = parsed;
    await saveSettingJson(db, "IT_AUTO_ASSIGN_CONFIG", config);

    await appendItChangeLog(db, {
      targetSheet: "전화번호",
      targetId: "070_RANGES",
      fieldName: "070 자동배정 대역 변경",
      beforeValue: before,
      afterValue: parsed.map((r) => r.join("~")).join(", "),
      changedBy: actor,
      reason: "070 대역 설정 수정",
    });

    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "대역 저장 오류" };
  }
}

export async function manageItPhoneReservation(input: {
  action: "add" | "release";
  numbers: string[];
  reason?: string;
}): Promise<{ success: boolean; error?: string }> {
  const user = await requireItTeamAccess("IT_0002");
  const db = getPrisma(user.database ?? "default");
  const actor = `${user.name || user.userId} (${user.userId})`;

  try {
    const config = await loadSettingJson<AutoAssignConfig>(db, "IT_AUTO_ASSIGN_CONFIG", {
      phoneRanges: DEFAULT_PHONE_RANGES,
      phoneReservations: [],
      extRules: DEFAULT_EXT_RULES,
    });

    const normalized = input.numbers.map(normalizePhone);
    if (input.action === "add") {
      const existing = new Set(config.phoneReservations.map((r) => r.number));
      for (const n of normalized) {
        if (!existing.has(n)) {
          config.phoneReservations.push({
            number: n,
            reason: (input.reason || "수동 보류").trim(),
          });
          existing.add(n);
        }
      }
    } else {
      const removeSet = new Set(normalized);
      config.phoneReservations = config.phoneReservations.filter((r) => !removeSet.has(r.number));
    }

    await saveSettingJson(db, "IT_AUTO_ASSIGN_CONFIG", config);

    await appendItChangeLog(db, {
      targetSheet: "전화번호",
      targetId: normalized.join(", ").slice(0, 50),
      fieldName: input.action === "add" ? "070 번호 보류 등록" : "070 번호 보류 해제",
      afterValue: normalized.join(", "),
      changedBy: actor,
      reason: input.reason || (input.action === "add" ? "재배정 방지 보류" : "사용 종료 확인 후 보류 해제"),
    });

    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "보류 처리 실패" };
  }
}

/**
 * 교환기 업로드용 27열 CSV (upload_template.csv 동일 명세) 생성
 */
export async function generatePbxUploadCsv(onlyNew: boolean = true): Promise<{
  success: boolean;
  csvText?: string;
  count?: number;
  error?: string;
}> {
  const user = await requireItTeamAccess("IT_0002");
  const db = getPrisma(user.database ?? "default");
  const people = await loadActivePhonePeople(db);
  const targets = onlyNew ? people.filter((p) => p.src === "신규") : people;

  if (targets.length === 0) {
    return {
      success: false,
      error: onlyNew ? "추가된 신규 인원이 없습니다." : "내보낼 내선 인원이 없습니다.",
    };
  }

  const headers = [
    "내선번호\n\n(필수)",
    "did\n\n(0으로 시작시 ''필요)",
    "dod\n\n(0으로 시작시 ''필요)",
    "이름",
    "인증id\n\n12자이상 수,영,특 조합, \n\n중복불가",
    "암호\n\n(필수)\n\n12자이상 수,영,특 조합",
    "vm암호",
    "web암호\n\n(필수)\n\n6자이상 수,영,특 조합",
    "프로파일",
    "MAC",
    "벨시간",
    "DTMF",
    "언어",
    "WAN 등록",
    "SIPS/SRTP",
    "SRTPCipher",
    "e1_did\n\n(0으로 시작시 ''필요)",
    "e1_dod\n\n(0으로 시작시 ''필요)",
    "과금번호",
    "자동개통IP",
    "IP 주소",
    "서브넷\n\n마스크",
    "기본\n\n라우터",
    "단축내선그룹",
    "단축내선",
    "ACL",
    "당겨받기그룹",
  ];

  const esc = (v: string) => {
    const s = String(v ?? "");
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const rows: string[][] = [headers, Array(27).fill("======")];
  for (const p of targets) {
    const row = Array(27).fill("");
    row[0] = String(p.ext);
    row[3] = p.name;
    row[8] = "Default_profile";
    row[10] = "50";
    row[11] = "info";
    row[12] = "kr";
    row[13] = "no";
    row[14] = "no";
    row[15] = "AES_CM_128_HMAC_SHA1_32";
    row[19] = p.mode;
    row[20] = p.ip;
    row[21] = p.ip ? "255.255.255.0" : "";
    row[22] = p.ip ? "192.168.1.1" : "";
    rows.push(row);
  }

  return {
    success: true,
    csvText: rows.map((r) => r.map(esc).join(",")).join("\r\n"),
    count: targets.length,
  };
}
