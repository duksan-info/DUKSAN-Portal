"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, FileClock, LayoutDashboard, Settings, Users, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";

const navigation = [
  { href: "/admin", label: "대시보드", icon: BarChart3 },
  { href: "/admin/users", label: "사용자", icon: Users },
  { href: "/admin/permission-groups", label: "권한 그룹 관리", icon: ShieldCheck },
  { href: "/admin/menus", label: "메뉴 관리", icon: LayoutDashboard },
  { href: "/admin/audit", label: "감사 로그", icon: FileClock },
  { href: "/admin/settings/login-policy", label: "로그인 정책", icon: ShieldCheck },
  { href: "/admin/settings/theme", label: "시스템 설정", icon: Settings },
];

export function SidebarNav({ compact = false }: { compact?: boolean }) {
  const pathname = usePathname();

  return (
    <nav className={cn("flex gap-2", compact ? "overflow-x-auto" : "flex-col")}>
      {navigation.map((item) => {
        const isActive = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "inline-flex h-11 items-center gap-3 rounded-lg px-3 text-sm font-bold transition",
              compact && "min-w-max",
              isActive
                ? "bg-[var(--brand)] text-white"
                : "text-[var(--muted)] hover:bg-[var(--surface-soft)] hover:text-[var(--foreground)]",
            )}
          >
            <item.icon className="size-4" aria-hidden />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
