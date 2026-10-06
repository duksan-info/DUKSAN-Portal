"use client";

import { User as UserIcon, LogOut } from "lucide-react";
import { signOutUser } from "@/app/actions/logout";

interface DashboardHeaderProps {
  userName: string;
}

export default function DashboardHeader({ userName }: DashboardHeaderProps) {
  return (
    <header className="h-16 border-b border-slate-800 bg-slate-900/50 flex justify-between items-center px-8">
      <h1 className="text-xl font-bold text-teal-400">대시보드</h1>
      <div className="flex items-center gap-3">
        <span className="text-sm text-slate-300">{userName}님</span>
        <div className="bg-teal-500/10 p-2 rounded-full">
          <UserIcon className="size-5 text-teal-400" />
        </div>
        <form action={signOutUser}>
          <button 
            type="submit" 
            className="flex items-center gap-2 h-10 rounded-xl border border-slate-700 bg-slate-800/50 px-4 text-sm font-bold text-slate-200 hover:bg-slate-800 hover:text-white transition-colors ml-4"
          >
            <LogOut className="size-4" />
            로그아웃
          </button>
        </form>
      </div>
    </header>
  );
}
