"use client";

import { useEffect, useState, useTransition } from "react";
import { 
  Activity, 
  CreditCard, 
  PackageCheck, 
  Users, 
  RefreshCw,
  ShieldCheck,
  LayoutDashboard,
  FileClock,
  ArrowUpRight,
  Bell,
  CheckSquare,
  Square,
  Plus,
  Trash2,
  ChevronRight,
  Paperclip,
  CheckCircle2,
  X,
  ExternalLink,
  ShieldAlert,
  Server,
  Lock,
  Clock,
  History,
  Database,
  Sliders,
  HardDrive,
  Cpu,
  KeyRound
} from "lucide-react";
import { fetchDashboardData } from "@/app/actions/admin-screens";
import { showConfirm } from "@/components/ui/confirm-modal";

type AdminProgramCard = {
  href: string;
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

const ADMIN_MASTER_CATALOG: Record<string, Omit<AdminProgramCard, "href">> = {
  "/admin/users": {
    title: "사용자 계정 관리",
    category: "계정 & 접근 제어",
    icon: Users,
    color: "text-[#7c4dff]",
    bg: "bg-purple-50",
    border: "border-purple-200",
    desc: "사원별 전산 계정 생성, 비밀번호 초기화 및 상태 관리"
  },
  "/admin/permission-groups": {
    title: "권한 그룹(역할) 관리",
    category: "RBAC 통제 정책",
    icon: ShieldCheck,
    color: "text-blue-600",
    bg: "bg-blue-50",
    border: "border-blue-200",
    desc: "역할별 화면 CRUD 권한 매핑 및 관리자 롤 배정"
  },
  "/admin/menus": {
    title: "프로그램(메뉴) 관리",
    category: "시스템 아키텍처",
    icon: LayoutDashboard,
    color: "text-emerald-600",
    bg: "bg-emerald-50",
    border: "border-emerald-200",
    desc: "ERP 업무 화면 등록, 메뉴 트리 구성 및 URL 연결"
  },
  "/admin/audit": {
    title: "보안 및 감사 로그",
    category: "컴플라이언스",
    icon: FileClock,
    color: "text-amber-600",
    bg: "bg-amber-50",
    border: "border-amber-200",
    desc: "관리자 작업 이력, 로그인 로그 및 데이터 변경 추적"
  },
  "/admin/settings/login-policy": {
    title: "로그인 보안 정책",
    category: "보안 거버넌스",
    icon: Lock,
    color: "text-indigo-600",
    bg: "bg-indigo-50",
    border: "border-indigo-200",
    desc: "비밀번호 복잡도, 실패 잠금 및 세션 만료 통제"
  },
  "/admin/settings/theme": {
    title: "테마 및 UI 환경설정",
    category: "UI/UX 설정",
    icon: Sliders,
    color: "text-teal-600",
    bg: "bg-teal-50",
    border: "border-teal-200",
    desc: "전사 기본 스킨 테마, 시스템 글꼴 및 표시 밀도 설정"
  },
  "/admin/database": {
    title: "다중 DB 연결 관리",
    category: "인프라 관리",
    icon: Database,
    color: "text-cyan-600",
    bg: "bg-cyan-50",
    border: "border-cyan-200",
    desc: "기본 DB 및 보조 DB 연결 상태 모니터링 및 동기화"
  },
  "/admin/system/server": {
    title: "서버 및 트래픽 모니터링",
    category: "인프라 모니터링",
    icon: Server,
    color: "text-rose-600",
    bg: "bg-rose-50",
    border: "border-rose-200",
    desc: "ERP API Gateway 요청 지연 시간 및 메모리 부하 감시"
  },
  "/admin/system/backup": {
    title: "정기 DB 백업 및 복구",
    category: "데이터 보존",
    icon: HardDrive,
    color: "text-orange-600",
    bg: "bg-orange-50",
    border: "border-orange-200",
    desc: "데이터베이스 스케줄링 백업 현황 및 스냅샷 보존 상태"
  },
  "/admin/system/sessions": {
    title: "동시 접속 세션 관리",
    category: "접속 통제",
    icon: KeyRound,
    color: "text-violet-600",
    bg: "bg-violet-50",
    border: "border-violet-200",
    desc: "현재 ERP에 로그인 중인 동시 접속자 세션 강제 종료"
  },
  "/admin/system/batch": {
    title: "배치 작업 스케줄러",
    category: "전산 작업",
    icon: Cpu,
    color: "text-sky-600",
    bg: "bg-sky-50",
    border: "border-sky-200",
    desc: "야간 결산 및 원가 배부 배치 자동화 프로세스 관리"
  },
  "/admin/notices": {
    title: "전사 시스템 공지 관리",
    category: "사내 공통",
    icon: Bell,
    color: "text-amber-700",
    bg: "bg-amber-50",
    border: "border-amber-200",
    desc: "사용자 포털 홈에 게시되는 사내 공지 및 점검 안내 등록"
  }
};

type AdminNotice = {
  id: number;
  category: string;
  title: string;
  author: string;
  date: string;
  views: number;
  hasAttachment: boolean;
  content: string;
  isImportant?: boolean;
  relatedHref?: string;
  relatedTitle?: string;
};

const ADMIN_NOTICES: AdminNotice[] = [
  {
    id: 205,
    category: "[보안 권고]",
    title: "2026년 하반기 관리자 계정 2차 인증(MFA) 도입 계획 안내",
    author: "인프라보안팀",
    date: "2026-10-05",
    views: 245,
    hasAttachment: true,
    isImportant: true,
    content: "전사 전산 보안 거버넌스 강화를 위해 2026년 11월 1일부터 슈퍼 관리자 및 부서 관리자 계정을 대상으로 2단계 인증(OTP/FIDO)이 의무 적용됩니다. 권한 그룹 관리 메뉴에서 관련 정책을 사전 검토해 주시기 바랍니다.",
    relatedHref: "/admin/settings/login-policy",
    relatedTitle: "로그인 보안 정책"
  },
  {
    id: 204,
    category: "[정기 점검]",
    title: "매월 첫째 주 일요일 심야 정기 데이터베이스 백업 및 인덱스 리빌드 결과",
    author: "DB관리팀",
    date: "2026-10-02",
    views: 180,
    hasAttachment: false,
    isImportant: true,
    content: "10월 정기 데이터베이스 점검 작업이 정상 완료되었습니다. 테이블 인덱스 리빌드 및 실행 계획 최적화를 통해 ERP 전체 쿼리 응답 속도가 평균 14% 향상되었습니다.",
    relatedHref: "/admin/audit",
    relatedTitle: "보안 및 감사 로그"
  },
  {
    id: 203,
    category: "[패치 공지]",
    title: "차세대 ERP 프로그램 권한 동기화 및 탭 세션 유지 엔진 v2.4 배포 완료",
    author: "플랫폼개발팀",
    date: "2026-09-29",
    views: 320,
    hasAttachment: true,
    content: "멀티 탭 전환 시 작업 중인 폼 데이터와 그리드 조회 상태가 브라우저 DOM 레벨에서 100% 보존되는 신규 탭 엔진이 적용되었습니다. 탭 이동 시 새로고침이 발생하지 않습니다.",
    relatedHref: "/admin/menus",
    relatedTitle: "프로그램(메뉴) 관리"
  },
  {
    id: 202,
    category: "[권한 감사]",
    title: "3분기 퇴사자 계정 자동 잠금 처리 및 미사용 권한 회수 결과 보고",
    author: "정보보호담당",
    date: "2026-09-25",
    views: 195,
    hasAttachment: false,
    content: "인사 시스템 동기화를 통해 3분기 퇴사자 및 휴직자 계정 12건이 비활성화 처리되었으며, 미사용 권한 그룹 배정이 정상 회수되었습니다.",
    relatedHref: "/admin/users",
    relatedTitle: "사용자 계정 관리"
  },
  {
    id: 201,
    category: "[인프라]",
    title: "사내 ERP API Gateway 트래픽 안정화 및 분산 캐시 정책 최적화",
    author: "인프라보안팀",
    date: "2026-09-18",
    views: 154,
    hasAttachment: false,
    content: "대용량 재무 결산 및 보고서 출력 시 발생하는 API 게이트웨이 부하를 분산하기 위해 Redis 캐시 계층을 확장 적용하였습니다.",
    relatedHref: "/admin",
    relatedTitle: "대시보드"
  }
];

type AdminTodoItem = {
  id: string;
  text: string;
  completed: boolean;
  dueDate?: string;
  priority?: "HIGH" | "MEDIUM" | "LOW";
  relatedHref?: string;
  relatedTitle?: string;
};

const DEFAULT_ADMIN_TODOS: AdminTodoItem[] = [
  {
    id: "adm-todo-1",
    text: "3분기 시스템 접근 권한 및 퇴사자 계정 일제 감사",
    completed: false,
    dueDate: "오늘 마감",
    priority: "HIGH",
    relatedHref: "/admin/audit",
    relatedTitle: "보안 및 감사 로그"
  },
  {
    id: "adm-todo-2",
    text: "신규 전산 담당자 계정 생성 및 권한 그룹 배정",
    completed: false,
    dueDate: "D-1",
    priority: "HIGH",
    relatedHref: "/admin/users",
    relatedTitle: "사용자 계정 관리"
  },
  {
    id: "adm-todo-3",
    text: "하반기 개편 신규 프로그램 화면 메뉴 트리 매핑",
    completed: false,
    dueDate: "D-2",
    priority: "MEDIUM",
    relatedHref: "/admin/menus",
    relatedTitle: "프로그램(메뉴) 관리"
  },
  {
    id: "adm-todo-4",
    text: "분기별 비밀번호 정책 및 세션 타임아웃 점검",
    completed: false,
    dueDate: "D-4",
    priority: "MEDIUM",
    relatedHref: "/admin/settings/login-policy",
    relatedTitle: "로그인 보안 정책"
  },
  {
    id: "adm-todo-5",
    text: "정기 데이터베이스 백업 상태 및 디스크 여유 공간 점검",
    completed: true,
    dueDate: "완료",
    priority: "LOW"
  }
];

export function DashboardScreen({ 
  refreshKey,
  onOpenTab 
}: { 
  refreshKey?: number;
  onOpenTab?: (href: string, title?: string) => void;
}) {
  const [data, setData] = useState<{
    metrics: { activeUsers: string; monthlyRevenue: string; completedOrders: string; openAlerts: string };
    revenue: Array<{ channel: string; orders: string; conversion: string; revenue: string; status: string }>;
    activity: Array<{ id: string; title: string; description: string; time: string }>;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();

  // To-Do 상태 및 로컬 스토리지 연동
  const [todos, setTodos] = useState<AdminTodoItem[]>([]);
  const [newTodoText, setNewTodoText] = useState("");
  const [todoFilter, setTodoFilter] = useState<"ALL" | "ACTIVE" | "COMPLETED">("ALL");

  // 공지사항 모달 미리보기 상태
  const [previewNotice, setPreviewNotice] = useState<AdminNotice | null>(null);

  const loadData = () => {
    startTransition(async () => {
      try {
        const res = await fetchDashboardData();
        setData(res);
      } catch (e) {
        console.error("대시보드 데이터 로드 오류:", e);
      } finally {
        setLoading(false);
      }
    });
  };

  useEffect(() => {
    loadData();
  }, [refreshKey]);

  // 로컬 스토리지에서 To-Do 목록 불러오기
  useEffect(() => {
    try {
      const saved = localStorage.getItem("admin_portal_todos");
      if (saved) {
        setTodos(JSON.parse(saved));
      } else {
        setTodos(DEFAULT_ADMIN_TODOS);
        localStorage.setItem("admin_portal_todos", JSON.stringify(DEFAULT_ADMIN_TODOS));
      }
    } catch {
      setTodos(DEFAULT_ADMIN_TODOS);
    }
  }, []);

  const saveTodos = (next: AdminTodoItem[]) => {
    setTodos(next);
    try {
      localStorage.setItem("admin_portal_todos", JSON.stringify(next));
    } catch {}
  };

  const handleToggleTodo = (id: string) => {
    const next = todos.map(t => t.id === id ? { ...t, completed: !t.completed } : t);
    saveTodos(next);
  };

  const handleAddTodo = () => {
    const trimmed = newTodoText.trim();
    if (!trimmed) return;
    const newTodo: AdminTodoItem = {
      id: `adm_todo_${Date.now()}`,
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

  // 최근 사용한 관리 화면 상태 연동 및 로컬 스토리지 동기화
  const [localRecent, setLocalRecent] = useState<Array<{ href: string; title: string; visitedAt?: string }>>([]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("admin_recent_screens");
      if (saved) setLocalRecent(JSON.parse(saved));
    } catch {}
  }, []);

  useEffect(() => {
    const handleRecentChange = (e: any) => {
      const detail = e?.detail;
      setTimeout(() => {
        if (detail) {
          setLocalRecent(detail);
        } else {
          try {
            const saved = localStorage.getItem("admin_recent_screens");
            if (saved) setLocalRecent(JSON.parse(saved));
          } catch {}
        }
      }, 0);
    };
    window.addEventListener("admin_recent_screens_changed", handleRecentChange);
    window.addEventListener("storage", handleRecentChange);
    return () => {
      window.removeEventListener("admin_recent_screens_changed", handleRecentChange);
      window.removeEventListener("storage", handleRecentChange);
    };
  }, []);

  const handleClearRecent = async () => {
    const ok = await showConfirm({
      title: "최근 기록 초기화",
      message: "최근 사용한 관리 프로그램 기록을 모두 지우시겠습니까?",
      confirmText: "초기화",
      variant: "danger",
    });
    if (ok) {
      try {
        localStorage.removeItem("admin_recent_screens");
        setLocalRecent([]);
        setTimeout(() => {
          window.dispatchEvent(new CustomEvent("admin_recent_screens_changed", { detail: [] }));
        }, 0);
      } catch {}
    }
  };

  const handleQuickNavigate = (href: string, title: string) => {
    if (onOpenTab) {
      onOpenTab(href, title);
    } else {
      window.location.href = href;
    }
  };

  if (loading && !data) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-[var(--muted)] space-y-3">
        <div className="size-8 rounded-full border-2 border-[var(--brand)] border-t-transparent animate-spin" />
        <p className="text-sm font-medium">관리자 대시보드 지표를 불러오는 중입니다...</p>
      </div>
    );
  }

  const metrics = data?.metrics || { activeUsers: "0", monthlyRevenue: "₩0", completedOrders: "0", openAlerts: "0" };
  const revenue = data?.revenue || [];
  const activity = data?.activity || [];

  // 활성 최근 화면 목록 (대시보드 자체는 제외)
  const activeRecent = localRecent.filter(r => r.href !== "/admin");

  const recentCards: AdminProgramCard[] = activeRecent.slice(0, 12).map(rec => {
    const meta = ADMIN_MASTER_CATALOG[rec.href];
    return {
      href: rec.href,
      title: rec.title || meta?.title || rec.href,
      category: meta?.category || "최근 실행 관리",
      icon: meta?.icon || LayoutDashboard,
      color: meta?.color || "text-[#7c4dff]",
      bg: meta?.bg || "bg-purple-50",
      border: meta?.border || "border-purple-200",
      desc: meta?.desc || "최근에 열어서 작업했던 관리 화면입니다.",
      isRecent: true,
      visitedAt: rec.visitedAt,
    };
  });

  const defaultAdminCodes = [
    "/admin/users",
    "/admin/permission-groups",
    "/admin/menus",
    "/admin/audit",
    "/admin/settings/login-policy",
    "/admin/settings/theme",
    "/admin/database",
    "/admin/system/server",
    "/admin/system/backup",
    "/admin/system/sessions",
    "/admin/system/batch",
    "/admin/notices"
  ];

  const recentHrefSet = new Set(recentCards.map(c => c.href));
  const targetSlots = Math.max(8, Math.min(12, recentCards.length < 8 ? 8 : 12));
  const additionalCards: AdminProgramCard[] = [];

  for (const href of defaultAdminCodes) {
    if (recentCards.length + additionalCards.length >= targetSlots) break;
    if (recentHrefSet.has(href)) continue;

    const meta = ADMIN_MASTER_CATALOG[href];
    if (meta) {
      additionalCards.push({
        href,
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

  return (
    <div className="flex flex-col space-y-6 text-[#1e293b]">
      {/* 1. 최근 사용한 관리 프로그램 (Recent Programs) - 2번 기준 적용 및 대폭 확장(8~12개) */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 bg-blue-50 text-blue-600 rounded-lg">
              <History className="size-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                <span>최근 사용한 관리 프로그램</span>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">
                  {displayCards.length}개 표시
                </span>
              </h2>
              <p className="text-[11px] text-gray-500">
                관리자가 최근에 열어 작업했던 화면이 최근 방문 시간순으로 자동 배치됩니다.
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
            <button
              onClick={loadData}
              disabled={isPending}
              className="inline-flex items-center gap-1 text-[11px] text-gray-600 hover:text-[#7c4dff] px-2.5 py-1 rounded-md border border-gray-200 bg-white hover:bg-gray-50 transition-colors cursor-pointer"
              title="대시보드 지표 새로고침"
            >
              <RefreshCw className={`size-3 ${isPending ? "animate-spin text-[#7c4dff]" : ""}`} />
              <span>새로고침</span>
            </button>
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
                key={card.href}
                onClick={() => handleQuickNavigate(card.href, card.title)}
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
                  <span className="font-mono text-[10px] text-gray-400">{card.href.replace("/admin/", "")}</span>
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

      {/* 2. 시스템 공지사항 & 관리자 일일 과업 (포털 중심 2열 위젯) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 시스템 공지 및 보안 브리핑 위젯 */}
        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-amber-50 text-amber-600 rounded-lg">
                  <Bell className="size-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900">시스템 공지 및 보안 브리핑</h3>
                  <p className="text-[11px] text-gray-400">최신 전산 보안 권고, 배치 작업 결과 및 패치 내역</p>
                </div>
              </div>
              <button
                onClick={() => handleQuickNavigate("/admin/audit", "보안 및 감사 로그")}
                className="text-xs font-semibold text-[#7c4dff] hover:text-[#6a3bf0] flex items-center gap-0.5 hover:underline cursor-pointer"
              >
                <span>감사로그</span>
                <ChevronRight className="size-3.5" />
              </button>
            </div>

            {/* 공지 목록 */}
            <div className="divide-y divide-gray-100 mt-2">
              {ADMIN_NOTICES.map((notice) => (
                <div
                  key={notice.id}
                  onClick={() => setPreviewNotice(notice)}
                  className="py-2.5 px-1.5 flex items-center justify-between hover:bg-purple-50/50 rounded-lg transition-colors cursor-pointer group"
                >
                  <div className="flex items-center gap-2 truncate min-w-0 mr-3">
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                      notice.isImportant 
                        ? "bg-rose-100 text-rose-700" 
                        : notice.category.includes("보안")
                        ? "bg-indigo-100 text-indigo-700"
                        : notice.category.includes("정기")
                        ? "bg-emerald-100 text-emerald-700"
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
            <span className="text-[11px]">총 {ADMIN_NOTICES.length}건의 시스템 공지 등록됨</span>
            <button
              onClick={() => handleQuickNavigate("/admin/audit", "보안 및 감사 로그")}
              className="text-[11px] text-[#7c4dff] font-semibold hover:underline cursor-pointer flex items-center gap-1"
            >
              <ExternalLink className="size-3" /> 감사 로그 화면 바로가기
            </button>
          </div>
        </div>

        {/* 관리자 일일 점검 및 운영 과업 (To-Do List) 위젯 */}
        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-purple-50 text-[#7c4dff] rounded-lg">
                  <CheckSquare className="size-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900">관리자 일일 점검 및 과업 (To-Do)</h3>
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
                <span>운영 과업 달성률</span>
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
                placeholder="새로운 관리자 점검 과업 또는 메모 입력..."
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
                className="h-7 px-2.5 bg-[#7c4dff] hover:opacity-90 disabled:opacity-40 text-white text-xs font-bold rounded-lg flex items-center gap-1 cursor-pointer transition-opacity shrink-0"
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
                    ? "🎉 진행 중인 점검 과업이 모두 완료되었습니다!" 
                    : todoFilter === "COMPLETED" 
                    ? "아직 완료된 점검 과업이 없습니다." 
                    : "등록된 관리자 과업이 없습니다. 새로운 항목을 추가해보세요."}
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
                      {/* 연관된 관리 화면 바로가기 링크 버튼 */}
                      {todo.relatedHref && todo.relatedTitle && (
                        <button
                          onClick={() => handleQuickNavigate(todo.relatedHref!, todo.relatedTitle!)}
                          className="px-1.5 py-0.5 text-[10px] font-semibold text-[#7c4dff] bg-purple-50 hover:bg-purple-100 border border-purple-200 rounded flex items-center gap-0.5 cursor-pointer transition-colors"
                          title={`${todo.relatedTitle} 화면 바로 열기`}
                        >
                          <span>{todo.relatedTitle}</span>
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
                        title="과업 삭제"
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
            <span>💡 체크박스를 클릭해 완료하거나 연관 관리 화면을 즉시 열 수 있습니다.</span>
            {completedCount > 0 && (
              <button
                onClick={async () => {
                  const ok = await showConfirm({
                    title: "완료 과업 정리",
                    message: "완료된 과업을 모두 정리하시겠습니까?",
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

      {/* 5. 최근 감사 활동 및 시스템 운영 상태 (System & Audit Overview) */}
      <section className="grid gap-6 grid-cols-1 lg:grid-cols-2">
        {/* 최근 감사 및 보안 활동 */}
        <div className="rounded-xl border border-gray-200 bg-white shadow-xs overflow-hidden flex flex-col justify-between">
          <div>
            <div className="border-b border-gray-100 p-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-purple-50 text-[#7c4dff] rounded-lg">
                  <FileClock className="size-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-gray-900">최근 감사 및 활동 이력</h2>
                  <p className="text-[11px] text-gray-400">시스템 보안, 계정 및 권한 변경 이벤트</p>
                </div>
              </div>
              <button
                onClick={() => handleQuickNavigate("/admin/audit", "보안 및 감사 로그")}
                className="text-xs text-[#7c4dff] font-semibold hover:underline cursor-pointer flex items-center gap-0.5"
              >
                <span>전체보기</span>
                <ChevronRight className="size-3" />
              </button>
            </div>

            <div className="divide-y divide-gray-100">
              {activity.length === 0 ? (
                <div className="p-8 text-center text-xs text-gray-400">
                  기록된 최근 감사 이벤트가 없습니다.
                </div>
              ) : (
                activity.map((item) => {
                  const isRoleAction = item.title.includes("권한") || item.title.includes("관리자");
                  const isUserAction = item.title.includes("사용자") || item.title.includes("계정");
                  const isSecurityAction = item.title.includes("비밀번호") || item.title.includes("로그인");

                  return (
                    <div key={item.id} className="p-3.5 px-4 hover:bg-gray-50/60 transition-colors flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        <div className={`mt-0.5 p-1 rounded-md shrink-0 ${
                          isRoleAction 
                            ? "bg-amber-50 text-amber-600" 
                            : isUserAction 
                            ? "bg-blue-50 text-blue-600" 
                            : isSecurityAction 
                            ? "bg-purple-50 text-[#7c4dff]" 
                            : "bg-gray-100 text-gray-500"
                        }`}>
                          {isRoleAction ? (
                            <ShieldCheck className="size-3.5" />
                          ) : isUserAction ? (
                            <Users className="size-3.5" />
                          ) : isSecurityAction ? (
                            <KeyRound className="size-3.5" />
                          ) : (
                            <FileClock className="size-3.5" />
                          )}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="text-xs font-bold text-gray-900">{item.title}</p>
                            <span className="text-[10px] font-mono text-gray-400 font-medium">{item.time}</span>
                          </div>
                          <p className="text-[11px] text-gray-500 mt-0.5 leading-relaxed">{item.description}</p>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="p-3 bg-gray-50/70 border-t border-gray-100 text-center">
            <button
              onClick={() => handleQuickNavigate("/admin/audit", "보안 및 감사 로그")}
              className="text-xs text-gray-600 hover:text-[#7c4dff] font-semibold flex items-center justify-center gap-1 cursor-pointer mx-auto"
            >
              <span>감사 로그 관리 화면에서 상세 확인</span>
              <ChevronRight className="size-3" />
            </button>
          </div>
        </div>

        {/* 시스템 및 인프라 운영 상태 */}
        <div className="rounded-xl border border-gray-200 bg-white shadow-xs overflow-hidden flex flex-col justify-between">
          <div>
            <div className="border-b border-gray-100 p-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-emerald-50 text-emerald-600 rounded-lg">
                  <Server className="size-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-gray-900">시스템 및 인프라 운영 상태</h2>
                  <p className="text-[11px] text-gray-400">덕산약품 DUKSAN Portal 통합 인프라 및 보안 거버넌스 현황</p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 bg-emerald-50 text-emerald-700 rounded-full border border-emerald-200">
                <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
                정상 가동 중
              </span>
            </div>

            <div className="p-4 space-y-3">
              {/* 항목 1: ERP DB 연동 */}
              <div className="flex items-center justify-between p-3 rounded-lg bg-gray-50/80 border border-gray-100">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-blue-50 text-blue-600">
                    <Database className="size-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-gray-900">ERP 데이터베이스 연동</h4>
                    <p className="text-[11px] text-gray-500 mt-0.5">MSSQL Server (_TCAUser 사원 및 재무제표 연동)</p>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  ONLINE
                </span>
              </div>

              {/* 항목 2: 다중 DB 라우팅 */}
              <div className="flex items-center justify-between p-3 rounded-lg bg-gray-50/80 border border-gray-100">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-purple-50 text-[#7c4dff]">
                    <HardDrive className="size-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-gray-900">다중 DB 연결 관리 (Multi-DB)</h4>
                    <p className="text-[11px] text-gray-500 mt-0.5">법인별 DB 동적 전환 및 연결 풀링 지원</p>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                  CONFIGURED
                </span>
              </div>

              {/* 항목 3: 접근 통제 및 RBAC */}
              <div className="flex items-center justify-between p-3 rounded-lg bg-gray-50/80 border border-gray-100">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-amber-50 text-amber-600">
                    <ShieldCheck className="size-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-gray-900">역할 기반 접근 통제 (RBAC)</h4>
                    <p className="text-[11px] text-gray-500 mt-0.5">시스템 관리자(GRP_SYSTEM) 권한 및 메뉴별 권한 통제</p>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                  ENFORCED
                </span>
              </div>

              {/* 항목 4: 듀얼 포트 분리 운영 */}
              <div className="flex items-center justify-between p-3 rounded-lg bg-gray-50/80 border border-gray-100">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600">
                    <Server className="size-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-gray-900">네트워크 포트 격리 보안</h4>
                    <p className="text-[11px] text-gray-500 mt-0.5">사용자 포트(:3000) / 관리자 포트(:3001) 분리 운영</p>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                  ISOLATED
                </span>
              </div>
            </div>
          </div>

          <div className="p-3 bg-gray-50/70 border-t border-gray-100 flex items-center justify-center gap-3 flex-wrap text-xs font-semibold">
            <button
              onClick={() => handleQuickNavigate("/admin/permission-groups", "권한 그룹(역할) 관리")}
              className="text-gray-600 hover:text-[#7c4dff] transition-colors cursor-pointer"
            >
              권한 그룹 설정 →
            </button>
            <span className="text-gray-300">•</span>
            <button
              onClick={() => handleQuickNavigate("/admin/settings/login-policy", "로그인 보안 정책")}
              className="text-gray-600 hover:text-[#7c4dff] transition-colors cursor-pointer"
            >
              로그인 보안 정책 →
            </button>
            <span className="text-gray-300">•</span>
            <button
              onClick={() => handleQuickNavigate("/admin/users", "사용자 계정 관리")}
              className="text-gray-600 hover:text-[#7c4dff] transition-colors cursor-pointer"
            >
              사용자 계정 관리 →
            </button>
          </div>
        </div>
      </section>

      {/* 6. 공지사항 상세 미리보기 팝업 모달 */}
      {previewNotice && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-2xs flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-lg overflow-hidden flex flex-col max-h-[85vh] animate-in zoom-in-95 duration-150">
            {/* Header */}
            <div 
              className="px-4 py-3 text-white flex items-center justify-between shrink-0 bg-gradient-to-r from-[#4f46e5] to-[#7c4dff]"
            >
              <div className="flex items-center gap-2 text-xs font-bold">
                <Bell className="size-4" />
                <span>시스템 공지 및 보안 브리핑 상세</span>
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
                  <span>작성 부서: <strong>{previewNotice.author}</strong></span>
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
                    <span>첨부파일: 2026_시스템보안_가이드라인.pdf (2.4MB)</span>
                  </div>
                  <span className="text-[10px] text-purple-500 font-bold">다운로드 가능</span>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="p-3 border-t border-gray-100 bg-gray-50 flex items-center justify-between">
              {previewNotice.relatedHref && previewNotice.relatedTitle ? (
                <button
                  onClick={() => {
                    const href = previewNotice.relatedHref!;
                    const title = previewNotice.relatedTitle!;
                    setPreviewNotice(null);
                    handleQuickNavigate(href, title);
                  }}
                  className="text-xs font-bold text-[#7c4dff] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <ExternalLink className="size-3.5" />
                  <span>{previewNotice.relatedTitle} 바로가기</span>
                </button>
              ) : (
                <div />
              )}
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
