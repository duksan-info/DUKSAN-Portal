"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import {
  ShieldCheck,
  Search,
  RefreshCw,
  Database,
  CheckCircle2,
  Clock,
  FileText,
  History,
  Plus,
  ExternalLink,
  X,
  Users,
  Laptop,
  ArrowRight,
  AlertTriangle,
} from "lucide-react";
import {
  getItDashboardOverview,
  searchItGlobal,
  getItChangeLogs,
  addManualItChangeLog,
  type ItDashboardOverviewDto,
  type ItGlobalSearchHit,
} from "@/app/actions/it/it-actions";
import { IT_STATUS_STYLE, type ItChangeLogDto } from "@/lib/it-asset-config";
import { ItDocViewerModal } from "./it-doc-viewer-modal";
import { useItGridLayout, type ItGridColumnDef } from "./use-it-grid-layout";
import {
  ItGridLayoutControls,
  ItResizableTh,
  ItRowResizeHandle,
  ItFilterBanner,
  ItCornerMenuTh,
  ItRowNumberTd,
} from "./it-grid-layout-controls";
import {
  SHEET_AUDIT_COLUMN_DEFS,
  getAuditCellDisplayValue,
  useSheetFilter,
} from "@/components/ui/sheet-layout";

const SEARCH_COLUMNS: ItGridColumnDef[] = [
  { id: "sheetLabel", label: "구분(대장)", defaultWidth: 130, minWidth: 90 },
  { id: "id", label: "ID", defaultWidth: 110, minWidth: 80 },
  { id: "primaryKey", label: "핵심 식별자", defaultWidth: 180, minWidth: 100 },
  { id: "title", label: "제목 / 내용", defaultWidth: 380, minWidth: 160 },
  { id: "status", label: "상태", defaultWidth: 96, minWidth: 76 },
  ...SHEET_AUDIT_COLUMN_DEFS,
];

const CHANGELOG_COLUMNS: ItGridColumnDef[] = [
  { id: "isAuto", label: "구분", defaultWidth: 72, minWidth: 60 },
  { id: "createdAt", label: "변경일시", defaultWidth: 155, minWidth: 110 },
  { id: "targetSheet", label: "대상 대장", defaultWidth: 120, minWidth: 85 },
  { id: "targetId", label: "관리ID / 문서ID", defaultWidth: 130, minWidth: 95 },
  { id: "fieldName", label: "변경항목", defaultWidth: 130, minWidth: 85 },
  { id: "beforeValue", label: "변경 전", defaultWidth: 190, minWidth: 90 },
  { id: "afterValue", label: "변경 후", defaultWidth: 220, minWidth: 100 },
  { id: "changedBy", label: "변경자", defaultWidth: 96, minWidth: 70 },
  { id: "reason", label: "사유", defaultWidth: 190, minWidth: 90 },
  ...SHEET_AUDIT_COLUMN_DEFS,
];

type It0001ScreenProps = {
  onOpenScreen?: (code: string, title: string, path?: string | null) => void;
};

const PROGRAM_TITLE_MAP: Record<string, { title: string; path: string }> = {
  IT_0002: { title: "IP · 서버 · 내선 통합 관리", path: "/user-dashboard/it/it-0002" },
  IT_0003: { title: "SW 라이선스 · 구매 · 계정 관리", path: "/user-dashboard/it/it-0003" },
  IT_0004: { title: "IT 장비 · PC · 프린터 · 모바일 관리", path: "/user-dashboard/it/it-0004" },
  IT_0005: { title: "IT 문서 · 매뉴얼 · 계약 · 자료실", path: "/user-dashboard/it/it-0005" },
};

