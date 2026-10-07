"use client";

import { useState } from "react";
import { Search, Bell, Paperclip, Eye, Calendar, User, FileText, CheckCircle2 } from "lucide-react";

type Notice = {
  id: number;
  category: string;
  title: string;
  author: string;
  date: string;
  views: number;
  hasAttachment: boolean;
  content: string;
  isImportant?: boolean;
};

const INITIAL_NOTICES: Notice[] = [
  {
    id: 104,
    category: "[시스템]",
    title: "2026년 하반기 차세대 ERP 시스템 개편 및 화면 기능 안내 (공지)",
    author: "시스템운영팀",
    date: "2026-10-05",
    views: 342,
    hasAttachment: true,
    isImportant: true,
    content: "전사 임직원 여러분 안녕하십니까. 차세대 ERP 화면 체계 및 법인별 프로그램명 일원화 작업이 완료되었습니다. 화면 좌측 사이드바와 상단 탭시트를 활용하여 편리하게 다중 업무를 처리하시기 바랍니다."
  },
  {
    id: 103,
    category: "[결산공지]",
    title: "2026년도 3분기 손익계산서 및 재무상태표 마감 일정 안내",
    author: "재무기획팀",
    date: "2026-10-01",
    views: 289,
    hasAttachment: true,
    isImportant: true,
    content: "3분기 결산 마감 일정이 10월 15일까지 진행됩니다. 각 사업부별 전표 입력 및 원가 마감 처리를 완료해 주시기 바랍니다."
  },
  {
    id: 102,
    category: "[보안]",
    title: "정기 데이터베이스 보안 점검 및 백업 완료 안내",
    author: "인프라보안팀",
    date: "2026-09-28",
    views: 198,
    hasAttachment: false,
    content: "주 DB(yhparksoft_admin) 및 보조 DB(yhparksoft_admin_2)의 정기 동기화 및 무결성 점검이 정상 완료되었습니다."
  },
  {
    id: 101,
    category: "[인사]",
    title: "추계 체육대회 및 사내 동호회 지원금 신청 공지",
    author: "인사총무팀",
    date: "2026-09-20",
    views: 450,
    hasAttachment: false,
    content: "2026년 하반기 체육대회 일정과 부서별 참가 신청서 양식을 첨부하오니 기한 내 신청 바랍니다."
  },
  {
    id: 100,
    category: "[일반]",
    title: "사내 카페테리아 및 편의시설 운영시간 변경 안내",
    author: "총무과",
    date: "2026-09-15",
    views: 312,
    hasAttachment: false,
    content: "본관 리모델링 공사로 인해 1층 카페테리아 운영시간이 일부 단축 운영됩니다."
  }
];

