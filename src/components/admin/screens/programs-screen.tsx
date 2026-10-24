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
  Sparkles
} from "lucide-react";
import { fetchProgramsScreenData } from "@/app/actions/admin-screens";
import { createProgram, updateProgram, deleteProgram, type ProgramItem } from "@/app/actions/admin-programs";
import { assignProgramToMenu } from "@/app/actions/admin-menus";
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
  { code: "cost", name: "원가", label: "원가 (cost)", badgeClass: "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30" },
  { code: "hr", name: "인사", label: "인사 (hr)", badgeClass: "bg-pink-500/10 text-pink-600 dark:text-pink-400 border-pink-500/30" },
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

export function ProgramsScreen({ refreshKey }: { refreshKey?: number }) {
  const router = useRouter();
  const [programs, setPrograms] = useState<ProgramItem[]>([]);
  const [mainMenus, setMainMenus] = useState<MainMenuOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();

  // 검색 및 필터
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ATTACHED" | "UNATTACHED">("ALL");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [parentFilter, setParentFilter] = useState<string>("ALL");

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
  const [formParentCode, setFormParentCode] = useState("");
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

  const activeCategory = formCategory === "custom" ? formCustomCategory : formCategory;
  const activeModuleInfo = useMemo(() => getModuleInfo(activeCategory), [activeCategory]);
  const suggestedPaths = useMemo(
    () => suggestModulePaths({ category: activeCategory, programCode: formCode, programName: formName }),
    [activeCategory, formCode, formName]
  );

  // 빠른 메뉴 배치 모달 상태
  const [quickAssignTarget, setQuickAssignTarget] = useState<ProgramItem | null>(null);
  const [quickParentCode, setQuickParentCode] = useState("");

  const loadData = () => {
    startTransition(async () => {
      try {
        const res = await fetchProgramsScreenData();
        setPrograms(res.programs);
        setMainMenus(res.mainMenus);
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
      if (parentFilter !== "ALL" && p.parentId !== parentFilter) return false;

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
  }, [programs, searchQuery, statusFilter, categoryFilter, parentFilter]);

  const openCreateModal = () => {
    setModalMode("CREATE");
    setEditingProgram(null);
    setFormCode("");
    setFormName("");
    setFormCategory("sale");
    setFormCustomCategory("");
    setFormPath("/user-dashboard/");
    setFormIcon("");
    setFormParentCode("");
    setFormSortOrder(programs.length + 1);
    setFormError(null);
    setFormSuccess(null);
  };

  const openEditModal = (prog: ProgramItem) => {
    setModalMode("EDIT");
    setEditingProgram(prog);
    setFormCode(prog.code);
    setFormName(prog.name);
    const existingCat = prog.category || "sale";
    const isPreset = PROGRAM_CATEGORIES.some((c) => c.code === existingCat.toLowerCase());
    if (isPreset) {
      setFormCategory(existingCat.toLowerCase());
      setFormCustomCategory("");
    } else {
      setFormCategory("custom");
      setFormCustomCategory(existingCat);
    }
    setFormPath(prog.path || "");
    setFormIcon(prog.icon || "");
    setFormParentCode(prog.parentId || "");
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
        parentCode: formParentCode || null,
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
        name: formName,
        category: finalCategory || null,
        path: formPath || null,
        icon: formIcon || null,
        parentCode: formParentCode || null,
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

  const handleQuickAssign = async () => {
    if (!quickAssignTarget || !quickParentCode) return;
    const res = await assignProgramToMenu({
      programId: quickAssignTarget.id,
      parentCode: quickParentCode,
      sortOrder: 99,
    });
    if (res.success) {
      setQuickAssignTarget(null);
      setQuickParentCode("");
      loadData();
    } else {
      alert(res.error || "메뉴 배치에 실패했습니다.");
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
    <div className="space-y-6">
      {/* 화면 헤더 및 빠른 전환 탭 */}
      <div className="flex flex-col gap-4 border-b border-[var(--line)] pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--brand)] bg-[var(--brand)]/10 px-2 py-0.5 rounded">
              System Management
            </span>
          </div>
          <h1 className="mt-1.5 text-2xl font-black text-[var(--foreground)] tracking-tight">
            프로그램 등록 관리
          </h1>
          <p className="mt-1 text-xs text-[var(--muted)]">
            화면(프로그램) 자체의 업무 도메인(영업 sale, 생산 product, 재무 finance 등)을 구분하여 관리합니다. 등록된 화면은 [메뉴 트리 구성] 화면에서 대메뉴 하위에 바로 배치할 수 있습니다.
          </p>
        </div>

        {/* 탭 네비게이션 & 주요 액션 */}
        <div className="flex flex-wrap items-center gap-2">
          {/* 상단 탭 전환기 */}
          <div className="inline-flex rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] p-0.5 text-xs font-semibold">
            <button
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--surface)] px-3 py-1.5 font-bold text-[var(--brand)] shadow-sm cursor-default"
            >
              <AppWindow className="size-3.5" />
              1. 프로그램 등록
            </button>
            <button
              onClick={() => {
                const trigger = document.querySelector('[data-menu-code="ADM_MENUS"]') as HTMLElement;
                if (trigger) trigger.click();
                else router.push("/admin/menus");
              }}
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[var(--muted)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
            >
              <FolderTree className="size-3.5" />
              2. 메뉴 트리 구성
            </button>
          </div>

          <button
            onClick={loadData}
            disabled={isPending}
            className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold rounded-lg border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-soft)] transition-colors cursor-pointer"
            title="새로고침"
          >
            <RefreshCw className={`size-3.5 ${isPending ? "animate-spin text-[var(--brand)]" : ""}`} />
            새로고침
          </button>

          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-bold rounded-lg bg-[var(--brand)] text-white hover:bg-[var(--brand-strong)] transition-colors shadow-sm cursor-pointer"
          >
            <Plus className="size-4" />
            신규 프로그램 등록
          </button>
        </div>
      </div>

      {/* 요약 통계 카드 */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--muted)]">전체 등록 프로그램</span>
            <AppWindow className="size-4 text-[var(--brand)]" />
          </div>
          <p className="mt-2 text-2xl font-black text-[var(--foreground)]">{stats.total}개</p>
          <p className="mt-1 text-[11px] text-[var(--muted)]">시스템 전체 화면 마스터</p>
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--muted)]">메뉴 트리 배치됨</span>
            <FolderTree className="size-4 text-emerald-500" />
          </div>
          <p className="mt-2 text-2xl font-black text-emerald-600 dark:text-emerald-400">{stats.attached}개</p>
          <p className="mt-1 text-[11px] text-[var(--muted)]">사이드바/상단 메뉴에 노출</p>
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--muted)]">미배치 프로그램</span>
            <AlertCircle className="size-4 text-amber-500" />
          </div>
          <p className="mt-2 text-2xl font-black text-amber-600 dark:text-amber-400">{stats.unattached}개</p>
          <p className="mt-1 text-[11px] text-[var(--muted)]">메뉴 트리에 미연결 상태</p>
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--muted)]">URL 경로 매핑률</span>
            <CheckCircle2 className="size-4 text-[var(--brand)]" />
          </div>
          <p className="mt-2 text-2xl font-black text-[var(--foreground)]">
            {stats.total > 0 ? Math.round((stats.withPath / stats.total) * 100) : 0}%
          </p>
          <p className="mt-1 text-[11px] text-[var(--muted)]">{stats.withPath}개 화면 경로 연결됨</p>
        </div>
      </div>

      {/* 검색 및 필터 바 */}
      <div className="flex flex-col gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="absolute left-3 top-2.5 size-4 text-[var(--muted)]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="프로그램명, 코드, 업무구분(sale, product 등), URL 검색..."
            className="w-full h-9 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] pl-9 pr-3 text-xs text-[var(--foreground)] placeholder-[var(--muted)] focus:outline-none focus:border-[var(--brand)]"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute right-2.5 top-2.5 text-[var(--muted)] hover:text-[var(--foreground)]"
            >
              <X className="size-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* 상태 필터 */}
          <div className="flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] p-0.5 text-xs">
            <button
              onClick={() => setStatusFilter("ALL")}
              className={`rounded-md px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                statusFilter === "ALL"
                  ? "bg-[var(--surface)] text-[var(--brand)] shadow-sm font-bold"
                  : "text-[var(--muted)] hover:text-[var(--foreground)]"
              }`}
            >
              전체 ({programs.length})
            </button>
            <button
              onClick={() => setStatusFilter("ATTACHED")}
              className={`rounded-md px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                statusFilter === "ATTACHED"
                  ? "bg-[var(--surface)] text-emerald-600 dark:text-emerald-400 shadow-sm font-bold"
                  : "text-[var(--muted)] hover:text-[var(--foreground)]"
              }`}
            >
              배치됨 ({stats.attached})
            </button>
            <button
              onClick={() => setStatusFilter("UNATTACHED")}
              className={`rounded-md px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                statusFilter === "UNATTACHED"
                  ? "bg-[var(--surface)] text-amber-600 dark:text-amber-400 shadow-sm font-bold"
                  : "text-[var(--muted)] hover:text-[var(--foreground)]"
              }`}
            >
              미배치 ({stats.unattached})
            </button>
          </div>

          {/* 프로그램 업무 구분 (Category / Module) 필터 */}
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-8 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] px-2.5 text-xs text-[var(--foreground)] focus:outline-none focus:border-[var(--brand)] font-semibold"
          >
            <option value="ALL">전체 업무 구분 (Module)</option>
            {PROGRAM_CATEGORIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.label}
              </option>
            ))}
          </select>

          {/* 소속 대메뉴 필터 */}
          <select
            value={parentFilter}
            onChange={(e) => setParentFilter(e.target.value)}
            className="h-8 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] px-2.5 text-xs text-[var(--foreground)] focus:outline-none focus:border-[var(--brand)]"
          >
            <option value="ALL">전체 대메뉴 소속</option>
            {mainMenus.map((m) => (
              <option key={m.id} value={m.code}>
                {m.name} ({m.code})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 모듈(업무구분)별 빠른 필터 칩 바 */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
        <span className="text-[11px] font-bold text-[var(--muted)] shrink-0 mr-1">모듈별 바로가기:</span>
        <button
          onClick={() => setCategoryFilter("ALL")}
          className={`px-2.5 py-1 rounded-lg font-bold transition-all text-[11px] shrink-0 cursor-pointer ${
            categoryFilter === "ALL"
              ? "bg-[var(--brand)] text-white shadow-sm"
              : "border border-[var(--line)] bg-[var(--surface-soft)] text-[var(--muted)] hover:text-[var(--foreground)]"
          }`}
        >
          전체 ({programs.length})
        </button>
        {PROGRAM_CATEGORIES.map((cat) => {
          const count = programs.filter(
            (p) => p.category?.toLowerCase() === cat.code.toLowerCase()
          ).length;
          const isSelected = categoryFilter.toLowerCase() === cat.code.toLowerCase();
          return (
            <button
              key={cat.code}
              onClick={() => setCategoryFilter(isSelected ? "ALL" : cat.code)}
              className={`px-2.5 py-1 rounded-lg font-bold transition-all text-[11px] shrink-0 flex items-center gap-1 cursor-pointer border ${
                isSelected
                  ? `${cat.badgeClass} ring-2 ring-offset-1 ring-current shadow-sm font-extrabold`
                  : "border-[var(--line)] bg-[var(--surface-soft)] text-[var(--muted)] hover:text-[var(--foreground)]"
              }`}
            >
              <span>{cat.name}</span>
              <span className="font-mono text-[10px] opacity-75">({cat.code})</span>
              <span className="ml-0.5 px-1.5 py-0.2 rounded-full text-[9px] bg-black/10 dark:bg-white/10 font-mono">
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* 프로그램 목록 데이터 테이블 */}
      <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden shadow-sm">
        <div className="border-b border-[var(--line)] px-5 py-3.5 flex items-center justify-between bg-[var(--surface-soft)]/50">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-[var(--foreground)]">등록된 프로그램 목록</h2>
            <span className="rounded-full bg-[var(--brand)]/10 px-2 py-0.5 text-[11px] font-bold text-[var(--brand)]">
              {filteredPrograms.length}개
            </span>
          </div>
          <span className="text-xs text-[var(--muted)]">
            * 프로그램 자체의 업무 구분(영업, 생산, 재무 등)과 메뉴 트리의 노출 위치는 독립적으로 관리됩니다.
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[880px] border-collapse text-left text-xs">
            <thead className="border-b border-[var(--line)] bg-[var(--surface-soft)] text-[var(--muted)]">
              <tr>
                <th className="px-4 py-3 font-semibold w-12 text-center">번호</th>
                <th className="px-4 py-3 font-semibold w-28">업무 구분</th>
                <th className="px-4 py-3 font-semibold">프로그램명 (화면명)</th>
                <th className="px-4 py-3 font-semibold">프로그램 코드</th>
                <th className="px-4 py-3 font-semibold">개발 표준 폴더 (FE / BE)</th>
                <th className="px-4 py-3 font-semibold">실행 URL 경로</th>
                <th className="px-4 py-3 font-semibold">메뉴 트리 소속</th>
                <th className="px-4 py-3 font-semibold text-center w-20">순서</th>
                <th className="px-4 py-3 font-semibold text-right w-28">관리</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {filteredPrograms.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center text-[var(--muted)]">
                    <AppWindow className="size-8 mx-auto mb-2 opacity-40" />
                    <p className="font-semibold text-sm">일치하는 프로그램이 없습니다.</p>
                    <p className="text-xs mt-1">검색어를 변경하거나 우측 상단에서 새 프로그램을 등록해 보세요.</p>
                  </td>
                </tr>
              ) : (
                filteredPrograms.map((prog, idx) => {
                  const catInfo = getCategoryInfo(prog.category);
                  const modKey = (prog.category || "common").toLowerCase();
                  return (
                    <tr
                      key={prog.id}
                      className="hover:bg-[var(--surface-soft)]/70 transition-colors group"
                    >
                      <td className="px-4 py-3 text-center font-mono text-[var(--muted)]">
                        {idx + 1}
                      </td>

                      {/* 업무 구분 (Category / Module) */}
                      <td className="px-4 py-3">
                        {catInfo ? (
                          <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold ${catInfo.badgeClass}`}>
                            {catInfo.name} ({catInfo.code})
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-md border border-gray-400/20 bg-gray-400/10 px-2 py-0.5 text-[10px] text-[var(--muted)]">
                            미지정
                          </span>
                        )}
                      </td>

                      {/* 프로그램명 & 아이콘 */}
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] text-[var(--brand)]">
                            <AppWindow className="size-3.5" />
                          </div>
                          <div className="flex flex-col min-w-0">
                            <span className="font-bold text-sm text-[var(--foreground)] truncate">
                              {prog.name}
                            </span>
                            {prog.icon && (
                              <span className="text-[10px] text-[var(--brand)] font-medium">
                                Icon: {prog.icon}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* 프로그램 코드 */}
                      <td className="px-4 py-3 font-mono">
                        <span className="inline-flex items-center rounded-md border border-[var(--line)] bg-[var(--surface-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--foreground)]">
                          {prog.code}
                        </span>
                      </td>

                      {/* 개발 표준 폴더 (FE / BE) */}
                      <td className="px-4 py-3">
                        <div className="flex flex-col gap-1 text-[11px] font-mono">
                          <div className="flex items-center gap-1.5 text-blue-600 dark:text-blue-400">
                            <span className="font-bold text-[9px] px-1 rounded bg-blue-500/10 border border-blue-500/20">FE</span>
                            <span className="truncate max-w-[170px]" title={`src/components/erp/screens/${modKey}/`}>
                              screens/{modKey}/
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                            <span className="font-bold text-[9px] px-1 rounded bg-emerald-500/10 border border-emerald-500/20">BE</span>
                            <span className="truncate max-w-[170px]" title={`src/app/actions/${modKey}/`}>
                              actions/{modKey}/
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* 실행 URL 경로 */}
                      <td className="px-4 py-3">
                        {prog.path ? (
                          <div className="flex items-center gap-1.5 text-[var(--muted)] hover:text-[var(--brand)] transition-colors">
                            <span className="font-mono text-xs truncate max-w-[200px]">{prog.path}</span>
                          </div>
                        ) : (
                          <span className="text-xs text-[var(--muted)] italic">미지정</span>
                        )}
                      </td>

                      {/* 메뉴 트리 소속 */}
                      <td className="px-4 py-3">
                        {prog.parentId ? (
                          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                            <FolderTree className="size-3" />
                            <span>{prog.parentName || prog.parentId}</span>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                              미배치(독립)
                            </span>
                            <button
                              onClick={() => {
                                setQuickAssignTarget(prog);
                                setQuickParentCode(mainMenus[0]?.code || "");
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--brand)] hover:underline cursor-pointer"
                            >
                              <ArrowRight className="size-3" />
                              메뉴에 배치
                            </button>
                          </div>
                        )}
                      </td>

                      {/* 정렬 순서 */}
                      <td className="px-4 py-3 text-center font-mono font-bold text-[var(--muted)]">
                        {prog.sortOrder}
                      </td>

                      {/* 관리 버튼 */}
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => openEditModal(prog)}
                            className="p-1.5 text-[var(--muted)] hover:text-[var(--brand)] rounded hover:bg-[var(--line)] transition-colors cursor-pointer"
                            title="프로그램 정보 수정"
                          >
                            <Edit2 className="size-3.5" />
                          </button>
                          <button
                            onClick={() => handleDelete(prog)}
                            className="p-1.5 text-[var(--muted)] hover:text-red-500 rounded hover:bg-red-500/10 transition-colors cursor-pointer"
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
                    disabled={modalMode === "EDIT"}
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value.toUpperCase())}
                    placeholder="예: PRG_SALES_001"
                    className="w-full h-9 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] px-3 font-mono text-xs focus:outline-none focus:border-[var(--brand)] disabled:opacity-50"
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

              {/* 업무 구분 (Category / Module) 선택 */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[var(--foreground)] mb-1">
                    업무 구분 (모듈) <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full h-9 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] px-3 text-xs font-semibold focus:outline-none focus:border-[var(--brand)]"
                  >
                    {PROGRAM_CATEGORIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                    <option value="custom">+ 기타 직접 입력</option>
                  </select>
                  <p className="mt-1 text-[10px] text-[var(--muted)]">프로그램 자체의 업무 도메인 분류</p>
                </div>

                {formCategory === "custom" ? (
                  <div>
                    <label className="block font-bold text-[var(--foreground)] mb-1">
                      직접 입력할 구분 코드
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
                ) : (
                  <div>
                    <label className="block font-bold text-[var(--foreground)] mb-1">
                      소속 대메뉴 (메뉴 트리 즉시 배치)
                    </label>
                    <select
                      value={formParentCode}
                      onChange={(e) => setFormParentCode(e.target.value)}
                      className="w-full h-9 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] px-3 text-xs focus:outline-none focus:border-[var(--brand)]"
                    >
                      <option value="">미배치 (독립 프로그램으로 등록)</option>
                      {mainMenus.map((m) => (
                        <option key={m.id} value={m.code}>
                          {m.name} ({m.code})
                        </option>
                      ))}
                    </select>
                    <p className="mt-1 text-[10px] text-[var(--muted)]">메뉴 트리 즉시 배치 여부</p>
                  </div>
                )}
              </div>

              {formCategory === "custom" && (
                <div>
                  <label className="block font-bold text-[var(--foreground)] mb-1">
                    소속 대메뉴 (메뉴 트리 즉시 배치)
                  </label>
                  <select
                    value={formParentCode}
                    onChange={(e) => setFormParentCode(e.target.value)}
                    className="w-full h-9 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] px-3 text-xs focus:outline-none focus:border-[var(--brand)]"
                  >
                    <option value="">미배치 (독립 프로그램으로 등록)</option>
                    {mainMenus.map((m) => (
                      <option key={m.id} value={m.code}>
                        {m.name} ({m.code})
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[10px] text-[var(--muted)]">지정 시 대메뉴 하위에 자동 추가됨</p>
                </div>
              )}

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

      {/* 미배치 프로그램 1클릭 메뉴 배치 모달 */}
      {quickAssignTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-sm rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <h3 className="font-bold text-sm text-[var(--foreground)]">메뉴 트리에 프로그램 배치</h3>
              <button
                onClick={() => setQuickAssignTarget(null)}
                className="text-[var(--muted)] hover:text-[var(--foreground)]"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="rounded-lg bg-[var(--surface-soft)] p-3 border border-[var(--line)]">
                <p className="text-[11px] text-[var(--muted)]">선택된 프로그램</p>
                <p className="font-bold text-sm text-[var(--foreground)] mt-0.5">{quickAssignTarget.name}</p>
                <div className="flex items-center gap-2 mt-1">
                  <span className="font-mono text-[10px] text-[var(--muted)]">{quickAssignTarget.code}</span>
                  {quickAssignTarget.category && (
                    <span className="rounded bg-blue-500/10 text-blue-600 px-1.5 py-0.2 text-[9px] font-bold">
                      {quickAssignTarget.category}
                    </span>
                  )}
                </div>
              </div>

              <div>
                <label className="block font-bold text-[var(--foreground)] mb-1">
                  배치할 상위 대메뉴 선택
                </label>
                <select
                  value={quickParentCode}
                  onChange={(e) => setQuickParentCode(e.target.value)}
                  className="w-full h-9 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] px-3 text-xs font-semibold focus:outline-none focus:border-[var(--brand)]"
                >
                  {mainMenus.map((m) => (
                    <option key={m.id} value={m.code}>
                      {m.name} ({m.code})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--line)]">
              <button
                onClick={() => setQuickAssignTarget(null)}
                className="h-8 px-3 rounded-lg border border-[var(--line)] text-xs text-[var(--muted)] hover:bg-[var(--surface-soft)] cursor-pointer"
              >
                취소
              </button>
              <button
                onClick={handleQuickAssign}
                className="h-8 px-4 rounded-lg bg-[var(--brand)] hover:bg-[var(--brand-strong)] text-white text-xs font-bold shadow-sm cursor-pointer"
              >
                메뉴 트리에 추가
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
