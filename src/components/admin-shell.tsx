import { Bell, Search } from "lucide-react";
import { signOut } from "@/app/actions/auth";
import { SidebarNav } from "@/components/sidebar-nav";
import type { AuthUser } from "@/lib/auth";

export function AdminShell({
  children,
  user,
}: {
  children: React.ReactNode;
  user: AuthUser;
}) {
  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--background)' }}>
      <aside className="fixed inset-y-0 left-0 hidden w-72 border-r border-[var(--line)] bg-[var(--surface)] p-5 lg:block">
        <div className="mb-8 flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded-lg bg-[var(--brand)] text-sm font-bold text-white">
            YH
          </div>
          <div>
            <p className="text-sm font-semibold text-[var(--muted)]">DuksanBI</p>
            <p className="font-bold">Admin</p>
          </div>
        </div>
        <SidebarNav />
      </aside>

      <div className="lg:pl-72">
        <header className="sticky top-0 z-20 border-b border-[var(--line)] bg-[rgba(245,247,246,0.9)] px-4 py-3 backdrop-blur md:px-6">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-3 lg:hidden">
              <div className="grid size-9 place-items-center rounded-lg bg-[var(--brand)] text-xs font-bold text-white">
                YH
              </div>
              <p className="font-bold">Admin</p>
            </div>

            <div className="relative ml-auto hidden w-full max-w-md md:block">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--muted)]" aria-hidden />
              <input
                aria-label="관리자 검색"
                placeholder="사용자, 주문, 로그 검색"
                className="h-10 w-full rounded-lg border border-[var(--line)] bg-white pl-9 pr-3 text-sm outline-none focus:border-[var(--brand)] focus:ring-4 focus:ring-[rgba(15,118,110,0.12)]"
              />
            </div>

            <button className="grid size-10 place-items-center rounded-lg border border-[var(--line)] bg-white hover:bg-[var(--surface-soft)]" aria-label="알림">
              <Bell className="size-4" aria-hidden />
            </button>

            <div className="hidden items-center gap-3 rounded-lg border border-[var(--line)] bg-white px-3 py-2 sm:flex">
              <div className="grid size-8 place-items-center rounded-lg bg-[var(--surface-soft)] text-xs font-bold text-[var(--brand)]">
                {user.name.slice(0, 2).toUpperCase()}
              </div>
              <div>
                <p className="text-sm font-bold">{user.name}</p>
                <p className="text-xs text-[var(--muted)]">{user.role}</p>
              </div>
            </div>

            <form action={signOut}>
              <button className="h-10 rounded-lg border border-[var(--line)] bg-white px-3 text-sm font-bold hover:bg-[var(--surface-soft)]">
                로그아웃
              </button>
            </form>
          </div>
        </header>

        <div className="border-b border-[var(--line)] bg-[var(--surface)] p-2 lg:hidden">
          <SidebarNav compact />
        </div>

        <main className="mx-auto w-full max-w-7xl px-4 py-6 md:px-6 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
