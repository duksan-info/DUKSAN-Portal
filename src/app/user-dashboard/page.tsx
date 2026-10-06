import { Bell } from "lucide-react";

export default function UserDashboardPage() {
  // Mock notice data (In a real app, you would fetch this from DB)
  const notices = [
    { id: 1, title: "시스템 정기 점검 안내 (9/15)", date: "2026-09-01", isNew: true },
    { id: 2, title: "새로운 기능 업데이트 안내", date: "2026-08-28", isNew: false },
    { id: 3, title: "개인정보 처리방침 변경 안내", date: "2026-08-15", isNew: false },
  ];

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8">
      <div className="flex items-center gap-3 mb-6">
        <div className="bg-teal-500/10 p-3 rounded-xl">
          <Bell className="size-6 text-teal-400" />
        </div>
        <h2 className="text-2xl font-bold">공지사항</h2>
      </div>
      
      <p className="text-slate-400 mb-6 text-sm">
        DuksanBI의 주요 소식 및 안내 사항을 확인하세요.
      </p>

      <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/50">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-800/50 border-b border-slate-800 text-slate-300">
            <tr>
              <th className="px-6 py-4 font-medium w-16 text-center">번호</th>
              <th className="px-6 py-4 font-medium">제목</th>
              <th className="px-6 py-4 font-medium w-32 text-center">등록일</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800 text-slate-400">
            {notices.map((notice) => (
              <tr key={notice.id} className="hover:bg-slate-800/30 transition-colors cursor-pointer group">
                <td className="px-6 py-4 text-center">{notice.id}</td>
                <td className="px-6 py-4 font-medium text-slate-200 group-hover:text-teal-400 transition-colors">
                  <span className="flex items-center gap-2">
                    {notice.title}
                    {notice.isNew && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-teal-500/20 text-teal-400">
                        NEW
                      </span>
                    )}
                  </span>
                </td>
                <td className="px-6 py-4 text-center">{notice.date}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
