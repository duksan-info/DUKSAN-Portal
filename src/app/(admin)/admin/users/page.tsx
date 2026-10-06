import { MailPlus, MoreHorizontal, ShieldCheck } from "lucide-react";
import { getAdminUsers } from "@/lib/admin-data";

export default async function AdminUsersPage() {
  const users = await getAdminUsers();

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-[var(--brand)]">Identity</p>
          <h1 className="mt-1 text-3xl font-bold">사용자 관리</h1>
        </div>
        <button className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[var(--brand)] px-4 text-sm font-bold text-white hover:bg-[var(--brand-strong)]">
          <MailPlus className="size-4" aria-hidden />
          초대
        </button>
      </div>

      <section className="rounded-lg border border-[var(--line)] bg-[var(--surface)]">
        <div className="border-b border-[var(--line)] p-5">
          <h2 className="text-lg font-bold">관리자 계정</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left text-sm">
            <thead className="bg-[var(--surface-soft)] text-[var(--muted)]">
              <tr>
                <th className="px-5 py-3 font-semibold">이름</th>
                <th className="px-5 py-3 font-semibold">이메일</th>
                <th className="px-5 py-3 font-semibold">역할</th>
                <th className="px-5 py-3 font-semibold">상태</th>
                <th className="px-5 py-3 font-semibold">마지막 접속</th>
                <th className="px-5 py-3 text-right font-semibold">작업</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.email} className="border-t border-[var(--line)]">
                  <td className="px-5 py-4">
                    <div className="flex items-center gap-3">
                      <div className="grid size-9 place-items-center rounded-lg bg-[var(--surface-soft)] text-sm font-bold text-[var(--brand)]">
                        {user.initials}
                      </div>
                      <span className="font-semibold">{user.name}</span>
                    </div>
                  </td>
                  <td className="px-5 py-4 text-[var(--muted)]">{user.email}</td>
                  <td className="px-5 py-4">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-2.5 py-1 text-xs font-bold text-teal-700">
                      <ShieldCheck className="size-3.5" aria-hidden />
                      {user.role}
                    </span>
                  </td>
                  <td className="px-5 py-4">{user.status}</td>
                  <td className="px-5 py-4 text-[var(--muted)]">{user.lastSeen}</td>
                  <td className="px-5 py-4 text-right">
                    <button className="inline-grid size-9 place-items-center rounded-lg border border-[var(--line)] hover:bg-[var(--surface-soft)]" aria-label={`${user.name} 작업 열기`}>
                      <MoreHorizontal className="size-4" aria-hidden />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
