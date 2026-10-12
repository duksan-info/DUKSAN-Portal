"use client";

import Link from "next/link";
import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { LogOut, Settings, Database } from "lucide-react";
import { motion } from "framer-motion";

type Menu = {
  id: string;
  code: string;
  name: string;
  type: string;
  parentId: string | null;
};

export function UserTopNav({ 
  userName, 
  database,
  databaseName,
  onLogout,
  menus 
}: { 
  userName: string, 
  database?: string,
  databaseName?: string,
  onLogout: () => void,
  menus: Menu[]
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const currentMenu = searchParams.get("menu");
  
  const topMainMenus = menus.filter(m => m.type === "TOP_MAIN");
  
  // Find which Top Main Menu should be active
  // If currentMenu is a sub menu, find its parent. Otherwise, it might be a Top Main itself.
  let activeMainCode = "";
  if (currentMenu) {
    const currentMenuItem = menus.find(m => m.code === currentMenu);
    if (currentMenuItem?.type === "TOP_MAIN") {
      activeMainCode = currentMenuItem.code;
    } else if (currentMenuItem?.parentId) {
      const parent = menus.find(m => m.code === currentMenuItem.parentId);
      if (parent?.type === "TOP_MAIN") activeMainCode = parent.code;
    }
  }

  const [activeMenu, setActiveMenu] = useState(activeMainCode || (topMainMenus.length > 0 ? topMainMenus[0].code : ""));
  
  useEffect(() => {
    if (activeMainCode) setActiveMenu(activeMainCode);
  }, [activeMainCode]);

  const topSubMenus = menus.filter(m => m.type === "TOP_SUB" && m.parentId === activeMenu);

  const handleMainMenuClick = (code: string) => {
    setActiveMenu(code);
    // When clicking a main menu, we should navigate to it directly or its first child
    const firstChild = menus.find(m => m.type === "TOP_SUB" && m.parentId === code);
    if (firstChild) {
      router.push(`/user-dashboard?menu=${firstChild.code}`);
    } else {
      router.push(`/user-dashboard?menu=${code}`);
    }
  };

  const handleSubMenuClick = (code: string) => {
    router.push(`/user-dashboard?menu=${code}`);
  };

  return (
    <div className="relative z-50 w-full flex flex-col">
      {/* Top Main Bar */}
      <div className="h-16 flex items-center justify-between px-6 bg-[var(--surface)]/80 backdrop-blur-xl border-b border-[var(--line)]/50 shadow-lg shadow-black/5">
        <div className="flex items-center gap-12">
          {/* Logo */}
          <Link href="/user-dashboard" className="flex items-center gap-3 group">
            <div className="size-10 rounded-xl bg-gradient-to-br from-[var(--brand-strong)] to-[var(--brand)] flex items-center justify-center text-white font-black text-xl shadow-lg shadow-[var(--brand)]/20 group-hover:shadow-[var(--brand)]/40 transition-all">
              E
            </div>
            <div className="flex flex-col">
              <span className="text-xl font-black tracking-wider text-[var(--foreground)] leading-tight">EIS</span>
              <span className="text-[10px] text-[var(--muted)] tracking-widest uppercase">Executive Info</span>
            </div>
          </Link>

          {/* Main Menu */}
          <nav className="hidden lg:flex items-center gap-1">
            {topMainMenus.map((item) => (
              <button
                key={item.code}
                onClick={() => handleMainMenuClick(item.code)}
                className="relative px-4 py-2 text-sm font-semibold transition-colors duration-300 rounded-lg"
              >
                <span className={`relative z-10 ${activeMenu === item.code ? "text-[var(--brand)]" : "text-[var(--muted)] hover:text-[var(--foreground)]"}`}>
                  {item.name}
                </span>
                {activeMenu === item.code && (
                  <motion.div
                    layoutId="mainMenuIndicator"
                    className="absolute inset-0 bg-[var(--brand)]/10 rounded-lg border border-[var(--brand)]/20"
                    transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
                  />
                )}
              </button>
            ))}
          </nav>
        </div>

        {/* User Actions */}
        <div className="flex items-center gap-4">
          <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)]/60 text-xs font-semibold text-[var(--foreground)]">
            <Database className="size-3 text-[var(--brand)]" />
            <span>{databaseName || (database === "db2" ? "보조 데이터베이스" : "기본 데이터베이스")}</span>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="size-8 rounded-full bg-[var(--surface-soft)] border border-[var(--line)] flex items-center justify-center text-xs font-bold text-[var(--brand)]">
              {userName.substring(0, 2).toUpperCase()}
            </div>
            <span className="text-sm font-medium text-[var(--foreground)]">{userName}</span>
          </div>
          <Link
            href="/user-dashboard/settings"
            className="flex items-center gap-2 text-sm font-medium text-[var(--muted)] hover:text-[var(--foreground)] transition-colors bg-[var(--surface-soft)]/50 hover:bg-[var(--surface-soft)] px-3 py-1.5 rounded-lg border border-[var(--line)]/50 hover:border-[var(--line)]"
          >
            <Settings className="size-4" />
            설정
          </Link>
          <form action={onLogout}>
            <button
              type="submit"
              className="flex items-center gap-2 text-sm font-medium text-[var(--muted)] hover:text-rose-500 transition-colors bg-[var(--surface-soft)]/50 hover:bg-rose-500/10 px-3 py-1.5 rounded-lg border border-[var(--line)]/50 hover:border-rose-500/30"
            >
              <LogOut className="size-4" />
              로그아웃
            </button>
          </form>
        </div>
      </div>

      {/* Secondary Sub Menu */}
      {topSubMenus.length > 0 && (
        <div className="h-12 flex items-center px-6 bg-[var(--background)]/90 backdrop-blur-md border-b border-[var(--line)] shadow-sm">
          <div className="ml-[220px] flex items-center gap-8">
            {topSubMenus.map((item) => (
              <button
                key={item.code}
                onClick={() => handleSubMenuClick(item.code)}
                className={`text-sm font-medium transition-all ${
                  currentMenu === item.code 
                    ? "text-[var(--brand)] border-b-2 border-[var(--brand)] pb-1" 
                    : "text-[var(--muted)] hover:text-[var(--foreground)] pb-1"
                }`}
              >
                {item.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
