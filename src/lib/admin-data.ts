import { getPrisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

async function getDb() {
  const user = await getCurrentUser();
  return getPrisma(user?.database ?? "default");
}

const statusLabel = {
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
  return {
    activeUsers: "1,245",
    monthlyRevenue: "₩12.4M",
    completedOrders: "3,841",
    openAlerts: "12",
  };
}

export async function getRevenueRows() {
  return [
    { channel: "B2B 영업", orders: "1,240", conversion: "12.4%", revenue: "₩8.2M", status: "STABLE" },
    { channel: "온라인 스토어", orders: "892", conversion: "4.2%", revenue: "₩2.1M", status: "GROWING" },
    { channel: "제휴 파트너", orders: "450", conversion: "8.1%", revenue: "₩1.5M", status: "DECLINING" },
  ];
}

export async function getRecentActivity() {
  return [
    { id: "1", title: "사용자 로그인", description: "admin@duksan.com · 시스템 대시보드", time: "방금 전" },
    { id: "2", title: "설정 변경", description: "manager@duksan.com · 보안 설정", time: "12분 전" },
    { id: "3", title: "데이터 내보내기", description: "user@duksan.com · 매출 리포트", time: "1시간 전" },
  ];
}

export async function getAdminUsers() {
  return [
    { name: "최고 관리자", initials: "최관", email: "admin@duksan.com", role: "ADMIN", status: "활성", lastSeen: "방금 전" },
    { name: "운영 매니저", initials: "운매", email: "manager@duksan.com", role: "MANAGER", status: "활성", lastSeen: "2시간 전" },
  ];
}

export async function getAuditEvents() {
  return [
    { id: "1", action: "로그인 성공", actor: "admin@duksan.com", target: "시스템", time: "10월 2일 09:00" },
    { id: "2", action: "비밀번호 변경", actor: "user@duksan.com", target: "계정 보안", time: "10월 2일 08:30" },
  ];
}

export async function getSystemSettings() {
  return {
    siteName: "DuksanBI Admin",
    allowRegistration: "false",
    maintenanceMode: "false",
  };
}

export async function saveSystemSettings(settings: Record<string, string>) {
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
