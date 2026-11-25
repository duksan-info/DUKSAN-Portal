"use client";

import { useEffect, useState, useTransition, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  AppWindow,
  Search,
  Plus,
  RefreshCw,
  Edit2,
  Trash2,
  FolderTree,
  CheckCircle2,
  AlertCircle,
  X,
  ArrowRight,
  Calculator,
  LineChart,
  BarChart3,
  FileSpreadsheet,
  Settings,
  Users,
  PieChart,
  ShieldCheck,
  FileText,
  Bookmark,
  Copy,
  Check,
  FolderCode,
  FileCode,
  Sparkles,
  BookOpen
} from "lucide-react";
import { fetchProgramsScreenData } from "@/app/actions/admin-screens";
import { createProgram, updateProgram, deleteProgram, type ProgramItem } from "@/app/actions/admin-programs";
import { showConfirm } from "@/components/ui/confirm-modal";
import { suggestModulePaths, getModuleInfo } from "@/lib/module-registry";

export type MainMenuOption = {
  id: string;
  code: string;
  name: string;
  type: string;
};

export type ProgramCategory = {
  code: string;
  name: string;
  label: string;
  badgeClass: string;
};

export const PROGRAM_CATEGORIES: ProgramCategory[] = [
  { code: "sale", name: "영업", label: "영업 (sale)", badgeClass: "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30" },
  { code: "product", name: "생산", label: "생산 (product)", badgeClass: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30" },
  { code: "finance", name: "재무", label: "재무 (finance)", badgeClass: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30" },
  { code: "purchase", name: "구매", label: "구매 (purchase)", badgeClass: "bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/30" },
  { code: "budget", name: "예산", label: "예산 (budget)", badgeClass: "bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/30" },
  { code: "cost", name: "실제원가(재무)", label: "실제원가(재무) (cost)", badgeClass: "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30" },
  { code: "stdcost", name: "표준원가", label: "표준원가 (stdcost)", badgeClass: "bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/30" },
  { code: "hr", name: "인사", label: "인사 (hr)", badgeClass: "bg-pink-500/10 text-pink-600 dark:text-pink-400 border-pink-500/30" },
  { code: "lab", name: "실험실", label: "실험실 (lab)", badgeClass: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border-cyan-500/30" },
  { code: "system", name: "시스템", label: "시스템 (system)", badgeClass: "bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/30" },
  { code: "common", name: "공통", label: "공통 (common)", badgeClass: "bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border-zinc-500/30" },
];

export function getCategoryInfo(code?: string | null): ProgramCategory | null {
  if (!code) return null;
  const found = PROGRAM_CATEGORIES.find((c) => c.code.toLowerCase() === code.toLowerCase());
  if (found) return found;
  return {
    code,
    name: code,
    label: code,
    badgeClass: "bg-gray-500/10 text-gray-600 dark:text-gray-400 border-gray-500/30",
  };
}

const PRESET_ICONS = [
  { name: "LineChart", label: "차트(선)", icon: LineChart },
  { name: "BarChart3", label: "차트(막대)", icon: BarChart3 },
  { name: "Calculator", label: "계산기", icon: Calculator },
  { name: "FileSpreadsheet", label: "스프레드시트", icon: FileSpreadsheet },
  { name: "PieChart", label: "파이차트", icon: PieChart },
  { name: "Users", label: "사용자", icon: Users },
  { name: "Settings", label: "설정", icon: Settings },
  { name: "ShieldCheck", label: "보안", icon: ShieldCheck },
  { name: "FileText", label: "문서", icon: FileText },
  { name: "Bookmark", label: "북마크", icon: Bookmark },
];

export function ProgramsScreen({
  refreshKey,
  onOpenTab,
}: {
  refreshKey?: number;
  onOpenTab?: (href: string, title?: string) => void;
}) {
  const router = useRouter();
  const [programs, setPrograms] = useState<ProgramItem[]>([]);
  const [mainMenus, setMainMenus] = useState<MainMenuOption[]>([]);
  const [categories, setCategories] = useState<ProgramCategory[]>(PROGRAM_CATEGORIES);
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();

  const navigateAdminTab = (href: string, menuCode: string, title: string) => {
    if (onOpenTab) {
      onOpenTab(href, title);
      return;
    }
    const trigger = document.querySelector(`[data-menu-code="${menuCode}"]`) as HTMLElement | null;
    if (trigger) trigger.click();
    else router.push(href);
  };

  // 검색 및 필터
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ATTACHED" | "UNATTACHED">("ALL");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");

  // 등록/수정 모달 상태
  const [modalMode, setModalMode] = useState<"CREATE" | "EDIT" | null>(null);
  const [editingProgram, setEditingProgram] = useState<ProgramItem | null>(null);

  // 모달 폼 필드
  const [formCode, setFormCode] = useState("");
  const [formName, setFormName] = useState("");
  const [formCategory, setFormCategory] = useState("sale");
  const [formCustomCategory, setFormCustomCategory] = useState("");
  const [formPath, setFormPath] = useState("");
  const [formIcon, setFormIcon] = useState("");
  const [formSortOrder, setFormSortOrder] = useState(0);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const copyToClipboard = (text: string, fieldKey: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(fieldKey);
    setTimeout(() => {
      setCopiedField((prev) => (prev === fieldKey ? null : prev));
    }, 1800);
  };

  const resolveCategoryInfo = (code?: string | null): ProgramCategory | null => {
    if (!code) return null;
    const foundDynamic = categories.find((c) => c.code.toLowerCase() === code.toLowerCase());
    if (foundDynamic) return foundDynamic;
    return getCategoryInfo(code);
  };

  const activeCategory = formCategory === "custom" ? formCustomCategory : formCategory;
  const activeModuleInfo = useMemo(() => {
    const base = getModuleInfo(activeCategory);
    const dyn = categories.find((c) => c.code.toLowerCase() === (activeCategory || "").toLowerCase());
    if (dyn) {
      return {
        ...base,
        key: dyn.code,
        name: dyn.name,
      };
    }
    return base;
  }, [activeCategory, categories]);
  const suggestedPaths = useMemo(
    () => suggestModulePaths({ category: activeCategory, programCode: formCode, programName: formName }),
    [activeCategory, formCode, formName]
  );

  // 데이터 로드 (시스템 정의 코드 대분류 1001 '업무구분' 동적 연동)
  const loadData = () => {
    startTransition(async () => {
      try {
        const res = await fetchProgramsScreenData();
        setPrograms(res.programs);
        setMainMenus(res.mainMenus);
        if (Array.isArray(res.moduleCategories) && res.moduleCategories.length > 0) {
          setCategories(res.moduleCategories);
        }
      } catch (e) {
        console.error("프로그램 데이터 로드 오류:", e);
      } finally {
        setLoading(false);
      }
    });
  };

  useEffect(() => {
    loadData();
  }, [refreshKey]);

  // '시스템 정의 코드' 화면에서 저장/삭제 시 전체 업무 구분 실시간 갱신
  useEffect(() => {
    const handleSysCodeUpdated = () => {
      loadData();
    };
    window.addEventListener("duksan-syscode-updated", handleSysCodeUpdated);
    return () => window.removeEventListener("duksan-syscode-updated", handleSysCodeUpdated);
  }, []);

  // 통계 계산
  const stats = useMemo(() => {
    const total = programs.length;
    const attached = programs.filter((p) => Boolean(p.parentId)).length;
    const unattached = total - attached;
    const withPath = programs.filter((p) => Boolean(p.path)).length;
    return { total, attached, unattached, withPath };
  }, [programs]);

  // 필터링된 프로그램 목록
  const filteredPrograms = useMemo(() => {
    return programs.filter((p) => {
      if (statusFilter === "ATTACHED" && !p.parentId) return false;
      if (statusFilter === "UNATTACHED" && p.parentId) return false;
      if (categoryFilter !== "ALL" && p.category?.toLowerCase() !== categoryFilter.toLowerCase()) return false;

      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        (p.category && p.category.toLowerCase().includes(q)) ||
        (p.path && p.path.toLowerCase().includes(q)) ||
        (p.parentName && p.parentName.toLowerCase().includes(q))
      );
    });
  }, [programs, searchQuery, statusFilter, categoryFilter]);

  const openCreateModal = () => {
    setModalMode("CREATE");
    setEditingProgram(null);
    setFormCode("");
    setFormName("");
    setFormCategory(categories[0]?.code || "sale");
    setFormCustomCategory("");
    setFormPath("/user-dashboard/");
    setFormIcon("");
    setFormSortOrder(programs.length + 1);
    setFormError(null);
    setFormSuccess(null);
  };

  const openEditModal = (prog: ProgramItem) => {
    setModalMode("EDIT");
    setEditingProgram(prog);
    setFormCode(prog.code);
    setFormName(prog.name);
    const existingCat = prog.category || categories[0]?.code || "sale";
    const isPreset = categories.some((c) => c.code.toLowerCase() === existingCat.toLowerCase());
    if (isPreset) {
      setFormCategory(existingCat.toLowerCase());
      setFormCustomCategory("");
    } else {
      setFormCategory("custom");
      setFormCustomCategory(existingCat);
    }
    setFormPath(prog.path || "");
    setFormIcon(prog.icon || "");
    setFormSortOrder(prog.sortOrder);
    setFormError(null);
    setFormSuccess(null);
  };

  const handleSaveProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    const finalCategory = formCategory === "custom" ? formCustomCategory.trim().toLowerCase() : formCategory;

    if (modalMode === "CREATE") {
      const res = await createProgram({
        code: formCode,
        name: formName,
        category: finalCategory || null,
        path: formPath || null,
        icon: formIcon || null,
        parentCode: null,
        sortOrder: Number(formSortOrder),
      });

      if (!res.success) {
        setFormError(res.error || "등록 실패");
        return;
      }

      setFormSuccess("프로그램이 등록되었습니다.");
      setTimeout(() => {
        setModalMode(null);
        loadData();
      }, 700);
    } else if (modalMode === "EDIT" && editingProgram) {
      const res = await updateProgram(editingProgram.id, {
        code: formCode,
        name: formName,
        category: finalCategory || null,
        path: formPath || null,
        icon: formIcon || null,
        sortOrder: Number(formSortOrder),
      });

      if (!res.success) {
        setFormError(res.error || "수정 실패");
        return;
      }

      setFormSuccess("프로그램 정보가 수정되었습니다.");
      setTimeout(() => {
        setModalMode(null);
        loadData();
      }, 700);
    }
  };

  const handleDelete = async (prog: ProgramItem) => {
    const ok = await showConfirm({
      title: "프로그램 삭제 확인",
      message: `'${prog.name} (${prog.code})' 프로그램을 삭제하시겠습니까?\n연결된 메뉴 및 권한 정보도 함께 삭제됩니다.`,
      confirmText: "삭제",
      cancelText: "취소",
      variant: "danger",
    });

    if (!ok) return;

    const res = await deleteProgram(prog.id);
    if (res.success) {
      loadData();
    } else {
      alert(res.error || "삭제에 실패했습니다.");
    }
  };



  if (loading && programs.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-[var(--muted)] space-y-3">
        <div className="size-8 rounded-full border-2 border-[var(--brand)] border-t-transparent animate-spin" />
        <p className="text-sm font-medium">프로그램 등록 정보를 불러오는 중입니다...</p>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      {/* 화면 헤더 및 빠른 전환 탭 (컴팩트 1줄 구성) */}
      <div className="flex flex-col gap-1.5 border-b border-[var(--line)] pb-1.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-baseline gap-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--brand)] bg-[var(--brand)]/10 px-2 py-0.5 rounded">
            System
          </span>
          <h1 className="text-base font-black text-[var(--foreground)] tracking-tight">
            프로그램 등록 관리
          </h1>
          <span className="text-[11px] text-[var(--muted)] hidden xl:inline">
            업무 도메인별 화면 마스터 관리 및 메뉴 트리 연결 현황
          </span>
        </div>

        {/* 탭 네비게이션 & 주요 액션 */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] p-0.5 text-xs font-semibold">
            <button
              className="inline-flex items-center gap-1 rounded-md bg-[var(--surface)] px-2.5 py-1 font-bold text-[var(--brand)] shadow-xs cursor-default text-[11px]"
            >
              <AppWindow className="size-3" />
              1. 프로그램 등록
            </button>
            <button
              onClick={() => navigateAdminTab("/admin/menus", "ADM_MENUS", "시스템 메뉴 관리")}
              className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[var(--muted)] hover:text-[var(--foreground)] transition-colors cursor-pointer text-[11px]"
            >
              <FolderTree className="size-3" />
              2. 시스템 메뉴 관리
            </button>
            <button
              onClick={() => navigateAdminTab("/admin/system-codes", "ADM_SYS_CODES", "시스템 정의 코드")}
              className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[var(--muted)] hover:text-[var(--brand)] transition-colors cursor-pointer text-[11px]"
              title="전체 업무 구분(대분류 1001) 코드 추가/수정"
            >
              <BookOpen className="size-3" />
              3. 시스템 정의 코드
            </button>
          </div>

          <button
            onClick={loadData}
            disabled={isPending}
            className="inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-semibold rounded-lg border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-soft)] transition-colors cursor-pointer"
            title="새로고침"
          >
            <RefreshCw className={`size-3 ${isPending ? "animate-spin text-[var(--brand)]" : ""}`} />
            새로고침
          </button>

          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-1 h-7 px-3 text-[11px] font-bold rounded-lg bg-[var(--brand)] text-white hover:bg-[var(--brand-strong)] transition-colors shadow-xs cursor-pointer"
          >
            <Plus className="size-3.5" />
            신규 프로그램 등록
          </button>
        </div>
      </div>

      {/* 요약 통계 + 검색/필터 통합 컴팩트 바 */}
      <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 space-y-1.5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* 좌측: 4개 요약 배지 */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] px-2.5 py-1">
              <AppWindow className="size-3.5 text-[var(--brand)]" />
              <span className="text-[var(--muted)] font-medium">전체</span>
              <strong className="font-black text-[var(--foreground)]">{stats.total}개</strong>
            </div>
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-2.5 py-1">
              <FolderTree className="size-3.5 text-emerald-500" />
              <span className="text-[var(--muted)] font-medium">메뉴배치</span>
              <strong className="font-black text-emerald-600 dark:text-emerald-400">{stats.attached}개</strong>
            </div>
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/20 bg-amber-500/5 px-2.5 py-1">
              <AlertCircle className="size-3.5 text-amber-500" />
              <span className="text-[var(--muted)] font-medium">미배치</span>
              <strong className="font-black text-amber-600 dark:text-amber-400">{stats.unattached}개</strong>
            </div>
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] px-2.5 py-1">
              <CheckCircle2 className="size-3.5 text-[var(--brand)]" />
              <span className="text-[var(--muted)] font-medium">URL매핑</span>
              <strong className="font-black text-[var(--foreground)]">
                {stats.total > 0 ? Math.round((stats.withPath / stats.total) * 100) : 0}%
              </strong>
            </div>
          </div>

          {/* 우측: 검색창 + 배치상태 + 업무구분 셀렉트 */}
          <div className="flex flex-wrap items-center gap-1.5 flex-1 justify-end min-w-[260px]">
            <div className="relative flex-1 max-w-xs min-w-[180px]">
              <Search className="absolute left-2.5 top-2 size-3.5 text-[var(--muted)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="프로그램명, 코드, 모듈, URL 검색..."
                className="w-full h-7 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] pl-8 pr-6 text-[11px] text-[var(--foreground)] placeholder-[var(--muted)] focus:outline-none focus:border-[var(--brand)]"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2 top-1.5 text-[var(--muted)] hover:text-[var(--foreground)]"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-0.5 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] p-0.5 text-[11px]">
              <button
                onClick={() => setStatusFilter("ALL")}
                className={`rounded px-2 py-0.5 font-semibold transition-colors cursor-pointer ${
                  statusFilter === "ALL"
                    ? "bg-[var(--surface)] text-[var(--brand)] shadow-2xs font-bold"
                    : "text-[var(--muted)] hover:text-[var(--foreground)]"
                }`}
              >
                전체({programs.length})
              </button>
              <button
                onClick={() => setStatusFilter("ATTACHED")}
                className={`rounded px-2 py-0.5 font-semibold transition-colors cursor-pointer ${
                  statusFilter === "ATTACHED"
                    ? "bg-[var(--surface)] text-emerald-600 dark:text-emerald-400 shadow-2xs font-bold"
                    : "text-[var(--muted)] hover:text-[var(--foreground)]"
                }`}
              >
                배치({stats.attached})
              </button>
              <button
                onClick={() => setStatusFilter("UNATTACHED")}
                className={`rounded px-2 py-0.5 font-semibold transition-colors cursor-pointer ${
                  statusFilter === "UNATTACHED"
                    ? "bg-[var(--surface)] text-amber-600 dark:text-amber-400 shadow-2xs font-bold"
                    : "text-[var(--muted)] hover:text-[var(--foreground)]"
                }`}
              >
                미배치({stats.unattached})
              </button>
            </div>

            <div className="inline-flex items-center gap-1">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="h-7 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] px-2 text-[11px] text-[var(--foreground)] focus:outline-none focus:border-[var(--brand)] font-semibold"
                title="시스템 정의 코드(1001: 업무구분)에서 동적으로 불러옵니다"
              >
                <option value="ALL">전체 업무 구분</option>
                {categories.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => navigateAdminTab("/admin/system-codes", "ADM_SYS_CODES", "시스템 정의 코드")}
                className="inline-flex items-center gap-1 h-7 px-2 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] hover:bg-[var(--brand)]/10 hover:border-[var(--brand)]/40 text-[10px] font-bold text-[var(--muted)] hover:text-[var(--brand)] transition-colors cursor-pointer shrink-0"
                title="시스템 정의 코드(대분류 1001: 업무구분)에서 전체 업무 구분 추가/수정"
              >
                <Settings className="size-3" />
                코드정의
              </button>
            </div>
          </div>
        </div>

        {/* 모듈(업무구분)별 빠른 필터 칩 바 (시스템 정의 코드 1001 연동) */}
        <div className="flex items-center gap-1 overflow-x-auto pt-1.5 border-t border-[var(--line)]/60 text-[11px]">
          <span className="text-[10px] font-bold text-[var(--muted)] shrink-0 mr-1">모듈:</span>
          <button
            onClick={() => setCategoryFilter("ALL")}
            className={`px-2 py-0.5 rounded-md font-bold transition-all text-[10px] shrink-0 cursor-pointer ${
              categoryFilter === "ALL"
                ? "bg-[var(--brand)] text-white shadow-2xs"
                : "border border-[var(--line)] bg-[var(--surface-soft)] text-[var(--muted)] hover:text-[var(--foreground)]"
            }`}
          >
            전체 ({programs.length})
          </button>
          {categories.map((cat) => {
            const count = programs.filter(
              (p) => p.category?.toLowerCase() === cat.code.toLowerCase()
            ).length;
            const isSelected = categoryFilter.toLowerCase() === cat.code.toLowerCase();
            return (
              <button
                key={cat.code}
                onClick={() => setCategoryFilter(isSelected ? "ALL" : cat.code)}
                className={`px-2 py-0.5 rounded-md font-bold transition-all text-[10px] shrink-0 flex items-center gap-1 cursor-pointer border ${
                  isSelected
                    ? `${cat.badgeClass} ring-1 ring-current font-extrabold`
                    : "border-[var(--line)] bg-[var(--surface-soft)] text-[var(--muted)] hover:text-[var(--foreground)]"
                }`}
              >
                <span>{cat.name}</span>
                <span className="px-1 rounded-full text-[9px] bg-black/10 dark:bg-white/10 font-mono">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 프로그램 목록 데이터 테이블 (고밀도 그리드 - 내부 수직 스크롤 제거 및 전체 가로폭 활용) */}
      <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden shadow-xs">
        <div className="border-b border-[var(--line)] px-3 py-1.5 flex items-center justify-between bg-[var(--surface-soft)]/50">
          <div className="flex items-center gap-1.5">
            <h2 className="text-xs font-bold text-[var(--foreground)]">등록된 프로그램 목록</h2>
            <span className="rounded-full bg-[var(--brand)]/10 px-2 py-0.2 text-[10px] font-bold text-[var(--brand)]">
              {filteredPrograms.length}개
            </span>
          </div>
          <span className="text-[11px] text-[var(--muted)] hidden md:inline">
            * 행을 더블클릭하거나 우측 수정 아이콘을 클릭해 정보를 편집할 수 있습니다.
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[11px]">
            <thead className="border-b border-[var(--line)] bg-[var(--surface-soft)] text-[var(--muted)]">
              <tr>
                <th className="px-2.5 py-1.5 font-semibold w-10 text-center">No</th>
                <th className="px-2.5 py-1.5 font-semibold w-32">업무 구분</th>
                <th className="px-2.5 py-1.5 font-semibold">프로그램명 (화면명)</th>
                <th className="px-2.5 py-1.5 font-semibold w-44">프로그램 코드</th>
                <th className="px-2.5 py-1.5 font-semibold">표준 폴더 (FE / BE)</th>
                <th className="px-2.5 py-1.5 font-semibold">실행 URL 경로</th>
                <th className="px-2.5 py-1.5 font-semibold">메뉴 트리 소속</th>
                <th className="px-2 py-1.5 font-semibold text-center w-14">순서</th>
                <th className="px-2.5 py-1.5 font-semibold text-right w-20">관리</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {filteredPrograms.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-[var(--muted)]">
                    <AppWindow className="size-7 mx-auto mb-1.5 opacity-40" />
                    <p className="font-semibold text-xs">일치하는 프로그램이 없습니다.</p>
                  </td>
                </tr>
              ) : (
                filteredPrograms.map((prog, idx) => {
                  const catInfo = resolveCategoryInfo(prog.category);
                  const modKey = (prog.category || "common").toLowerCase();
                  return (
                    <tr
                      key={prog.id}
                      onDoubleClick={() => openEditModal(prog)}
                      className="hover:bg-[var(--surface-soft)]/70 transition-colors group"
                    >
                      <td className="px-2.5 py-1 text-center font-mono text-[var(--muted)]">
                        {idx + 1}
                      </td>

                      {/* 업무 구분 (Category / Module) */}
                      <td className="px-2.5 py-1 whitespace-nowrap">
                        {catInfo ? (
                          <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-bold ${catInfo.badgeClass}`}>
                            {catInfo.name} ({catInfo.code})
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded border border-gray-400/20 bg-gray-400/10 px-1.5 py-0.5 text-[10px] text-[var(--muted)]">
                            미지정
                          </span>
                        )}
                      </td>

                      {/* 프로그램명 & 아이콘 (컴팩트 1줄) */}
                      <td className="px-2.5 py-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <AppWindow className="size-3.5 text-[var(--brand)] shrink-0" />
                          <span className="font-bold text-xs text-[var(--foreground)] whitespace-nowrap">
                            {prog.name}
                          </span>
                        </div>
                      </td>

                      {/* 프로그램 코드 */}
                      <td className="px-2.5 py-1 font-mono whitespace-nowrap">
                        <span className="inline-flex items-center rounded border border-[var(--line)] bg-[var(--surface-soft)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--foreground)]">
                          {prog.code}
                        </span>
                      </td>

                      {/* 개발 표준 폴더 (FE / BE 1줄 배지) */}
                      <td className="px-2.5 py-1 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 font-mono text-[10px]">
                          <span className="text-blue-600 dark:text-blue-400" title={`src/components/erp/screens/${modKey}/`}>
                            <b className="px-1 rounded bg-blue-500/10 border border-blue-500/20 mr-0.5">FE</b>
                            screens/{modKey}
                          </span>
                          <span className="text-slate-300">|</span>
                          <span className="text-emerald-600 dark:text-emerald-400" title={`src/app/actions/${modKey}/`}>
                            <b className="px-1 rounded bg-emerald-500/10 border border-emerald-500/20 mr-0.5">BE</b>
                            actions/{modKey}
                          </span>
                        </div>
                      </td>

                      {/* 실행 URL 경로 */}
                      <td className="px-2.5 py-1 whitespace-nowrap">
                        {prog.path ? (
                          <span className="font-mono text-[11px] text-[var(--muted)]" title={prog.path}>
                            {prog.path}
                          </span>
                        ) : (
                          <span className="text-[11px] text-[var(--muted)] italic">미지정</span>
                        )}
                      </td>

                      {/* 메뉴 트리 소속 */}
                      <td className="px-2.5 py-1 whitespace-nowrap">
                        {prog.parentId ? (
                          <div className="inline-flex items-center gap-1 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                            <FolderTree className="size-2.5" />
                            <span>{prog.parentName || prog.parentId}</span>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <span className="inline-flex items-center rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                              미배치
                            </span>
                            <button
                              onClick={() => navigateAdminTab("/admin/menus", "ADM_MENUS", "시스템 메뉴 관리")}
                              className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[var(--brand)] hover:underline cursor-pointer"
                            >
                              배치
                            </button>
                          </div>
                        )}
                      </td>

                      {/* 정렬 순서 */}
                      <td className="px-2 py-1 text-center font-mono font-bold text-[var(--muted)]">
                        {prog.sortOrder}
                      </td>

                      {/* 관리 버튼 */}
                      <td className="px-2.5 py-1 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-0.5">
                          <button
                            onClick={() => openEditModal(prog)}
                            className="p-0.5 text-[var(--muted)] hover:text-[var(--brand)] rounded hover:bg-[var(--line)] transition-colors cursor-pointer"
                            title="프로그램 정보 수정"
                          >
                            <Edit2 className="size-3.5" />
                          </button>
                          <button
                            onClick={() => handleDelete(prog)}
                            className="p-0.5 text-[var(--muted)] hover:text-red-500 rounded hover:bg-red-500/10 transition-colors cursor-pointer"
                            title="프로그램 삭제"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* 프로그램 등록 / 수정 모달 */}
      {modalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-2">
                <AppWindow className="size-5 text-[var(--brand)]" />
                <h3 className="font-bold text-base text-[var(--foreground)]">
                  {modalMode === "CREATE" ? "신규 프로그램 등록" : "프로그램 정보 수정"}
                </h3>
              </div>
              <button
                onClick={() => setModalMode(null)}
                className="text-[var(--muted)] hover:text-[var(--foreground)] p-1 rounded"
              >
                <X className="size-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProgram} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[var(--foreground)] mb-1">
                    프로그램 코드 <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value.toUpperCase())}
                    placeholder="예: PRG_SALES_001"
                    className="w-full h-9 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] px-3 font-mono text-xs focus:outline-none focus:border-[var(--brand)]"
                  />
                  <p className="mt-1 text-[10px] text-[var(--muted)]">영문 대문자, 숫자, &apos;_&apos; 권장</p>
                </div>

                <div>
                  <label className="block font-bold text-[var(--foreground)] mb-1">
                    프로그램명 (화면명) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="예: 영업 실적 현황"
                    className="w-full h-9 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] px-3 text-xs focus:outline-none focus:border-[var(--brand)]"
                  />
                  <p className="mt-1 text-[10px] text-[var(--muted)]">사용자 화면에 표시될 명칭</p>
                </div>
              </div>

              {/* 업무 구분 (Category / Module) 선택 - 시스템 정의 코드(1001: 업무구분) 연동 */}
              <div className={formCategory === "custom" ? "grid grid-cols-2 gap-3" : ""}>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-bold text-[var(--foreground)]">
                      업무 구분 (모듈) <span className="text-red-500">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setModalMode(null);
                        navigateAdminTab("/admin/system-codes", "ADM_SYS_CODES", "시스템 정의 코드");
                      }}
                      className="text-[10px] font-bold text-[var(--brand)] hover:underline cursor-pointer"
                    >
                      시스템 정의 코드(1001)에서 편집 →
                    </button>
                  </div>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full h-9 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] px-3 text-xs font-semibold focus:outline-none focus:border-[var(--brand)]"
                  >
                    {categories.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                    <option value="custom">+ 기타 직접 입력</option>
                  </select>
                  <p className="mt-1 text-[10px] text-[var(--muted)]">
                    시스템 정의 코드(대분류 1001: 업무구분)의 소분류 항목이 자동 반영됩니다.
                  </p>
                </div>

                {formCategory === "custom" && (
                  <div>
                    <label className="block font-bold text-[var(--foreground)] mb-1">
                      직접 입력할 구분 코드 <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={formCustomCategory}
                      onChange={(e) => setFormCustomCategory(e.target.value.toLowerCase())}
                      placeholder="예: qc, logistics"
                      className="w-full h-9 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] px-3 text-xs focus:outline-none focus:border-[var(--brand)]"
                    />
                    <p className="mt-1 text-[10px] text-[var(--muted)]">영문 소문자 권장</p>
                  </div>
                )}
              </div>

              {/* 🛠️ 모듈별 프론트엔드/백엔드 표준 폴더 & 파일 경로 가이드 */}
              <div className="rounded-xl border border-[var(--brand)]/30 bg-[var(--brand)]/5 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 font-bold text-xs text-[var(--foreground)]">
                    <FolderCode className="size-4 text-[var(--brand)]" />
                    <span>멀티 개발자 협업 표준 경로 ({activeModuleInfo.name} 모듈: <span className="font-mono text-[var(--brand)]">{activeModuleInfo.key}</span>)</span>
                  </div>
                  <span className="text-[10px] text-[var(--muted)]">영문 모듈명 기준 자동 분류</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px]">
                  {/* 프론트엔드 경로 */}
                  <div className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-2.5 space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-bold text-blue-600 dark:text-blue-400">
                      <span className="flex items-center gap-1">
                        <FileCode className="size-3" /> 프론트엔드 (UI 컴포넌트)
                      </span>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(suggestedPaths.frontendFile, "fe")}
                        className="inline-flex items-center gap-1 text-[var(--muted)] hover:text-[var(--foreground)] font-normal cursor-pointer text-[10px]"
                      >
                        {copiedField === "fe" ? <Check className="size-3 text-emerald-500" /> : <Copy className="size-3" />}
                        {copiedField === "fe" ? "복사됨" : "경로 복사"}
                      </button>
                    </div>
                    <div className="font-mono text-[11px] text-[var(--foreground)] break-all bg-[var(--surface-soft)] p-1.5 rounded">
                      {suggestedPaths.frontendFile}
                    </div>
                    <p className="text-[10px] text-[var(--muted)]">컴포넌트명: <span className="font-mono font-semibold">{suggestedPaths.frontendComponent}</span></p>
                  </div>

                  {/* 백엔드 경로 */}
                  <div className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-2.5 space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                      <span className="flex items-center gap-1">
                        <Sparkles className="size-3" /> 백엔드 (Server Action)
                      </span>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(suggestedPaths.backendFile, "be")}
                        className="inline-flex items-center gap-1 text-[var(--muted)] hover:text-[var(--foreground)] font-normal cursor-pointer text-[10px]"
                      >
                        {copiedField === "be" ? <Check className="size-3 text-emerald-500" /> : <Copy className="size-3" />}
                        {copiedField === "be" ? "복사됨" : "경로 복사"}
                      </button>
                    </div>
                    <div className="font-mono text-[11px] text-[var(--foreground)] break-all bg-[var(--surface-soft)] p-1.5 rounded">
                      {suggestedPaths.backendFile}
                    </div>
                    <p className="text-[10px] text-[var(--muted)]">함수: DB 쿼리 및 ERP 프로시저 호출</p>
                  </div>
                </div>

                {/* 권장 URL 및 적용 버튼 */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--line)]/50 text-[11px]">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-bold text-[var(--muted)]">표준 라우트 URL:</span>
                    <code className="px-1.5 py-0.5 rounded bg-[var(--surface-soft)] font-mono text-[11px] text-[var(--brand)] font-bold">
                      {suggestedPaths.recommendedUrl}
                    </code>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setFormPath(suggestedPaths.recommendedUrl)}
                      className="px-2 py-1 rounded bg-[var(--brand)]/15 hover:bg-[var(--brand)]/25 text-[var(--brand)] font-bold text-[10px] transition-colors cursor-pointer"
                    >
                      위 URL 자동 적용
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const template = `// [${activeModuleInfo.name} 모듈] ${formName || "새 프로그램"}\n// 프론트엔드: ${suggestedPaths.frontendFile}\n// 백엔드: ${suggestedPaths.backendFile}\n\n// 1. Server Action (${suggestedPaths.backendFile})\n"use server";\nimport { getSessionPrisma } from "@/lib/db";\n\nexport async function fetch${suggestedPaths.frontendComponent}Data() {\n  const db = await getSessionPrisma();\n  // TODO: ERP 연동 프로시저 or 테이블 쿼리 구현\n  return { success: true, data: [] };\n}\n\n// 2. Component (${suggestedPaths.frontendFile})\n"use client";\nimport { useState, useEffect } from "react";\n\nexport function ${suggestedPaths.frontendComponent}() {\n  return (\n    <div className="p-4 space-y-4">\n      <h2 className="text-xl font-bold">${formName || "화면명"}</h2>\n      <p className="text-sm text-gray-500">${activeModuleInfo.name} (${activeModuleInfo.key}) 모듈 화면입니다.</p>\n    </div>\n  );\n}\n`;
                        copyToClipboard(template, "template");
                      }}
                      className="px-2 py-1 rounded border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-soft)] text-[var(--foreground)] font-bold text-[10px] transition-colors cursor-pointer flex items-center gap-1"
                    >
                      {copiedField === "template" ? <Check className="size-3 text-emerald-500" /> : <Copy className="size-3" />}
                      {copiedField === "template" ? "템플릿 복사됨" : "기본 코드 템플릿 복사"}
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[var(--foreground)] mb-1">
                    실행 URL 경로 (선택)
                  </label>
                  <input
                    type="text"
                    value={formPath}
                    onChange={(e) => setFormPath(e.target.value)}
                    placeholder="/user-dashboard/..."
                    className="w-full h-9 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] px-3 font-mono text-xs focus:outline-none focus:border-[var(--brand)]"
                  />
                  <p className="mt-1 text-[10px] text-[var(--muted)]">실제 라우팅될 Next.js 페이지 경로</p>
                </div>

                <div>
                  <label className="block font-bold text-[var(--foreground)] mb-1">정렬 순서</label>
                  <input
                    type="number"
                    value={formSortOrder}
                    onChange={(e) => setFormSortOrder(Number(e.target.value))}
                    className="w-full h-9 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] px-3 font-mono text-xs focus:outline-none focus:border-[var(--brand)]"
                  />
                  <p className="mt-1 text-[10px] text-[var(--muted)]">숫자가 작을수록 상단에 노출</p>
                </div>
              </div>

              {/* 프리셋 아이콘 선택 */}
              <div>
                <label className="block font-bold text-[var(--foreground)] mb-1.5">대표 아이콘 선택</label>
                <div className="grid grid-cols-5 gap-1.5">
                  {PRESET_ICONS.map((p) => {
                    const IconComp = p.icon;
                    const isSelected = formIcon === p.name;
                    return (
                      <button
                        key={p.name}
                        type="button"
                        onClick={() => setFormIcon(isSelected ? "" : p.name)}
                        className={`flex flex-col items-center gap-1 p-2 rounded-lg border text-[10px] transition-all cursor-pointer ${
                          isSelected
                            ? "border-[var(--brand)] bg-[var(--brand)]/10 text-[var(--brand)] font-bold shadow-sm"
                            : "border-[var(--line)] bg-[var(--surface-soft)] text-[var(--muted)] hover:text-[var(--foreground)] hover:border-[var(--muted)]"
                        }`}
                      >
                        <IconComp className="size-4" />
                        <span className="truncate w-full text-center">{p.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 피드백 메시지 */}
              {formError && (
                <div className="rounded-lg bg-red-500/10 border border-red-500/20 p-2.5 text-xs font-semibold text-red-500 flex items-center gap-2">
                  <AlertCircle className="size-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}
              {formSuccess && (
                <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/20 p-2.5 text-xs font-semibold text-emerald-500 flex items-center gap-2">
                  <CheckCircle2 className="size-4 shrink-0" />
                  <span>{formSuccess}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--line)]">
                <button
                  type="button"
                  onClick={() => setModalMode(null)}
                  className="h-9 px-4 rounded-lg border border-[var(--line)] text-xs font-bold text-[var(--muted)] hover:bg-[var(--surface-soft)] cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="submit"
                  className="h-9 px-5 rounded-lg bg-[var(--brand)] hover:bg-[var(--brand-strong)] text-white text-xs font-bold shadow-sm flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="size-3.5" />
                  {modalMode === "CREATE" ? "프로그램 등록 완료" : "변경사항 저장"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