export function It0001Screen({ onOpenScreen }: It0001ScreenProps) {
  const [data, setData] = useState<ItDashboardOverviewDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"OVERVIEW" | "SEARCH" | "CHANGELOG">("OVERVIEW");

  // Global search
  const [searchQuery, setSearchQuery] = useState("");
  const [searchHits, setSearchHits] = useState<ItGlobalSearchHit[]>([]);
  const [searching, setSearching] = useState(false);

  // Full change log
  const [logs, setLogs] = useState<ItChangeLogDto[]>([]);
  const [logSheetFilter, setLogSheetFilter] = useState("");
  const [logQuery, setLogQuery] = useState("");
  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [manualForm, setManualForm] = useState({
    targetSheet: "공인IP_서버",
    targetId: "",
    fieldName: "",
    beforeValue: "",
    afterValue: "",
    reason: "",
  });
  const [isPending, startTransition] = useTransition();

  // Document viewer
  const [viewerDocId, setViewerDocId] = useState<string | null>(null);
  const searchGridLayout = useItGridLayout("global_search", SEARCH_COLUMNS, 42);
  const logGridLayout = useItGridLayout("changelog", CHANGELOG_COLUMNS, 34);

  const searchColIds = useMemo(() => SEARCH_COLUMNS.map((c) => c.id), []);
  const searchFilter = useSheetFilter<ItGlobalSearchHit>({
    items: searchHits,
    columnIds: searchColIds,
    getCellValue: (h, colId) => {
      if (colId === "sheetLabel") return h.sheetLabel;
      if (colId === "id") return h.id;
      if (colId === "primaryKey") return h.primaryKey;
      if (colId === "title") return [h.title, h.snippet || ""].filter(Boolean).join(" ");
      if (colId === "status") return h.status;
      const audit = getAuditCellDisplayValue(colId, h);
      return audit ? audit.text : "";
    },
  });

  const logColIds = useMemo(() => CHANGELOG_COLUMNS.map((c) => c.id), []);
  const logFilter = useSheetFilter<ItChangeLogDto>({
    items: logs,
    columnIds: logColIds,
    getCellValue: (c, colId) => {
      if (colId === "isAuto") return c.isAuto ? "자동" : "수동";
      if (colId === "createdAt") return c.createdAt || c.changedDate;
      if (colId === "targetSheet") return c.targetSheet;
      if (colId === "targetId") return c.targetId;
      if (colId === "fieldName") return c.fieldName;
      if (colId === "beforeValue") return c.beforeValue || "";
      if (colId === "afterValue") return c.afterValue || "";
      if (colId === "changedBy") return c.changedBy;
      if (colId === "reason") return c.reason || "";
      const audit = getAuditCellDisplayValue(colId, {
        createdAt: c.createdAt || c.changedDate,
        createdBy: c.changedBy,
        updatedAt: c.createdAt || c.changedDate,
        updatedBy: c.changedBy,
      });
      return audit ? audit.text : "";
    },
  });

  const loadOverview = () => {
    setLoading(true);
    setError(null);
    getItDashboardOverview()
      .then((res) => {
        setData(res);
        setLogs(res.recentChanges);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "IT 현황 조회 실패");
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const handleGlobalSearch = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!searchQuery.trim()) {
      setSearchHits([]);
      return;
    }
    setActiveTab("SEARCH");
    setSearching(true);
    searchItGlobal(searchQuery)
      .then(setSearchHits)
      .catch((err) => alert(err instanceof Error ? err.message : "검색 실패"))
      .finally(() => setSearching(false));
  };

  const loadLogs = (sheet = logSheetFilter, q = logQuery) => {
    startTransition(async () => {
      const res = await getItChangeLogs(sheet, q);
      setLogs(res);
    });
  };

  const handleAddManualLog = () => {
    if (!manualForm.targetId.trim() || !manualForm.fieldName.trim()) {
      alert("관리ID/문서ID와 변경항목은 필수입니다.");
      return;
    }
    startTransition(async () => {
      const res = await addManualItChangeLog(manualForm);
      if (res.success) {
        setIsManualModalOpen(false);
        setManualForm({
          targetSheet: "공인IP_서버",
          targetId: "",
          fieldName: "",
          beforeValue: "",
          afterValue: "",
          reason: "",
        });
        loadOverview();
        loadLogs();
      } else {
        alert(res.error || "등록 실패");
      }
    });
  };

  const openProgram = (programCode: string) => {
    const info = PROGRAM_TITLE_MAP[programCode];
    if (info && onOpenScreen) {
      onOpenScreen(programCode, info.title, info.path);
    }
  };

  if (error) {
    return (
      <div className="h-full flex items-center justify-center p-6 bg-slate-50">
        <div className="bg-white border border-rose-200 rounded-xl p-6 max-w-md text-center space-y-3 shadow-sm">
          <AlertTriangle className="size-8 text-rose-500 mx-auto" />
          <h3 className="text-sm font-bold text-slate-900">IT팀 전용 접근 제한</h3>
          <p className="text-xs text-slate-600 leading-relaxed">{error}</p>
        </div>
      </div>
    );
  }

  const confirmedRate =
    data && data.totalItems > 0
      ? Math.round((data.totalConfirmed / data.totalItems) * 100)
      : 0;

  return (
    <div className="h-full flex flex-col bg-slate-50 overflow-hidden">
      {/* Header */}
      <div className="px-4 md:px-6 py-3.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-bold">
              <ShieldCheck className="size-3.5" /> IT팀 전용 (GRP_IT)
            </span>
            <h1 className="text-base md:text-lg font-bold text-slate-900">
              IT 통합 현황 및 변경이력
            </h1>
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            덕산 문서 관리용 통합본(15개 시트) + 전체 문서 원문(60건) 통합 관리 센터
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={handleGlobalSearch} className="relative flex items-center">
            <Search className="size-3.5 text-slate-400 absolute left-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="전체 1,380건 통합검색 (IP, 사원, 키, 문서...)"
              className="pl-8 pr-16 py-1.5 text-xs border border-slate-300 rounded-lg w-64 md:w-80 focus:outline-none focus:border-indigo-500"
            />
            <button
              type="submit"
              className="absolute right-1 px-2.5 py-1 rounded-md bg-indigo-600 text-white text-[11px] font-semibold hover:bg-indigo-700 cursor-pointer"
            >
              검색
            </button>
          </form>
          <button
            onClick={loadOverview}
            disabled={loading}
            className="p-1.5 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50 cursor-pointer"
            title="새로고침"
          >
            <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="px-4 md:px-6 bg-white border-b border-slate-200 flex items-center gap-1">
        <button
          onClick={() => setActiveTab("OVERVIEW")}
          className={`px-3.5 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer ${activeTab === "OVERVIEW"
              ? "border-indigo-600 text-indigo-700"
              : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
        >
          통합 대시보드
        </button>
        <button
          onClick={() => setActiveTab("SEARCH")}
          className={`px-3.5 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer ${activeTab === "SEARCH"
              ? "border-indigo-600 text-indigo-700"
              : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
        >
          통합 검색 결과 {searchHits.length > 0 && `(${searchHits.length})`}
        </button>
        <button
          onClick={() => {
            setActiveTab("CHANGELOG");
            loadLogs();
          }}
          className={`px-3.5 py-2 text-xs font-bold border-b-2 transition-colors inline-flex items-center gap-1 cursor-pointer ${activeTab === "CHANGELOG"
              ? "border-indigo-600 text-indigo-700"
              : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
        >
          <History className="size-3.5" />
          변경이력 ({logs.length})
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 md:p-6">
        {loading || !data ? (
          <div className="py-16 text-center text-xs text-slate-500">
            IT 통합 현황을 불러오는 중입니다...
          </div>
        ) : activeTab === "OVERVIEW" ? (
          <div className="max-w-7xl mx-auto space-y-5">
            {/* Top KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
                <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                  <span>총 관리 항목</span>
                  <Database className="size-4 text-indigo-500" />
                </div>
                <div className="text-2xl font-extrabold text-slate-900">
                  {data.totalItems.toLocaleString()}
                  <span className="text-xs font-normal text-slate-500 ml-1">건</span>
                </div>
                <div className="text-[11px] text-slate-400 mt-1">14개 관리 대장 + 문서 통합</div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
                <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                  <span>실사 · 확인 완료율</span>
                  <CheckCircle2 className="size-4 text-emerald-500" />
                </div>
                <div className="text-2xl font-extrabold text-emerald-700">
                  {confirmedRate}%
                  <span className="text-xs font-normal text-slate-500 ml-1.5">
                    ({data.totalConfirmed.toLocaleString()}건)
                  </span>
                </div>
                <div className="w-full h-1.5 bg-slate-100 rounded-full mt-2 overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 rounded-full transition-all"
                    style={{ width: `${confirmedRate}%` }}
                  />
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
                <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                  <span>미확인 항목 (점검 대기)</span>
                  <Clock className="size-4 text-amber-500" />
                </div>
                <div className="text-2xl font-extrabold text-amber-700">
                  {data.totalUnconfirmed.toLocaleString()}
                  <span className="text-xs font-normal text-slate-500 ml-1">건</span>
                </div>
                <div className="text-[11px] text-slate-400 mt-1">각 대장에서 일괄 확인완료 가능</div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
                <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                  <span>IT팀 접근 허용 인원</span>
                  <Users className="size-4 text-purple-500" />
                </div>
                <div className="text-2xl font-extrabold text-slate-900">
                  {data.itMembers.length}
                  <span className="text-xs font-normal text-slate-500 ml-1">명</span>
                </div>
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {data.itMembers.map((m) => (
                    <span
                      key={m.userId}
                      className="px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 text-[10px] font-semibold"
                    >
                      {m.userName}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* 14 Managed Ledgers Grid */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    관리용 통합본 기준 14개 대장 현황
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    카드를 클릭하면 해당 관리 화면 탭이 바로 열립니다.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                {data.sheetStats.map((s) => {
                  const pct = s.total > 0 ? Math.round((s.confirmed / s.total) * 100) : 0;
                  return (
                    <button
                      key={s.sheetKey}
                      onClick={() => openProgram(s.programCode)}
                      className="text-left p-3 rounded-lg border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/30 transition-all group cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold text-slate-800 group-hover:text-indigo-700 truncate">
                          {s.sheetName}
                        </span>
                        <ArrowRight className="size-3.5 text-slate-300 group-hover:text-indigo-600 shrink-0" />
                      </div>
                      <div className="mt-1.5 flex items-baseline justify-between">
                        <span className="text-lg font-extrabold text-slate-900">{s.total}</span>
                        <span className="text-[10px] text-slate-500">
                          미확인 <strong className="text-amber-700">{s.unconfirmed}</strong>
                        </span>
                      </div>
                      <div className="w-full h-1 bg-slate-100 rounded-full mt-1.5 overflow-hidden">
                        <div
                          className="h-full bg-indigo-500 rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* PC SW Matrix & Document Categories */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <Laptop className="size-4 text-indigo-600" />
                    <h3 className="text-sm font-bold text-slate-900">
                      ASM PC 소프트웨어 설치 집계 ({data.pcSwSummary.totalPcs}대)
                    </h3>
                  </div>
                  <button
                    onClick={() => openProgram("IT_0004")}
                    className="text-[11px] font-semibold text-indigo-600 hover:underline cursor-pointer"
                  >
                    상세보기 →
                  </button>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {[
                    { label: "MS Office 2016", value: data.pcSwSummary.ms2016, cls: "bg-blue-50 text-blue-700" },
                    { label: "MS Office 2013", value: data.pcSwSummary.ms2013, cls: "bg-sky-50 text-sky-700" },
                    { label: "MS Office 2024", value: data.pcSwSummary.ms2024, cls: "bg-indigo-50 text-indigo-700" },
                    { label: "알PDF", value: data.pcSwSummary.alpdf, cls: "bg-amber-50 text-amber-700" },
                    { label: "한글(HWP)", value: data.pcSwSummary.hancom, cls: "bg-emerald-50 text-emerald-700" },
                    { label: "AutoCAD", value: data.pcSwSummary.cad, cls: "bg-rose-50 text-rose-700" },
                    { label: "Adobe", value: data.pcSwSummary.adobe, cls: "bg-purple-50 text-purple-700" },
                  ].map((sw) => (
                    <div key={sw.label} className={`rounded-lg p-2.5 ${sw.cls}`}>
                      <div className="text-[10px] font-semibold opacity-80">{sw.label}</div>
                      <div className="text-lg font-extrabold mt-0.5">{sw.value}</div>
                    </div>
                  ))}
                </div>
                <p className="text-[10px] text-slate-400 mt-2.5">
                  * ASM 설치 현황은 라이선스 구매 보유 수량과 구분되므로 정식 라이선스 대장과 별도 대조 관리합니다.
                </p>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <FileText className="size-4 text-indigo-600" />
                    <h3 className="text-sm font-bold text-slate-900">
                      IT 문서함 분류별 현황 ({data.totalDocuments}건)
                    </h3>
                  </div>
                  <button
                    onClick={() => openProgram("IT_0005")}
                    className="text-[11px] font-semibold text-indigo-600 hover:underline cursor-pointer"
                  >
                    문서함 열기 →
                  </button>
                </div>
                <div className="space-y-2">
                  {data.docCategoryStats.map((cat) => (
                    <div
                      key={cat.category}
                      className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 last:border-b-0"
                    >
                      <span className="font-semibold text-slate-700">{cat.category}</span>
                      <div className="flex items-center gap-3">
                        <span className="text-[11px] text-slate-500">
                          확인 {cat.confirmed} / {cat.count}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-800 font-bold text-[11px] min-w-[40px] text-center">
                          {cat.count}건
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Recent Change Logs */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <History className="size-4 text-indigo-600" />
                  <h3 className="text-sm font-bold text-slate-900">최근 변경이력</h3>
                </div>
                <button
                  onClick={() => {
                    setActiveTab("CHANGELOG");
                    loadLogs();
                  }}
                  className="text-[11px] font-semibold text-indigo-600 hover:underline cursor-pointer"
                >
                  전체 변경이력 보기 →
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-2.5 py-2 text-left">변경일</th>
                      <th className="px-2.5 py-2 text-left">대상 대장</th>
                      <th className="px-2.5 py-2 text-left">관리ID</th>
                      <th className="px-2.5 py-2 text-left">변경항목</th>
                      <th className="px-2.5 py-2 text-left">변경 내용</th>
                      <th className="px-2.5 py-2 text-left">변경자</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.recentChanges.slice(0, 8).map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50">
                        <td className="px-2.5 py-2 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                          {c.changedDate}
                        </td>
                        <td className="px-2.5 py-2 font-semibold text-slate-700 whitespace-nowrap">
                          {c.targetSheet}
                        </td>
                        <td className="px-2.5 py-2 font-mono text-[11px] text-indigo-700 whitespace-nowrap">
                          {c.targetId}
                        </td>
                        <td className="px-2.5 py-2 text-slate-800 whitespace-nowrap">{c.fieldName}</td>
                        <td className="px-2.5 py-2 text-slate-600 max-w-md truncate" title={c.afterValue || ""}>
                          {c.afterValue || c.beforeValue || "-"}
                        </td>
                        <td className="px-2.5 py-2 text-slate-500 whitespace-nowrap">{c.changedBy}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : activeTab === "SEARCH" ? (
          <div className="max-w-7xl mx-auto bg-white rounded-xl border border-slate-200 overflow-visible shadow-2xs">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 rounded-t-xl flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-800">
                통합 검색 결과:{" "}
                <span className="text-indigo-700">&quot;{searchQuery}&quot;</span> ({searchHits.length}건)
              </div>
              <ItGridLayoutControls layout={searchGridLayout} filter={searchFilter} />
            </div>
            <ItFilterBanner layout={searchGridLayout} filter={searchFilter} />
            {searching ? (
              <div className="py-12 text-center text-xs text-slate-500">검색 중...</div>
            ) : searchHits.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400">
                검색어를 입력하고 [검색] 버튼을 누르면 전체 14개 대장과 60개 문서 본문을 한 번에 검색합니다.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-b-xl">
                <table
                  data-sheet-managed="native"
                  className="text-xs border-collapse table-fixed"
                  style={{ width: `${searchGridLayout.totalVisibleWidth + 200}px` }}
                >
                  <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
                    <tr>
                      <ItCornerMenuTh layout={searchGridLayout} filter={searchFilter} />
                      {searchGridLayout.visibleColumns.map((col) => (
                        <ItResizableTh key={col.id} col={col} layout={searchGridLayout} filter={searchFilter} />
                      ))}
                      <th className="w-[160px] px-3 py-2 text-right font-bold whitespace-nowrap">
                        이동
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {searchFilter.filteredItems.map((h, rowIdx) => (
                      <tr
                        key={`${h.kind}-${h.id}`}
                        style={{ height: `${searchGridLayout.rowHeight}px` }}
                        className="hover:bg-slate-50"
                      >
                        <ItRowNumberTd num={rowIdx + 1} layout={searchGridLayout} />
                        {searchGridLayout.visibleColumns.map((col, cIdx) => {
                          const w = searchGridLayout.widths[col.id] ?? col.defaultWidth;
                          const st = { width: `${w}px`, maxWidth: `${w}px` };
                          const resizeHandle =
                            cIdx === 0 ? <ItRowResizeHandle layout={searchGridLayout} /> : null;

                          if (col.id === "sheetLabel") {
                            return (
                              <td
                                key={col.id}
                                style={st}
                                className="relative px-3 py-1 whitespace-nowrap overflow-hidden border-r border-slate-100"
                              >
                                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold text-[11px]">
                                  {h.sheetLabel}
                                </span>
                                {resizeHandle}
                              </td>
                            );
                          }
                          if (col.id === "id") {
                            return (
                              <td
                                key={col.id}
                                style={st}
                                className="relative px-3 py-1 font-mono text-[11px] font-bold text-indigo-700 whitespace-nowrap overflow-hidden text-ellipsis border-r border-slate-100"
                              >
                                {h.id}
                                {resizeHandle}
                              </td>
                            );
                          }
                          if (col.id === "primaryKey") {
                            return (
                              <td
                                key={col.id}
                                style={st}
                                className="relative px-3 py-1 font-mono text-[11px] text-slate-700 whitespace-nowrap overflow-hidden text-ellipsis border-r border-slate-100"
                                title={h.primaryKey}
                              >
                                {h.primaryKey}
                                {resizeHandle}
                              </td>
                            );
                          }
                          if (col.id === "title") {
                            return (
                              <td
                                key={col.id}
                                style={st}
                                className="relative px-3 py-1 overflow-hidden border-r border-slate-100"
                                title={`${h.title} ${h.snippet || ""}`}
                              >
                                <div className="font-semibold text-slate-800 truncate">{h.title}</div>
                                {h.snippet && searchGridLayout.rowHeight >= 36 && (
                                  <div className="text-[11px] text-slate-500 truncate">{h.snippet}</div>
                                )}
                                {resizeHandle}
                              </td>
                            );
                          }
                          const auditCell = getAuditCellDisplayValue(col.id, h);
                          if (auditCell) {
                            return (
                              <td
                                key={col.id}
                                style={st}
                                className={`relative px-3 py-1 whitespace-nowrap overflow-hidden text-ellipsis text-[11px] border-r border-slate-100 ${auditCell.text
                                    ? `text-slate-500 ${auditCell.isTimestamp ? "font-mono" : ""}`
                                    : "text-slate-300"
                                  }`}
                                title={auditCell.text || `${col.label} 정보 없음`}
                              >
                                {auditCell.text || "-"}
                                {resizeHandle}
                              </td>
                            );
                          }
                          return (
                            <td
                              key={col.id}
                              style={st}
                              className="relative px-3 py-1 whitespace-nowrap overflow-hidden border-r border-slate-100"
                            >
                              <span
                                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${IT_STATUS_STYLE[h.status] || IT_STATUS_STYLE["미확인"]
                                  }`}
                              >
                                {h.status}
                              </span>
                              {resizeHandle}
                            </td>
                          );
                        })}
                        <td className="px-3 py-1 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {h.docId && (
                              <button
                                onClick={() => setViewerDocId(h.docId)}
                                className="px-2 py-1 rounded bg-slate-100 hover:bg-indigo-100 text-slate-700 hover:text-indigo-700 text-[11px] font-semibold cursor-pointer"
                              >
                                원문보기
                              </button>
                            )}
                            <button
                              onClick={() => openProgram(h.programCode)}
                              className="inline-flex items-center gap-0.5 px-2 py-1 rounded bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-[11px] font-semibold cursor-pointer"
                            >
                              <ExternalLink className="size-3" /> 대장열기
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <div className="max-w-7xl mx-auto bg-white rounded-xl border border-slate-200 overflow-visible shadow-2xs">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 rounded-t-xl flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={logSheetFilter}
                  onChange={(e) => {
                    setLogSheetFilter(e.target.value);
                    loadLogs(e.target.value, logQuery);
                  }}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">전체 대장</option>
                  {[
                    "공인IP_서버",
                    "IP_배정",
                    "전화번호",
                    "라이선스",
                    "라이선스_대조",
                    "구매주문",
                    "제조사_계정",
                    "PC_프로그램",
                    "네트워크장비",
                    "프린터",
                    "모바일기기",
                    "계약관리",
                    "문서_매뉴얼",
                    "자료목록",
                  ].map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={logQuery}
                  onChange={(e) => setLogQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && loadLogs(logSheetFilter, logQuery)}
                  placeholder="관리ID, 변경항목, 변경자, 사유 검색"
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg w-64"
                />
                <button
                  onClick={() => loadLogs(logSheetFilter, logQuery)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                >
                  조회
                </button>
              </div>
              <div className="flex items-center gap-2">
                <ItGridLayoutControls layout={logGridLayout} filter={logFilter} />
                <button
                  onClick={() => setIsManualModalOpen(true)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 cursor-pointer"
                >
                  <Plus className="size-3.5" /> 수동 변경이력 등록
                </button>
              </div>
            </div>
            <ItFilterBanner layout={logGridLayout} filter={logFilter} />
            <div className="overflow-x-auto rounded-b-xl">
              <table
                data-sheet-managed="native"
                className="text-xs border-collapse table-fixed"
                style={{ width: `${logGridLayout.totalVisibleWidth + 40}px` }}
              >
                <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
                  <tr>
                    <ItCornerMenuTh layout={logGridLayout} filter={logFilter} />
                    {logGridLayout.visibleColumns.map((col) => (
                      <ItResizableTh key={col.id} col={col} layout={logGridLayout} filter={logFilter} />
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logFilter.filteredItems.map((c, rowIdx) => (
                    <tr
                      key={c.id}
                      style={{ height: `${logGridLayout.rowHeight}px` }}
                      className="hover:bg-slate-50"
                    >
                      <ItRowNumberTd num={rowIdx + 1} layout={logGridLayout} />
                      {logGridLayout.visibleColumns.map((col, cIdx) => {
                        const w = logGridLayout.widths[col.id] ?? col.defaultWidth;
                        const st = { width: `${w}px`, maxWidth: `${w}px` };
                        const resizeHandle =
                          cIdx === 0 ? <ItRowResizeHandle layout={logGridLayout} /> : null;

                        if (col.id === "isAuto") {
                          return (
                            <td
                              key={col.id}
                              style={st}
                              className="relative px-3 py-1 whitespace-nowrap overflow-hidden border-r border-slate-100"
                            >
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${c.isAuto
                                    ? "bg-indigo-50 text-indigo-700"
                                    : "bg-amber-50 text-amber-700"
                                  }`}
                              >
                                {c.isAuto ? "자동" : "수동"}
                              </span>
                              {resizeHandle}
                            </td>
                          );
                        }
                        if (col.id === "createdAt") {
                          return (
                            <td
                              key={col.id}
                              style={st}
                              className="relative px-3 py-1 font-mono text-[11px] text-slate-500 whitespace-nowrap overflow-hidden text-ellipsis border-r border-slate-100"
                            >
                              {c.createdAt || c.changedDate}
                              {resizeHandle}
                            </td>
                          );
                        }
                        if (col.id === "targetSheet") {
                          return (
                            <td
                              key={col.id}
                              style={st}
                              className="relative px-3 py-1 font-semibold text-slate-700 whitespace-nowrap overflow-hidden text-ellipsis border-r border-slate-100"
                            >
                              {c.targetSheet}
                              {resizeHandle}
                            </td>
                          );
                        }
                        if (col.id === "targetId") {
                          return (
                            <td
                              key={col.id}
                              style={st}
                              className="relative px-3 py-1 font-mono text-[11px] text-indigo-700 whitespace-nowrap overflow-hidden text-ellipsis border-r border-slate-100"
                            >
                              {c.targetId}
                              {resizeHandle}
                            </td>
                          );
                        }
                        if (col.id === "fieldName") {
                          return (
                            <td
                              key={col.id}
                              style={st}
                              className="relative px-3 py-1 font-medium text-slate-800 whitespace-nowrap overflow-hidden text-ellipsis border-r border-slate-100"
                            >
                              {c.fieldName}
                              {resizeHandle}
                            </td>
                          );
                        }
                        if (col.id === "beforeValue") {
                          return (
                            <td
                              key={col.id}
                              style={st}
                              className="relative px-3 py-1 text-slate-500 whitespace-nowrap overflow-hidden text-ellipsis border-r border-slate-100"
                              title={c.beforeValue || ""}
                            >
                              {c.beforeValue || "-"}
                              {resizeHandle}
                            </td>
                          );
                        }
                        if (col.id === "afterValue") {
                          return (
                            <td
                              key={col.id}
                              style={st}
                              className="relative px-3 py-1 text-slate-800 whitespace-nowrap overflow-hidden text-ellipsis border-r border-slate-100"
                              title={c.afterValue || ""}
                            >
                              {c.afterValue || "-"}
                              {resizeHandle}
                            </td>
                          );
                        }
                        if (col.id === "changedBy") {
                          return (
                            <td
                              key={col.id}
                              style={st}
                              className="relative px-3 py-1 text-slate-600 whitespace-nowrap overflow-hidden text-ellipsis border-r border-slate-100"
                            >
                              {c.changedBy}
                              {resizeHandle}
                            </td>
                          );
                        }
                        const auditCell = getAuditCellDisplayValue(col.id, {
                          createdAt: c.createdAt || c.changedDate,
                          createdBy: c.changedBy,
                          updatedAt: c.createdAt || c.changedDate,
                          updatedBy: c.changedBy,
                        });
                        if (auditCell) {
                          return (
                            <td
                              key={col.id}
                              style={st}
                              className={`relative px-3 py-1 whitespace-nowrap overflow-hidden text-ellipsis text-[11px] border-r border-slate-100 ${auditCell.text
                                  ? `text-slate-500 ${auditCell.isTimestamp ? "font-mono" : ""}`
                                  : "text-slate-300"
                                }`}
                              title={auditCell.text || `${col.label} 정보 없음`}
                            >
                              {auditCell.text || "-"}
                              {resizeHandle}
                            </td>
                          );
                        }
                        return (
                          <td
                            key={col.id}
                            style={st}
                            className="relative px-3 py-1 text-slate-500 whitespace-nowrap overflow-hidden text-ellipsis border-r border-slate-100"
                            title={c.reason || ""}
                          >
                            {c.reason || "-"}
                            {resizeHandle}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Manual Change Log Modal */}
      {isManualModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h3 className="text-sm font-bold text-slate-900">수동 변경이력 등록</h3>
              <button
                onClick={() => setIsManualModalOpen(false)}
                className="p-1 rounded hover:bg-slate-200 text-slate-500 cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">대상 대장</label>
                  <select
                    value={manualForm.targetSheet}
                    onChange={(e) => setManualForm({ ...manualForm, targetSheet: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    {[
                      "공인IP_서버",
                      "IP_배정",
                      "전화번호",
                      "라이선스",
                      "구매주문",
                      "제조사_계정",
                      "PC_프로그램",
                      "네트워크장비",
                      "프린터",
                      "모바일기기",
                      "계약관리",
                      "문서_매뉴얼",
                      "자료목록",
                    ].map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">관리ID / 문서ID</label>
                  <input
                    type="text"
                    value={manualForm.targetId}
                    onChange={(e) => setManualForm({ ...manualForm, targetId: e.target.value })}
                    placeholder="예: PUB-0002 / DOC-001"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">변경항목</label>
                <input
                  type="text"
                  value={manualForm.fieldName}
                  onChange={(e) => setManualForm({ ...manualForm, fieldName: e.target.value })}
                  placeholder="예: 서버 교체 / 방화벽 포트 오픈 / 정기점검"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">변경 전</label>
                  <textarea
                    rows={2}
                    value={manualForm.beforeValue}
                    onChange={(e) => setManualForm({ ...manualForm, beforeValue: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">변경 후</label>
                  <textarea
                    rows={2}
                    value={manualForm.afterValue}
                    onChange={(e) => setManualForm({ ...manualForm, afterValue: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">사유</label>
                <input
                  type="text"
                  value={manualForm.reason}
                  onChange={(e) => setManualForm({ ...manualForm, reason: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                onClick={() => setIsManualModalOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold cursor-pointer"
              >
                취소
              </button>
              <button
                disabled={isPending}
                onClick={handleAddManualLog}
                className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
              >
                등록
              </button>
            </div>
          </div>
        </div>
      )}

      <ItDocViewerModal docId={viewerDocId} onClose={() => setViewerDocId(null)} />
    </div>
  );
}
