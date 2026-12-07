"use client";

import { useState, useEffect } from "react";
import { 
  TrendingUp, 
  DollarSign, 
  Layers, 
  ArrowUpRight, 
  FileSpreadsheet,
  Bell,
  CheckSquare,
  Square,
  Plus,
  Trash2,
  Calendar,
  ChevronRight,
  Paperclip,
  Eye,
  CheckCircle2,
  Sparkles,
  X,
  ExternalLink,
  Clock,
  History,
  RotateCcw,
  FileEdit,
  BarChart3,
  LineChart,
  Calculator,
  LayoutDashboard,
  CreditCard,
  Building2
} from "lucide-react";
import { showConfirm } from "@/components/ui/confirm-modal";
import { useAdaptiveViewport } from "@/components/erp/adaptive";
import type { TreeNode } from "@/components/erp/types";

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

const HOME_NOTICES: Notice[] = [
  {
    id: 104,
    category: "[시스템]",
    title: "2026년 하반기 차세대 ERP 시스템 개편 및 화면 기능 안내 (공지)",
    author: "시스템운영팀",
    date: "2026-10-05",
    views: 342,
    hasAttachment: true,
    isImportant: true,
    content: "전사 임직원 여러분 안녕하십니까. 차세대 ERP 화면 체계 및 법인별 프로그램명 일원화 작업이 완료되었습니다. 화면 좌측 사이드바와 상단 탭시트, 즐겨찾기 폴더를 활용하여 편리하게 다중 업무를 처리하시기 바랍니다."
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
    title: "정기 데이터베이스 보안 점검 및 계정 권한 확인 공지",
    author: "인프라보안팀",
    date: "2026-09-28",
    views: 198,
    hasAttachment: false,
    content: "시스템 보안 정책에 따라 분기별 비밀번호 갱신 및 부여된 메뉴 접근 권한 확인을 권장드립니다."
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

type TodoItem = {
  id: string;
  text: string;
  completed: boolean;
  dueDate?: string;
  priority?: "HIGH" | "MEDIUM" | "LOW";
  relatedScreenCode?: string;
  relatedScreenTitle?: string;
};

const DEFAULT_TODOS: TodoItem[] = [
  {
    id: "todo-1",
    text: "3분기 손익계산서 월별 실적 데이터 대사 및 검증",
    completed: false,
    dueDate: "오늘 마감",
    priority: "HIGH",
    relatedScreenCode: "SIDE_SUB_INCOME_STATEMENT",
    relatedScreenTitle: "손익계산서 조회"
  },
  {
    id: "todo-2",
    text: "월별 재무상태표 대차 잔액 일치 여부 확인 및 조정",
    completed: false,
    dueDate: "D-2",
    priority: "HIGH",
    relatedScreenCode: "SIDE_SUB_BALANCE_SHEET",
    relatedScreenTitle: "재무상태표 조회"
  },
  {
    id: "todo-3",
    text: "손익계산서 10월 예상 실적 데이터 입력 및 저장",
    completed: false,
    dueDate: "D-4",
    priority: "MEDIUM",
    relatedScreenCode: "SIDE_SUB_INCOME_STATEMENT_INPUT",
    relatedScreenTitle: "손익계산서 입력"
  },
  {
    id: "todo-4",
    text: "자주 사용하는 결산 메뉴 즐겨찾기 폴더에 등록하기",
    completed: true,
    dueDate: "완료",
    priority: "LOW"
  },
  {
    id: "todo-5",
    text: "2026년 하반기 차세대 ERP 공지사항 확인",
    completed: true,
    dueDate: "완료",
    priority: "LOW",
    relatedScreenCode: "P_NOTICE_01",
    relatedScreenTitle: "공지사항_duksan"
  }
];

export type ProgramCardInfo = {
  code: string;
  title: string;
  category: string;
  icon: any;
  color: string;
  bg: string;
  border: string;
  desc: string;
  isRecent?: boolean;
  visitedAt?: string;
};

export const MASTER_PROGRAM_CATALOG: Record<string, Omit<ProgramCardInfo, "code">> = {
  PRG_SYS_001: {
    title: "프로그램명 수정(사이트)-법인별",
    category: "시스템 관리",
    icon: Layers,
    color: "text-[#7c4dff]",
    bg: "bg-purple-50",
    border: "border-purple-200",
    desc: "법인 및 사이트별 화면 명칭 매핑 및 시스템 관리"
  },
  SIDE_SUB_INCOME_STATEMENT: {
    title: "월별 손익계산서 조회",
    category: "재무 결산",
    icon: TrendingUp,
    color: "text-blue-600",
    bg: "bg-blue-50",
    border: "border-blue-200",
    desc: "연도별/월별 매출 및 영업이익 YoY 비교 분석"
  },
  P_FIN_INC_01: {
    title: "월별 손익계산서 조회",
    category: "재무 결산",
    icon: TrendingUp,
    color: "text-blue-600",
    bg: "bg-blue-50",
    border: "border-blue-200",
    desc: "연도별/월별 매출 및 영업이익 YoY 비교 분석"
  },
  SIDE_SUB_BALANCE_SHEET: {
    title: "월별 재무상태표 조회",
    category: "재무 결산",
    icon: DollarSign,
    color: "text-emerald-600",
    bg: "bg-emerald-50",
    border: "border-emerald-200",
    desc: "수평식 대차대조표 및 자산/부채/자본 대사"
  },
  P_FIN_POS_01: {
    title: "월별 재무상태표 조회",
    category: "재무 결산",
    icon: DollarSign,
    color: "text-emerald-600",
    bg: "bg-emerald-50",
    border: "border-emerald-200",
    desc: "수평식 대차대조표 및 자산/부채/자본 대사"
  },
  P_NOTICE_01: {
    title: "공지사항_duksan",
    category: "사내 공통",
    icon: FileSpreadsheet,
    color: "text-amber-600",
    bg: "bg-amber-50",
    border: "border-amber-200",
    desc: "사내 중요 공지 및 결산 마감 일정 안내"
  },
  SIDE_SUB_INCOME_STATEMENT_INPUT: {
    title: "손익계산서 입력",
    category: "전표 및 결산",
    icon: FileEdit,
    color: "text-indigo-600",
    bg: "bg-indigo-50",
    border: "border-indigo-200",
    desc: "월별 손익 실적 전표 데이터 등록 및 수정"
  },
  P_FIN_INC_02: {
    title: "손익계산서 입력",
    category: "전표 및 결산",
    icon: FileEdit,
    color: "text-indigo-600",
    bg: "bg-indigo-50",
    border: "border-indigo-200",
    desc: "월별 손익 실적 전표 데이터 등록 및 수정"
  },
  SIDE_SUB_FINANCIAL_POSITION_INPUT: {
    title: "재무상태표 입력",
    category: "전표 및 결산",
    icon: BarChart3,
    color: "text-teal-600",
    bg: "bg-teal-50",
    border: "border-teal-200",
    desc: "유동/비유동 자산 및 부채 마감 데이터 입력"
  },
  P_FIN_POS_02: {
    title: "재무상태표 입력",
    category: "전표 및 결산",
    icon: BarChart3,
    color: "text-teal-600",
    bg: "bg-teal-50",
    border: "border-teal-200",
    desc: "유동/비유동 자산 및 부채 마감 데이터 입력"
  },
  SIDE_SUB_CASH_FLOW: {
    title: "현금흐름표 조회",
    category: "재무 분석",
    icon: LineChart,
    color: "text-rose-600",
    bg: "bg-rose-50",
    border: "border-rose-200",
    desc: "영업/투자/재무활동 현금흐름 및 자금 변동 분석"
  },
  P_FIN_CF_01: {
    title: "현금흐름표 조회",
    category: "재무 분석",
    icon: LineChart,
    color: "text-rose-600",
    bg: "bg-rose-50",
    border: "border-rose-200",
    desc: "영업/투자/재무활동 현금흐름 및 자금 변동 분석"
  },
  SIDE_SUB_MANUFACTURING_COST: {
    title: "제조원가명세서 조회",
    category: "원가 결산",
    icon: Calculator,
    color: "text-orange-600",
    bg: "bg-orange-50",
    border: "border-orange-200",
    desc: "재료비/노무비/경비 원가 요소별 집계 및 배부 현황"
  },
  P_FIN_COST_01: {
    title: "제조원가명세서 조회",
    category: "원가 결산",
    icon: Calculator,
    color: "text-orange-600",
    bg: "bg-orange-50",
    border: "border-orange-200",
    desc: "재료비/노무비/경비 원가 요소별 집계 및 배부 현황"
  },
  P_SETTLE_CLOSE: {
    title: "월차 결산 마감 관리",
    category: "결산 통제",
    icon: CheckCircle2,
    color: "text-violet-600",
    bg: "bg-violet-50",
    border: "border-violet-200",
    desc: "월별 전표 마감 잠금 및 결산 확정 상태 통제"
  },
  P_TAX_INV_01: {
    title: "전자세금계산서 발행 및 대사",
    category: "세무 관리",
    icon: FileSpreadsheet,
    color: "text-sky-600",
    bg: "bg-sky-50",
    border: "border-sky-200",
    desc: "국세청 홈택스 연동 및 매입/매출 세금계산서 대사"
  },
  P_CORP_CARD_01: {
    title: "법인카드 전표 정산 및 승인",
    category: "경비 정산",
    icon: CreditCard,
    color: "text-cyan-600",
    bg: "bg-cyan-50",
    border: "border-cyan-200",
    desc: "임직원 법인카드 실시간 승인 내역 및 비용 계정 귀속"
  },
  P_FIXED_ASSET_01: {
    title: "고정자산 감가상각 명세",
    category: "자산 관리",
    icon: Building2,
    color: "text-emerald-700",
    bg: "bg-emerald-50",
    border: "border-emerald-200",
    desc: "유형/무형 고정자산 취득, 상각 및 잔존가액 관리"
  }
};

export function HomeScreen({ 
  onOpenTab,
  userName = "사용자",
  recentScreens,
  onClearRecentScreens,
  menus = [],
  mobileMenuTree = [],
}: { 
  onOpenTab: (code: string, title: string, path?: string | null) => void;
  userName?: string;
  recentScreens?: Array<{ code: string; title: string; visitedAt?: string; path?: string | null }>;
  onClearRecentScreens?: () => void;
  menus?: Array<{ code: string; name: string; [key: string]: any }>;
  mobileMenuTree?: TreeNode[];
}) {
  const { isMobile } = useAdaptiveViewport();
  // 최근 사용한 프로그램 상태 연동 및 로컬 스토리지 동기화
  const [localRecent, setLocalRecent] = useState<Array<{ code: string; title: string; visitedAt?: string; path?: string | null }>>([]);

  useEffect(() => {
    if (recentScreens && recentScreens.length > 0) {
      setLocalRecent(recentScreens);
      return;
    }
    try {
      const saved = localStorage.getItem("erp_recent_screens");
      if (saved) {
        setLocalRecent(JSON.parse(saved));
      }
    } catch {}
  }, [recentScreens]);

  // 실시간 최근 화면 변경 이벤트 감지
  useEffect(() => {
    const handleRecentChange = (e: any) => {
      const detail = e?.detail;
      setTimeout(() => {
        if (detail) {
          setLocalRecent(detail);
        } else {
          try {
            const saved = localStorage.getItem("erp_recent_screens");
            if (saved) setLocalRecent(JSON.parse(saved));
          } catch {}
        }
      }, 0);
    };
    window.addEventListener("erp_recent_screens_changed", handleRecentChange);
    window.addEventListener("storage", handleRecentChange);
    return () => {
      window.removeEventListener("erp_recent_screens_changed", handleRecentChange);
      window.removeEventListener("storage", handleRecentChange);
    };
  }, []);

  const handleClearRecent = async () => {
    const ok = await showConfirm({
      title: "최근 사용 기록 초기화",
      message: "최근 사용한 프로그램 기록을 모두 지우시겠습니까?",
      confirmText: "초기화",
      variant: "danger",
    });
    if (ok) {
      if (onClearRecentScreens) {
        onClearRecentScreens();
      } else {
        try {
          localStorage.removeItem("erp_recent_screens");
          setLocalRecent([]);
          setTimeout(() => {
            window.dispatchEvent(new CustomEvent("erp_recent_screens_changed", { detail: [] }));
          }, 0);
        } catch {}
      }
    }
  };
  // To-Do 상태 및 로컬 스토리지 연동
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [newTodoText, setNewTodoText] = useState("");
  const [todoFilter, setTodoFilter] = useState<"ALL" | "ACTIVE" | "COMPLETED">("ALL");

  // 공지사항 모달 미리보기 상태
  const [previewNotice, setPreviewNotice] = useState<Notice | null>(null);

  // 로컬 스토리지에서 To-Do 목록 불러오기
  useEffect(() => {
    try {
      const saved = localStorage.getItem("erp_user_todos");
      if (saved) {
        setTodos(JSON.parse(saved));
      } else {
        setTodos(DEFAULT_TODOS);
        localStorage.setItem("erp_user_todos", JSON.stringify(DEFAULT_TODOS));
      }
    } catch {
      setTodos(DEFAULT_TODOS);
    }
  }, []);

  const saveTodos = (next: TodoItem[]) => {
    setTodos(next);
    try {
      localStorage.setItem("erp_user_todos", JSON.stringify(next));
    } catch {}
  };

  const handleToggleTodo = (id: string) => {
    const next = todos.map(t => t.id === id ? { ...t, completed: !t.completed } : t);
    saveTodos(next);
  };

  const handleAddTodo = () => {
    const trimmed = newTodoText.trim();
    if (!trimmed) return;
    const newTodo: TodoItem = {
      id: `todo_${Date.now()}`,
      text: trimmed,
      completed: false,
      dueDate: "진행중",
      priority: "MEDIUM"
    };
    saveTodos([newTodo, ...todos]);
    setNewTodoText("");
  };

  const handleDeleteTodo = (id: string) => {
    const next = todos.filter(t => t.id !== id);
    saveTodos(next);
  };

  const completedCount = todos.filter(t => t.completed).length;
  const pendingCount = todos.length - completedCount;
  const progressPercent = todos.length > 0 ? Math.round((completedCount / todos.length) * 100) : 0;

  const filteredTodos = todos.filter(t => {
    if (todoFilter === "ACTIVE") return !t.completed;
    if (todoFilter === "COMPLETED") return t.completed;
    return true;
  });

  // 활성 최근 화면 목록 (HOME 화면 자체는 제외)
  const activeRecentList = (recentScreens && recentScreens.length > 0 ? recentScreens : localRecent).filter(r => r.code !== "HOME");

  // 1. 사용자가 최근에 방문한 화면들을 먼저 카드 목록으로 생성 (최대 12개)
  const recentCards: ProgramCardInfo[] = activeRecentList.slice(0, 12).map(rec => {
    const meta = MASTER_PROGRAM_CATALOG[rec.code];
    return {
      code: rec.code,
      title: rec.title || meta?.title || rec.code,
      category: meta?.category || "최근 실행 업무",
      icon: meta?.icon || LayoutDashboard,
      color: meta?.color || "text-[#7c4dff]",
      bg: meta?.bg || "bg-purple-50",
      border: meta?.border || "border-purple-200",
      desc: meta?.desc || "최근에 열어서 작업했던 업무 화면입니다.",
      isRecent: true,
      visitedAt: rec.visitedAt,
    };
  });

  // 2. 추천 12대 마스터 프로그램 목록 (최근 항목이 부족할 때 최대 12개까지 채워줌)
  const defaultRecommendedCodes = [
    "PRG_SYS_001",
    "SIDE_SUB_INCOME_STATEMENT",
    "SIDE_SUB_BALANCE_SHEET",
    "P_NOTICE_01",
    "SIDE_SUB_INCOME_STATEMENT_INPUT",
    "SIDE_SUB_FINANCIAL_POSITION_INPUT",
    "SIDE_SUB_CASH_FLOW",
    "SIDE_SUB_MANUFACTURING_COST",
    "P_SETTLE_CLOSE",
    "P_TAX_INV_01",
    "P_CORP_CARD_01",
    "P_FIXED_ASSET_01"
  ];

  const recentCodeSet = new Set(recentCards.map(c => c.code));
  if (recentCodeSet.has("P_FIN_INC_01")) recentCodeSet.add("SIDE_SUB_INCOME_STATEMENT");
  if (recentCodeSet.has("SIDE_SUB_INCOME_STATEMENT")) recentCodeSet.add("P_FIN_INC_01");
  if (recentCodeSet.has("P_FIN_POS_01")) recentCodeSet.add("SIDE_SUB_BALANCE_SHEET");
  if (recentCodeSet.has("SIDE_SUB_BALANCE_SHEET")) recentCodeSet.add("P_FIN_POS_01");
  if (recentCodeSet.has("P_FIN_INC_02")) recentCodeSet.add("SIDE_SUB_INCOME_STATEMENT_INPUT");
  if (recentCodeSet.has("SIDE_SUB_INCOME_STATEMENT_INPUT")) recentCodeSet.add("P_FIN_INC_02");
  if (recentCodeSet.has("P_FIN_POS_02")) recentCodeSet.add("SIDE_SUB_FINANCIAL_POSITION_INPUT");
  if (recentCodeSet.has("SIDE_SUB_FINANCIAL_POSITION_INPUT")) recentCodeSet.add("P_FIN_POS_02");

  // 최소 8개, 최근 방문이 많으면 최대 12개까지 풍성하게 표시
  const targetSlots = Math.max(8, Math.min(12, recentCards.length < 8 ? 8 : 12));
  const additionalCards: ProgramCardInfo[] = [];

  for (const code of defaultRecommendedCodes) {
    if (recentCards.length + additionalCards.length >= targetSlots) break;
    if (recentCodeSet.has(code)) continue;

    const meta = MASTER_PROGRAM_CATALOG[code];
    if (meta) {
      additionalCards.push({
        code,
        title: meta.title,
        category: meta.category,
        icon: meta.icon,
        color: meta.color,
        bg: meta.bg,
        border: meta.border,
        desc: meta.desc,
        isRecent: false,
      });
    }
  }

  const displayCards = [...recentCards, ...additionalCards];

  // 모바일 전용 메뉴 리프 프로그램 추출 (AppType = Mobile / Common)
  const flattenedMobilePrograms = (() => {
    const items: Array<{ code: string; name: string; path?: string | null; groupLabel: string; appType?: string }> = [];
    const walk = (nodes: TreeNode[], trail: string[], rootAppType?: string) => {
      for (const n of nodes) {
        const effAppType = rootAppType || n.appType;
        if (n.children && n.children.length > 0) {
          walk(n.children, [...trail, n.name], effAppType);
        } else if (n.type === "PROGRAM" || !n.children || n.children.length === 0) {
          items.push({
            code: n.code,
            name: n.name,
            path: n.path,
            groupLabel: trail.join(" > ") || "모바일 메뉴",
            appType: effAppType,
          });
        }
      }
    };
    walk(mobileMenuTree, []);
    return items;
  })();

  return (
    <div className="flex flex-col h-full bg-[#f8fafc] text-[#1e293b] select-none text-[13px] font-sans overflow-y-auto p-3.5 md:p-6 space-y-4 md:space-y-6">
      {/* [스마트폰 전용] 모바일 시스템 메뉴 빠른 실행 카드 (AppType: Mobile / Common) */}
      {isMobile && (
        <div className="space-y-3">
          <div className="rounded-2xl bg-gradient-to-r from-[#242f3e] to-[#3b2d6b] p-4 text-white shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] text-purple-200 font-semibold">DUKSAN Portal Mobile Workspace</p>
                <h2 className="text-base font-extrabold mt-0.5">{userName}님, 환영합니다</h2>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-white/15 text-[11px] font-bold">
                모바일 메뉴 {flattenedMobilePrograms.length}개
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between px-0.5">
              <h3 className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                <Sparkles className="size-3.5 text-purple-600" />
                모바일 전용 실행 메뉴
              </h3>
              <span className="text-[10px] text-slate-400">AppType: Mobile / Common</span>
            </div>

            {flattenedMobilePrograms.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-4 text-center text-xs text-slate-500">
                등록된 모바일 메뉴가 없습니다. 하단 <strong>[모바일메뉴]</strong> 탭에서 전체 메뉴를 확인하거나 관리자 콘솔에서 AppType을 Mobile로 지정해 주세요.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2">
                {flattenedMobilePrograms.map((pgm) => (
                  <button
                    key={pgm.code}
                    type="button"
                    onClick={() => onOpenTab(pgm.code, pgm.name, pgm.path)}
                    className="w-full rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs active:scale-[0.99] transition flex items-center justify-between gap-3 text-left cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 mb-0.5">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                            pgm.appType === "Mobile"
                              ? "bg-rose-50 text-rose-700 border border-rose-200"
                              : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          }`}
                        >
                          {pgm.appType === "Mobile" ? "모바일" : "공통"}
                        </span>
                        <span className="text-[10px] text-slate-500 truncate">{pgm.groupLabel}</span>
                      </div>
                      <div className="text-xs font-bold text-slate-900 truncate">{pgm.name}</div>
                    </div>
                    <ChevronRight className="size-4 text-slate-400 shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. 최근 사용한 프로그램 (Recent Programs) - 2번 기준 적용 및 대폭 확장(8~12개) */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 bg-blue-50 text-blue-600 rounded-lg">
              <History className="size-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                <span>최근 사용한 프로그램</span>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">
                  {displayCards.length}개 표시
                </span>
              </h2>
              <p className="text-[11px] text-gray-500">
                사용자가 최근에 실행하고 작업했던 화면이 최근 방문 시간순으로 자동 배치됩니다.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {recentCards.length > 0 && (
              <button
                onClick={handleClearRecent}
                className="text-[11px] text-gray-400 hover:text-rose-600 flex items-center gap-1 px-2 py-1 rounded hover:bg-gray-100 transition-colors cursor-pointer"
                title="최근 사용 기록 비우기"
              >
                <Trash2 className="size-3" />
                <span>기록 지우기</span>
              </button>
            )}
            <div className="text-[11px] text-gray-400 hidden md:flex items-center gap-1 bg-gray-100/80 px-2 py-0.5 rounded-md">
              <span className="size-1.5 rounded-full bg-blue-500 animate-pulse" />
              <span>실시간 최근 사용 순 자동 동기화</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
          {displayCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.code}
                onClick={() => onOpenTab(card.code, card.title)}
                className={`bg-white border ${
                  card.isRecent 
                    ? "border-blue-200/90 ring-1 ring-blue-100 hover:border-blue-400" 
                    : card.border + " hover:border-gray-400"
                } p-4 rounded-xl shadow-xs hover:shadow-md transition-all cursor-pointer group flex flex-col justify-between`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">
                      {card.category}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {card.isRecent ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-700 bg-blue-50 border border-blue-200/80 px-1.5 py-0.5 rounded">
                          <Clock className="size-2.5" />
                          <span>{card.visitedAt || "방금"}</span>
                        </span>
                      ) : (
                        <span className="text-[10px] font-semibold text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded">
                          추천
                        </span>
                      )}
                      <div className={`p-2 rounded-lg ${card.bg}`}>
                        <Icon className={`size-4 ${card.color}`} />
                      </div>
                    </div>
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-gray-900 group-hover:text-[#7c4dff] transition-colors truncate">
                      {card.title}
                    </h3>
                    <p className="text-xs text-gray-500 mt-1 line-clamp-2">
                      {card.desc}
                    </p>
                  </div>
                </div>

                <div className="pt-3 mt-3 border-t border-gray-100 flex items-center justify-between text-xs font-semibold text-gray-500 group-hover:text-[#7c4dff]">
                  <span className="font-mono text-[10px] text-gray-400">{card.code}</span>
                  <div className="flex items-center gap-1">
                    <span>화면 열기</span>
                    <ArrowUpRight className="size-3.5 transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. 공지사항 & 해야 할 일 목록 (사용자 포털 중심 위젯) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 공지사항 (Notice) 위젯 */}
        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-amber-50 text-amber-600 rounded-lg">
                  <Bell className="size-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900">사내 공지사항</h3>
                  <p className="text-[11px] text-gray-400">최신 사내 공지 및 시스템 안내 사항</p>
                </div>
              </div>
              <button
                onClick={() => onOpenTab("P_NOTICE_01", "공지사항_duksan")}
                className="text-xs font-semibold text-[#7c4dff] hover:text-[#6a3bf0] flex items-center gap-0.5 hover:underline cursor-pointer"
              >
                <span>전체보기</span>
                <ChevronRight className="size-3.5" />
              </button>
            </div>

            {/* 공지사항 목록 */}
            <div className="divide-y divide-gray-100 mt-2">
              {HOME_NOTICES.map((notice) => (
                <div
                  key={notice.id}
                  onClick={() => setPreviewNotice(notice)}
                  className="py-2.5 px-1.5 flex items-center justify-between hover:bg-purple-50/50 rounded-lg transition-colors cursor-pointer group"
                >
                  <div className="flex items-center gap-2 truncate min-w-0 mr-3">
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                      notice.isImportant 
                        ? "bg-rose-100 text-rose-700" 
                        : notice.category.includes("결산")
                        ? "bg-blue-100 text-blue-700"
                        : "bg-gray-100 text-gray-600"
                    }`}>
                      {notice.category}
                    </span>
                    <span className="text-xs text-gray-800 font-medium truncate group-hover:text-[#7c4dff] transition-colors">
                      {notice.title}
                    </span>
                    {notice.hasAttachment && (
                      <Paperclip className="size-3 text-gray-400 shrink-0" />
                    )}
                  </div>

                  <div className="flex items-center gap-2 text-[11px] text-gray-400 shrink-0">
                    <span className="hidden sm:inline">{notice.author}</span>
                    <span className="font-mono text-[10px]">{notice.date}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-2 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
            <span className="text-[11px]">총 {HOME_NOTICES.length}건의 공지사항 등록됨</span>
            <button
              onClick={() => onOpenTab("P_NOTICE_01", "공지사항_duksan")}
              className="text-[11px] text-[#7c4dff] font-semibold hover:underline cursor-pointer flex items-center gap-1"
            >
              <ExternalLink className="size-3" /> 공지사항 화면 바로가기
            </button>
          </div>
        </div>

        {/* 해야 할 일 목록 (To-Do List) 위젯 */}
        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-purple-50 text-[#7c4dff] rounded-lg">
                  <CheckSquare className="size-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900">오늘의 해야 할 일 (To-Do)</h3>
                  <p className="text-[11px] text-gray-400">
                    미완료 <span className="text-rose-600 font-bold">{pendingCount}건</span> / 완료 {completedCount}건
                  </p>
                </div>
              </div>

              {/* 필터 탭 */}
              <div className="flex items-center gap-1 bg-gray-100 p-0.5 rounded-lg text-[11px]">
                <button
                  onClick={() => setTodoFilter("ALL")}
                  className={`px-2 py-0.5 rounded font-medium transition-colors cursor-pointer ${
                    todoFilter === "ALL" ? "bg-white text-gray-900 shadow-2xs font-bold" : "text-gray-500 hover:text-gray-900"
                  }`}
                >
                  전체
                </button>
                <button
                  onClick={() => setTodoFilter("ACTIVE")}
                  className={`px-2 py-0.5 rounded font-medium transition-colors cursor-pointer ${
                    todoFilter === "ACTIVE" ? "bg-white text-gray-900 shadow-2xs font-bold" : "text-gray-500 hover:text-gray-900"
                  }`}
                >
                  진행중
                </button>
                <button
                  onClick={() => setTodoFilter("COMPLETED")}
                  className={`px-2 py-0.5 rounded font-medium transition-colors cursor-pointer ${
                    todoFilter === "COMPLETED" ? "bg-white text-gray-900 shadow-2xs font-bold" : "text-gray-500 hover:text-gray-900"
                  }`}
                >
                  완료
                </button>
              </div>
            </div>

            {/* 진행률 바 */}
            <div className="mt-3 space-y-1">
              <div className="flex justify-between text-[11px] text-gray-500 font-medium">
                <span>업무 달성률</span>
                <span className="font-bold text-[#7c4dff]">{progressPercent}%</span>
              </div>
              <div className="h-1.5 w-full bg-gray-100 rounded-full overflow-hidden">
                <div 
                  className="h-full bg-gradient-to-r from-[#7c4dff] to-[#a855f7] rounded-full transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>

            {/* 신규 할 일 추가 인라인 폼 */}
            <div className="flex items-center gap-1.5 mt-3 pt-2 border-t border-gray-100">
              <input
                type="text"
                placeholder="새로운 할 일 또는 업무 메모 입력..."
                value={newTodoText}
                onChange={e => setNewTodoText(e.target.value)}
                onKeyDown={e => {
                  if (e.key === "Enter") handleAddTodo();
                }}
                className="flex-1 h-7 px-2.5 text-xs bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:border-[#7c4dff] focus:bg-white transition-colors"
              />
              <button
                onClick={handleAddTodo}
                disabled={!newTodoText.trim()}
                className="h-7 px-2.5 bg-[var(--erp-accent,#7c4dff)] hover:opacity-90 disabled:opacity-40 text-white text-xs font-bold rounded-lg flex items-center gap-1 cursor-pointer transition-opacity shrink-0"
              >
                <Plus className="size-3" />
                <span>추가</span>
              </button>
            </div>

            {/* 할 일 목록 */}
            <div className="mt-2.5 space-y-1.5 max-h-[220px] overflow-y-auto pr-1">
              {filteredTodos.length === 0 ? (
                <div className="py-6 text-center text-xs text-gray-400">
                  {todoFilter === "ACTIVE" 
                    ? "🎉 진행 중인 업무가 모두 완료되었습니다!" 
                    : todoFilter === "COMPLETED" 
                    ? "아직 완료된 업무가 없습니다." 
                    : "등록된 할 일이 없습니다. 새로운 할 일을 추가해보세요."}
                </div>
              ) : (
                filteredTodos.map((todo) => (
                  <div
                    key={todo.id}
                    className={`group/todo flex items-center justify-between p-2 rounded-lg border transition-all ${
                      todo.completed 
                        ? "bg-gray-50/70 border-gray-200/60 text-gray-400" 
                        : "bg-white border-gray-200 hover:border-purple-200 hover:bg-purple-50/30 text-gray-800"
                    }`}
                  >
                    <div className="flex items-center gap-2 flex-1 min-w-0 mr-2">
                      <button
                        onClick={() => handleToggleTodo(todo.id)}
                        className="text-gray-400 hover:text-[#7c4dff] transition-colors shrink-0 cursor-pointer"
                      >
                        {todo.completed ? (
                          <CheckCircle2 className="size-4 text-emerald-500 fill-emerald-100" />
                        ) : (
                          <Square className="size-4 text-gray-400" />
                        )}
                      </button>

                      <span 
                        onClick={() => handleToggleTodo(todo.id)}
                        className={`text-xs truncate cursor-pointer select-none ${
                          todo.completed ? "line-through text-gray-400" : "font-medium"
                        }`}
                      >
                        {todo.text}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {/* 연관된 ERP 화면 바로가기 링크 버튼 */}
                      {todo.relatedScreenCode && todo.relatedScreenTitle && (
                        <button
                          onClick={() => onOpenTab(todo.relatedScreenCode!, todo.relatedScreenTitle!)}
                          className="px-1.5 py-0.5 text-[10px] font-semibold text-[#7c4dff] bg-purple-50 hover:bg-purple-100 border border-purple-200 rounded flex items-center gap-0.5 cursor-pointer transition-colors"
                          title={`${todo.relatedScreenTitle} 화면 바로 열기`}
                        >
                          <span>{todo.relatedScreenTitle}</span>
                          <ArrowUpRight className="size-2.5" />
                        </button>
                      )}

                      {/* 마감 일정 배지 */}
                      {todo.dueDate && (
                        <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                          todo.completed 
                            ? "bg-gray-100 text-gray-400" 
                            : todo.dueDate.includes("오늘") 
                            ? "bg-rose-100 text-rose-700 font-bold" 
                            : "bg-amber-100 text-amber-700"
                        }`}>
                          {todo.dueDate}
                        </span>
                      )}

                      {/* 삭제 버튼 */}
                      <button
                        onClick={() => handleDeleteTodo(todo.id)}
                        className="opacity-0 group-hover/todo:opacity-100 p-1 text-gray-400 hover:text-rose-600 rounded transition-opacity cursor-pointer"
                        title="할 일 삭제"
                      >
                        <Trash2 className="size-3" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="pt-2 border-t border-gray-100 text-[11px] text-gray-400 flex items-center justify-between">
            <span>💡 체크박스를 클릭해 완료하거나 연관 화면을 바로 열 수 있습니다.</span>
            {completedCount > 0 && (
              <button
                onClick={async () => {
                  const ok = await showConfirm({
                    title: "완료된 할 일 정리",
                    message: "완료된 할 일을 모두 삭제하시겠습니까?",
                    confirmText: "정리",
                    variant: "warning",
                  });
                  if (ok) {
                    saveTodos(todos.filter(t => !t.completed));
                  }
                }}
                className="text-[10px] text-gray-500 hover:text-rose-600 underline cursor-pointer"
              >
                완료 항목 정리
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 공지사항 상세 미리보기 팝업 모달 */}
      {previewNotice && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-2xs flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-lg overflow-hidden flex flex-col max-h-[85vh] animate-in zoom-in-95 duration-150">
            {/* Header */}
            <div 
              className="px-4 py-3 text-white flex items-center justify-between shrink-0"
              style={{ backgroundColor: "var(--erp-accent, #7c4dff)" }}
            >
              <div className="flex items-center gap-2 text-xs font-bold">
                <Bell className="size-4" />
                <span>공지사항 상세 정보</span>
                <span className="text-[10px] bg-white/20 px-1.5 py-0.5 rounded font-mono">No. {previewNotice.id}</span>
              </div>
              <button
                onClick={() => setPreviewNotice(null)}
                className="p-1 rounded text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            {/* Content */}
            <div className="p-5 space-y-4 overflow-y-auto">
              <div>
                <span className={`text-[11px] font-bold px-2 py-0.5 rounded ${
                  previewNotice.isImportant ? "bg-rose-100 text-rose-700" : "bg-gray-100 text-gray-600"
                }`}>
                  {previewNotice.category}
                </span>
                <h2 className="text-base font-bold text-gray-900 mt-2">
                  {previewNotice.title}
                </h2>
                <div className="flex items-center gap-3 text-xs text-gray-500 mt-2 pt-2 border-t border-gray-100">
                  <span>작성자: <strong>{previewNotice.author}</strong></span>
                  <span>등록일: <span className="font-mono">{previewNotice.date}</span></span>
                  <span>조회: <span className="font-mono">{previewNotice.views}회</span></span>
                </div>
              </div>

              <div className="bg-gray-50 p-4 rounded-xl border border-gray-100 text-xs text-gray-700 leading-relaxed min-h-[100px] whitespace-pre-line">
                {previewNotice.content}
              </div>

              {previewNotice.hasAttachment && (
                <div className="p-2.5 rounded-lg border border-purple-100 bg-purple-50/60 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 text-purple-700 font-medium">
                    <Paperclip className="size-3.5" />
                    <span>첨부파일: 2026_ERP_안내자료.pdf (1.8MB)</span>
                  </div>
                  <span className="text-[10px] text-purple-500 font-bold">다운로드 가능</span>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="p-3 border-t border-gray-100 bg-gray-50 flex items-center justify-between">
              <button
                onClick={() => {
                  setPreviewNotice(null);
                  onOpenTab("P_NOTICE_01", "공지사항_duksan");
                }}
                className="text-xs font-bold text-[#7c4dff] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <ExternalLink className="size-3.5" />
                <span>공지사항 전체 화면으로 열기</span>
              </button>
              <button
                onClick={() => setPreviewNotice(null)}
                className="px-3 py-1 bg-gray-200 hover:bg-gray-300 text-gray-700 text-xs font-semibold rounded cursor-pointer transition-colors"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
