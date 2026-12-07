import { getPrisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

async function getDb() {
  try {
    const user = await getCurrentUser("ADMIN");
    return getPrisma(user?.database ?? "default");
  } catch {
    return getPrisma("default");
  }
}

const statusLabel: Record<string, string> = {
  ACTIVE: "활성",
  INVITED: "초대됨",
  SUSPENDED: "중지됨",
};

function formatCompactKrw(value: bigint | number | null | undefined) {
  const numberValue = Number(value ?? 0);

  if (numberValue >= 1_000_000) {
    return `₩${(numberValue / 1_000_000).toFixed(1)}M`;
  }

  return new Intl.NumberFormat("ko-KR", {
    style: "currency",
    currency: "KRW",
    maximumFractionDigits: 0,
  }).format(numberValue);
}

function formatRelativeTime(date: Date | null) {
  if (!date) {
    return "-";
  }

  const diffMinutes = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60_000));

  if (diffMinutes < 1) {
    return "방금 전";
  }

  if (diffMinutes < 60) {
    return `${diffMinutes}분 전`;
  }

  const diffHours = Math.floor(diffMinutes / 60);

  if (diffHours < 24) {
    return `${diffHours}시간 전`;
  }

  return new Intl.DateTimeFormat("ko-KR", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function getInitials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export async function getDashboardMetrics() {
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const [activeUsers, revenue, recentAuditEvents] = await Promise.all([
    (await getDb()).user.count(),
    (await getDb()).revenueChannel.aggregate({
      _sum: {
        orders: true,
        revenueKrw: true,
      },
    }),
    (await getDb()).auditEvent.count({
      where: {
        createdAt: {
          gte: oneDayAgo,
        },
      },
    }),
  ]);

  return {
    activeUsers: activeUsers.toLocaleString("ko-KR"),
    monthlyRevenue: formatCompactKrw(revenue._sum.revenueKrw),
    completedOrders: (revenue._sum.orders ?? 0).toLocaleString("ko-KR"),
    openAlerts: recentAuditEvents.toLocaleString("ko-KR"),
  };
}

export async function getRevenueRows() {
  const rows = await (await getDb()).revenueChannel.findMany({
    orderBy: {
      revenueKrw: "desc",
    },
  });

  return rows.map((row) => ({
    channel: row.channel,
    orders: row.orders.toLocaleString("ko-KR"),
    conversion: `${row.conversionRate.toString()}%`,
    revenue: formatCompactKrw(row.revenueKrw),
    status: row.status,
  }));
}

export async function getRecentActivity() {
  const activity = await (await getDb()).auditEvent.findMany({
    orderBy: {
      createdAt: "desc",
    },
    take: 6,
  });

  return activity.map((item) => ({
    id: item.id,
    title: item.action,
    description: `${item.actorEmail} · ${item.target}`,
    time: formatRelativeTime(item.createdAt),
  }));
}

export async function getAdminUsers() {
  const users = await (await getDb()).user.findMany({
    orderBy: {
      userId: "asc",
    },
    include: {
      groups: {
        include: {
          group: true,
        },
      },
    },
  });

  return users.map((user) => ({
    id: user.userId,
    name: user.userName || user.userId,
    initials: getInitials(user.userName || user.userId),
    email: user.userId,
    role: (
      user.userId.toLowerCase() === "admin" ||
      user.groups.some(
        (g) =>
          g.group.code === "GRP_SYSTEM" ||
          g.group.code === "GRP_ADMIN" ||
          g.group.code === "ADMIN" ||
          g.group.code.startsWith("GRP_ADMIN_") ||
          g.group.name === "시스템/운영 관리 그룹" ||
          g.group.name === "시스템 관리자" ||
          Boolean(g.group.description && g.group.description.includes("관리자 콘솔"))
      )
    )
      ? "ADMIN"
      : "USER",
    rawStatus: "ACTIVE",
    status: "활성",
    lastSeen: "-",
    groups: user.groups.map((g) => ({
      id: g.group.id,
      code: g.group.code,
      name: g.group.name,
    })),
  }));
}

export async function getAuditEvents() {
  const events = await (await getDb()).auditEvent.findMany({
    orderBy: {
      createdAt: "desc",
    },
    take: 20,
  });

  return events.map((event) => ({
    id: event.id,
    action: event.action,
    actor: event.actorEmail,
    target: event.target,
    time: new Intl.DateTimeFormat("ko-KR", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(event.createdAt),
  }));
}

export async function getSystemSettings(): Promise<Record<string, string>> {
  const settings = await (await getDb()).systemSetting.findMany();
  const map: Record<string, string> = {
    serviceName: "DUKSAN Portal",
    timeZone: "Asia/Seoul",
    alertEmail: "admin@duksan.local",
    siteName: "DUKSAN Portal Admin",
    allowRegistration: "false",
    maintenanceMode: "false",
  };
  for (const s of settings) {
    map[s.key] = s.value;
  }
  return map;
}

export async function saveSystemSettings(settings: Record<string, string>) {
  const user = await getCurrentUser("ADMIN");
  if (!user || user.role === "USER") {
    throw new Error("관리자 권한이 필요합니다.");
  }
  const db = await getDb();
  await Promise.all(
    Object.entries(settings).map(([key, value]) =>
      db.systemSetting.upsert({
        where: { key },
        update: { value },
        create: { key, value },
      }),
    ),
  );
}

export type LoginPolicy = {
  minLength: number;
  preventConsecutive: number;
  requireNumbers: number;
  requireUppercase: number;
  requireLowercase: number;
  requireSpecial: number;
  historyLimit: number;
  encryptionMethod: string;
  validityDays: number;
  warningDays: number;
  transmissionMethod: string;
  adminEmail: string;
  requireChangeAutoGenerated: boolean;
  useDefaultPassword: boolean;
  defaultPassword?: string;
  usePasswordManager: boolean;
  sessionTimeoutHours: number;
  singleLoginOnly: boolean;
  screenLockMinutes: number;
  lockoutTimeMinutes: number;
  maxFailedAttempts: number;
  dormantDays: number;
  notifyOnRequest: boolean;
  notifyOnLockout: boolean;
  notifyOnDormant: boolean;
  useDeviceAuth: boolean;
};

export const DEFAULT_LOGIN_POLICY: LoginPolicy = {
  minLength: 6,
  preventConsecutive: 0,
  requireNumbers: 1,
  requireUppercase: 0,
  requireLowercase: 1,
  requireSpecial: 1,
  historyLimit: 3,
  encryptionMethod: "SHA-512",
  validityDays: 90,
  warningDays: 10,
  transmissionMethod: "MAIL",
  adminEmail: "admin@duksan.local",
  requireChangeAutoGenerated: true,
  useDefaultPassword: false,
  defaultPassword: "",
  usePasswordManager: true,
  sessionTimeoutHours: 2160,
  singleLoginOnly: false,
  screenLockMinutes: 10000,
  lockoutTimeMinutes: 0,
  maxFailedAttempts: 5,
  dormantDays: 90,
  notifyOnRequest: true,
  notifyOnLockout: true,
  notifyOnDormant: true,
  useDeviceAuth: false,
};

export async function getLoginPolicy(dbName?: string): Promise<LoginPolicy> {
  try {
    const db = dbName ? getPrisma(dbName) : await getDb();
    const setting = await db.systemSetting.findUnique({
      where: { key: "LOGIN_POLICY" },
    });

    if (!setting || !setting.value) {
      return DEFAULT_LOGIN_POLICY;
    }

    return { ...DEFAULT_LOGIN_POLICY, ...JSON.parse(setting.value) };
  } catch (e) {
    return DEFAULT_LOGIN_POLICY;
  }
}

export async function saveLoginPolicy(policy: Partial<LoginPolicy>) {
  const user = await getCurrentUser("ADMIN");
  if (!user || user.role === "USER") {
    throw new Error("관리자 권한이 필요합니다.");
  }
  const db = await getDb();
  const current = await getLoginPolicy();
  const updated = { ...current, ...policy };

  await db.systemSetting.upsert({
    where: { key: "LOGIN_POLICY" },
    update: { value: JSON.stringify(updated) },
    create: { key: "LOGIN_POLICY", value: JSON.stringify(updated) },
  });
}