export function NoticeScreen() {
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedNotice, setSelectedNotice] = useState<Notice | null>(INITIAL_NOTICES[0]);

  const filteredNotices = INITIAL_NOTICES.filter(n => 
    n.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
    n.author.toLowerCase().includes(searchTerm.toLowerCase()) ||
    n.category.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="flex flex-col h-full bg-[#f9fafb] text-[#1e293b] select-none text-[13px] font-sans">
      {/* Action Toolbar */}
      <div className="flex items-center justify-between px-4 py-2 bg-white border-b border-[#e2e8f0] shadow-sm">
        <div className="flex items-center gap-2">
          <Bell className="size-4 text-[#7c4dff]" />
          <h2 className="text-sm font-bold text-gray-800">공지사항 (Duksan Portal)</h2>
          <span className="text-xs text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full">
            총 {filteredNotices.length}건
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="size-3.5 absolute left-2.5 top-2 text-gray-400" />
            <input
              type="text"
              placeholder="공지 검색..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="h-7 pl-8 pr-3 text-xs bg-gray-50 border border-gray-300 rounded focus:outline-none focus:border-[#7c4dff] w-56"
            />
          </div>
        </div>
      </div>

      {/* Main Content Area: Split View */}
      <div className="flex-1 flex overflow-hidden p-3 gap-3">
        {/* Notice List Table */}
        <div className="flex-1 bg-white border border-[#cbd5e1] rounded shadow-xs overflow-auto flex flex-col">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 bg-[#f1f3f5] text-[#334155] border-b border-[#cbd5e1]">
              <tr className="h-8 divide-x divide-[#cbd5e1]">
                <th className="w-16 px-2 py-1 text-center font-semibold">번호</th>
                <th className="w-24 px-2 py-1 text-center font-semibold">분류</th>
                <th className="px-3 py-1 font-semibold">제목</th>
                <th className="w-28 px-2 py-1 text-center font-semibold">작성자</th>
                <th className="w-24 px-2 py-1 text-center font-semibold">등록일</th>
                <th className="w-16 px-2 py-1 text-center font-semibold">조회</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e2e8f0]">
              {filteredNotices.map((notice) => {
                const isSelected = selectedNotice?.id === notice.id;
                return (
                  <tr
                    key={notice.id}
                    onClick={() => setSelectedNotice(notice)}
                    className={`h-8 divide-x divide-[#cbd5e1] transition-colors cursor-pointer ${
                      isSelected ? "bg-purple-50 font-semibold" : "hover:bg-gray-50"
                    }`}
                  >
                    <td className="px-2 text-center text-gray-500 font-mono text-[11px]">
                      {notice.id}
                    </td>
                    <td className="px-2 text-center">
                      <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                        notice.isImportant ? "bg-rose-100 text-rose-700" : "bg-gray-100 text-gray-600"
                      }`}>
                        {notice.category}
                      </span>
                    </td>
                    <td className="px-3 text-gray-900 flex items-center gap-1.5 h-8">
                      {notice.isImportant && (
                        <span className="size-1.5 rounded-full bg-rose-500" />
                      )}
                      <span className="truncate">{notice.title}</span>
                      {notice.hasAttachment && (
                        <Paperclip className="size-3 text-gray-400 shrink-0" />
                      )}
                    </td>
                    <td className="px-2 text-center text-gray-600">{notice.author}</td>
                    <td className="px-2 text-center text-gray-500 font-mono text-[11px]">{notice.date}</td>
                    <td className="px-2 text-center text-gray-500 font-mono text-[11px]">{notice.views}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Notice Preview Details */}
        {selectedNotice && (
          <div className="w-96 bg-white border border-[#cbd5e1] rounded shadow-xs p-4 flex flex-col justify-between overflow-y-auto">
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <span className={`text-xs font-bold px-2 py-0.5 rounded ${
                  selectedNotice.isImportant ? "bg-rose-100 text-rose-700" : "bg-gray-100 text-gray-600"
                }`}>
                  {selectedNotice.category}
                </span>
                <span className="text-xs text-gray-400 font-mono">No. {selectedNotice.id}</span>
              </div>

              <h3 className="text-sm font-bold text-gray-900 leading-snug">
                {selectedNotice.title}
              </h3>

              <div className="flex items-center justify-between text-[11px] text-gray-500 border-b border-gray-100 pb-2">
                <div className="flex items-center gap-1">
                  <User className="size-3" />
                  <span>{selectedNotice.author}</span>
                </div>
                <div className="flex items-center gap-1">
                  <Calendar className="size-3" />
                  <span>{selectedNotice.date}</span>
                </div>
              </div>

              <div className="py-2 text-xs text-gray-700 leading-relaxed whitespace-pre-line bg-gray-50/60 p-3 rounded border border-gray-100">
                {selectedNotice.content}
              </div>

              {selectedNotice.hasAttachment && (
                <div className="border border-purple-100 bg-purple-50/50 rounded p-2.5 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 text-purple-900">
                    <FileText className="size-4 text-purple-600" />
                    <span className="font-medium">ERP_개편_화면안내_매뉴얼.pdf</span>
                  </div>
                  <span className="text-[11px] text-purple-600 font-mono">1.8 MB</span>
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-gray-100 flex items-center justify-between text-xs text-gray-400">
              <div className="flex items-center gap-1">
                <Eye className="size-3" />
                <span>조회수 {selectedNotice.views}회</span>
              </div>
              <span className="text-emerald-600 font-medium flex items-center gap-1">
                <CheckCircle2 className="size-3" /> 확인완료
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
