"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Pin, PinOff, Menu, Bell, User as UserIcon, LogOut } from "lucide-react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { signOutUser } from "@/app/actions/logout";

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export default function UserSidebar() {
  const [isPinned, setIsPinned] = useState(true);
  const [isHovered, setIsHovered] = useState(false);
  const pathname = usePathname();

  const isExpanded = isPinned || isHovered;

  const navItems = [
    { name: "공지사항", href: "/user-dashboard", icon: Bell },
    { name: "마이페이지", href: "/user-dashboard/profile", icon: UserIcon },
  ];

  return (
    <aside
      onMouseEnter={() => !isPinned && setIsHovered(true)}
      onMouseLeave={() => !isPinned && setIsHovered(false)}
      className={cn(
        "fixed top-0 left-0 h-full z-40 bg-slate-900 border-r border-slate-800 transition-all duration-300 flex flex-col shadow-2xl",
        isExpanded ? "w-64" : "w-16",
        !isExpanded && "overflow-hidden"
      )}
    >
      <div className="flex items-center justify-between h-16 px-4 border-b border-slate-800 shrink-0">
        <div className="flex items-center gap-3 overflow-hidden whitespace-nowrap">
          <Menu className="size-6 text-teal-400 shrink-0" />
          {isExpanded && <span className="font-bold text-lg text-slate-100">DuksanBI</span>}
        </div>
        {isExpanded && (
          <button 
            onClick={() => setIsPinned(!isPinned)}
            className="text-slate-400 hover:text-white transition-colors"
            title={isPinned ? "고정 해제" : "고정"}
          >
            {isPinned ? <Pin className="size-4" /> : <PinOff className="size-4" />}
          </button>
        )}
      </div>

      <nav className="flex-1 py-4 overflow-y-auto overflow-x-hidden">
        <ul className="space-y-2 px-2">
          {navItems.map((item) => {
            const isActive = pathname === item.href;
            const Icon = item.icon;
            return (
              <li key={item.name}>
                <Link
                  href={item.href}
                  className={cn(
                    "flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors whitespace-nowrap",
                    isActive 
                      ? "bg-teal-500/10 text-teal-400" 
                      : "text-slate-400 hover:bg-slate-800/50 hover:text-slate-200"
                  )}
                >
                  <Icon className="size-5 shrink-0" />
                  {isExpanded && <span>{item.name}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      
      <div className="p-4 border-t border-slate-800 shrink-0">
        <form action={signOutUser}>
          <button 
            type="submit" 
            className="flex items-center gap-3 px-3 py-2.5 w-full rounded-lg text-slate-400 hover:bg-slate-800/50 hover:text-white transition-colors whitespace-nowrap"
          >
            <LogOut className="size-5 shrink-0" />
            {isExpanded && <span>로그아웃</span>}
          </button>
        </form>
      </div>
    </aside>
  );
}
