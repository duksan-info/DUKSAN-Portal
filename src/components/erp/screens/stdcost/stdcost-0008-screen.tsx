"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Database,
  Download,
  FileSpreadsheet,
  Layers,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import {
  applyErpWorkReportToStdCostVersion,
  getStdCost0008Data,
  type ErpWorkReportRowDTO,
  type StdCost0008DataResponse,
} from "@/app/actions/stdcost/stdcost-0008";
import {
  DEFAULT_SHEET_GROUP_CONFIG,
  SheetGroupConfigModal,
  buildGroupedTree,
  formatMetricNumber,
  useSheetGroupPreferences,
  type SheetGroupFieldDef,
  type SheetGroupNode,
  type SheetMetricFieldDef,
  type SheetSavedViewPreset,
} from "@/components/ui/sheet-layout";

const STDCOST0008_GROUP_FIELDS: SheetGroupFieldDef<ErpWorkReportRowDTO>[] = [
  { id: "deptName", label: "생산부서", getValue: (r) => r.deptName || r.factUnitName || "(부서미지정)" },
  { id: "workCenterName", label: "워크센터", getValue: (r) => r.workCenterName || "(워크센터미지정)" },
  { id: "procName", label: "공정", getValue: (r) => r.procName || "(공정미지정)" },
  { id: "workDate", label: "작업일", getValue: (r) => r.workDate || "-" },
  { id: "goodItemName", label: "생산품명", getValue: (r) => r.goodItemName || r.goodItemNo || "-" },
  { id: "goodItemSClassName", label: "품목소분류", getValue: (r) => r.goodItemSClassName || "(분류없음)" },
  { id: "empName", label: "작업자", getValue: (r) => r.empName || "(미지정)" },
  { id: "factUnitName", label: "사업장", getValue: (r) => r.factUnitName || "-" },
];

const STDCOST0008_METRIC_FIELDS: SheetMetricFieldDef<ErpWorkReportRowDTO>[] = [
  { id: "prodQty", label: "생산수량", digits: 0, defaultOp: "sum", getValue: (r) => r.prodQty },
  { id: "okQty", label: "양품수량", digits: 0, defaultOp: "sum", getValue: (r) => r.okQty },
  { id: "badQty", label: "불량수량", digits: 0, defaultOp: "sum", getValue: (r) => r.badQty },
  { id: "workHour", label: "작업시간(hr)", unit: "hr", digits: 2, defaultOp: "sum", getValue: (r) => r.workHour },
  { id: "workerQty", label: "투입인원", unit: "명", digits: 1, defaultOp: "sum", getValue: (r) => r.workerQty },
  { id: "procHour", label: "투입공수(MH)", unit: "MH", digits: 2, defaultOp: "sum", isPrimaryShare: true, getValue: (r) => r.procHour },
  { id: "unitProcHour", label: "단위공수", digits: 3, defaultOp: "avg", getValue: (r) => r.unitProcHour },
];

const STDCOST0008_BUILTIN_PRESETS: SheetSavedViewPreset[] = [
  {
    id: "builtin-none",
    name: "기본 상세",
    isBuiltin: true,
    config: { ...DEFAULT_SHEET_GROUP_CONFIG },
  },
  {
    id: "builtin-dept-sub",
    name: "부서별 작업공수 소계",
    isBuiltin: true,
    config: {
      viewMode: "subtotal",
      groupByCols: ["deptName"],
      aggOps: {},
      showGrandTotal: true,
      showSharePercent: true,
      sortBy: "procHour",
      sortDir: "desc",
    },
  },
  {
    id: "builtin-dept-sum",
    name: "부서별 작업공수 집계",
    isBuiltin: true,
    config: {
      viewMode: "summary",
      groupByCols: ["deptName"],
      aggOps: {},
      showGrandTotal: true,
      showSharePercent: true,
      sortBy: "procHour",
      sortDir: "desc",
    },
  },
  {
    id: "builtin-wc-sub",
    name: "워크센터별 소계",
    isBuiltin: true,
    config: {
      viewMode: "subtotal",
      groupByCols: ["workCenterName"],
      aggOps: {},
      showGrandTotal: true,
      showSharePercent: true,
      sortBy: "procHour",
      sortDir: "desc",
    },
  },
  {
    id: "builtin-wc-sum",
    name: "워크센터별 집계",
    isBuiltin: true,
    config: {
      viewMode: "summary",
      groupByCols: ["workCenterName"],
      aggOps: {},
      showGrandTotal: true,
      showSharePercent: true,
      sortBy: "procHour",
      sortDir: "desc",
    },
  },
  {
    id: "builtin-dept-wc-sub",
    name: "부서 → 워크센터 2단 소계",
    isBuiltin: true,
    config: {
      viewMode: "subtotal",
      groupByCols: ["deptName", "workCenterName"],
      aggOps: {},
      showGrandTotal: true,
      showSharePercent: true,
      sortBy: "procHour",
      sortDir: "desc",
    },
  },
  {
    id: "builtin-dept-wc-sum",
    name: "부서 → 워크센터 2단 집계",
    isBuiltin: true,
    config: {
      viewMode: "summary",
      groupByCols: ["deptName", "workCenterName"],
      aggOps: {},
      showGrandTotal: true,
      showSharePercent: true,
      sortBy: "procHour",
      sortDir: "desc",
    },
  },
  {
    id: "builtin-proc-sum",
    name: "공정별 공수 집계",
    isBuiltin: true,
    config: {
      viewMode: "summary",
      groupByCols: ["procName"],
      aggOps: {},
      showGrandTotal: true,
      showSharePercent: true,
      sortBy: "procHour",
      sortDir: "desc",
    },
  },
];

export function Stdcost0008Screen() {
  const [data, setData] = useState<StdCost0008DataResponse | null>(null);
  const [versionCode, setVersionCode] = useState<string>("");
  const [factUnit, setFactUnit] = useState<string>("1");
  const [workDateFr, setWorkDateFr] = useState<string>("2026-11-01");
  const [workDateTo, setWorkDateTo] = useState<string>("2026-11-06");
  const [deptFilter, setDeptFilter] = useState<string>("ALL");
  const [procFilter, setProcFilter] = useState<string>("ALL");
  const [workCenterFilter, setWorkCenterFilter] = useState<string>("ALL");
  const [sClassFilter, setSClassFilter] = useState<string>("ALL");
  const [keyword, setKeyword] = useState<string>("");

  const [activeTab, setActiveTab] = useState<"DETAIL" | "ROUTING_SUMMARY">("DETAIL");
  const [hourBasis, setHourBasis] = useState<"PROC_HOUR" | "WORK_HOUR">("PROC_HOUR");
  const [selectedSummaryKeys, setSelectedSummaryKeys] = useState<Set<string>>(
    new Set()
  );

  const [hasSearched, setHasSearched] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isPending, startTransition] = useTransition();
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // 사용자 화면 설정 (부서별·워크센터별·다단계 작업공수 소계/집계 + 개인 프리셋 영속화)
  const groupPrefs = useSheetGroupPreferences("STDCOST_0008:DETAIL");
  const [isGroupModalOpen, setIsGroupModalOpen] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const detailTableRef = useRef<HTMLTableElement>(null);

  const isGroupActive =
    groupPrefs.config.viewMode !== "none" && groupPrefs.config.groupByCols.length > 0;

  const groupedResult = useMemo(() => {
    const rows = data?.rows ?? [];
    if (!isGroupActive) return null;
    return buildGroupedTree(
      rows,
      STDCOST0008_GROUP_FIELDS,
      STDCOST0008_METRIC_FIELDS,
      groupPrefs.config
    );
  }, [data?.rows, isGroupActive, groupPrefs.config]);

  useEffect(() => {
    const tbl = detailTableRef.current;
    if (!tbl) return;
    const onOpenNative = () => setIsGroupModalOpen(true);
    tbl.addEventListener("duksan-sheet-native-group-open", onOpenNative);
    return () => {
      tbl.removeEventListener("duksan-sheet-native-group-open", onOpenNative);
    };
  }, [activeTab, isGroupActive]);

  const toggleGroupCollapse = (key: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleCollapseAllGroups = () => {
    if (!groupedResult) return;
    const keys: string[] = [];
    const walk = (nodes: SheetGroupNode<ErpWorkReportRowDTO>[]) => {
      for (const n of nodes) {
        keys.push(n.key);
        walk(n.children);
      }
    };
    walk(groupedResult.nodes);
    setCollapsedGroups(new Set(keys));
  };

  const handleExportGroupedCsv = () => {
    if (!groupedResult) return;
    const esc = (v: string | number) =>
      `"${String(v ?? "").replace(/\r?\n/g, " ").replace(/"/g, '""')}"`;
    const colLabels = groupPrefs.config.groupByCols.map(
      (cid) => STDCOST0008_GROUP_FIELDS.find((f) => f.id === cid)?.label ?? cid
    );
    const lines: string[] = [];
    if (groupPrefs.config.viewMode === "summary") {
      lines.push(
        [
          ...colLabels,
          "실적건수",
          "생산품목수",
          "생산수량",
          "양품수량",
          "불량수량",
          "작업시간(hr)",
          "투입인원",
          "투입공수(MH)",
          "공수비중(%)",
          "평균단위공수(MH/양품)",
        ]
          .map(esc)
          .join(",")
      );
      const emit = (nodes: SheetGroupNode<ErpWorkReportRowDTO>[]) => {
        for (const n of nodes) {
          if (n.children.length === 0) {
            const uniqueItems = new Set(n.items.map((x) => x.goodItemNo)).size;
            const okSum = n.metrics.okQty?.sum ?? 0;
            const procSum = n.metrics.procHour?.sum ?? 0;
            lines.push(
              [
                ...n.pathLabels,
                n.rowCount,
                uniqueItems,
                Number((n.metrics.prodQty?.value ?? 0).toFixed(2)),
                Number((n.metrics.okQty?.value ?? 0).toFixed(2)),
                Number((n.metrics.badQty?.value ?? 0).toFixed(2)),
                Number((n.metrics.workHour?.value ?? 0).toFixed(2)),
                Number((n.metrics.workerQty?.value ?? 0).toFixed(1)),
                Number((n.metrics.procHour?.value ?? 0).toFixed(2)),
                `${n.sharePercent.toFixed(1)}%`,
                okSum > 0 ? Number((procSum / okSum).toFixed(4)) : 0,
              ]
                .map(esc)
                .join(",")
            );
          } else {
            emit(n.children);
          }
        }
      };
      emit(groupedResult.nodes);
    } else {
      lines.push(
        [
          "구분",
          "작업일",
          "생산부서",
          "워크센터",
          "작업지시번호",
          "공정",
          "작업자",
          "생산품번",
          "생산품명",
          "생산수량",
          "양품수량",
          "작업시간(hr)",
          "인원",
          "투입공수(MH)",
          "단위공수",
        ]
          .map(esc)
          .join(",")
      );
      const emit = (nodes: SheetGroupNode<ErpWorkReportRowDTO>[]) => {
        for (const n of nodes) {
          if (n.children.length > 0) {
            emit(n.children);
          } else {
            for (const row of n.items) {
              lines.push(
                [
                  n.pathLabels.join(" > "),
                  row.workDate,
                  row.deptName || row.factUnitName,
                  row.workCenterName,
                  row.workOrderNo,
                  row.procName,
                  row.empName,
                  row.goodItemNo,
                  row.goodItemName,
                  row.prodQty,
                  row.okQty,
                  row.workHour,
                  row.workerQty,
                  row.procHour,
                  row.unitProcHour,
                ]
                  .map(esc)
                  .join(",")
              );
            }
          }
          lines.push(
            [
              `[소계] ${n.pathLabels.join(" > ")} (${n.rowCount}건 · ${n.sharePercent.toFixed(1)}%)`,
              "",
              "",
              "",
              "",
              "",
              "",
              "",
              "",
              Number((n.metrics.prodQty?.value ?? 0).toFixed(2)),
              Number((n.metrics.okQty?.value ?? 0).toFixed(2)),
              Number((n.metrics.workHour?.value ?? 0).toFixed(2)),
              Number((n.metrics.workerQty?.value ?? 0).toFixed(1)),
              Number((n.metrics.procHour?.value ?? 0).toFixed(2)),
              Number((n.metrics.unitProcHour?.value ?? 0).toFixed(4)),
            ]
              .map(esc)
              .join(",")
          );
        }
      };
      emit(groupedResult.nodes);
    }
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `DUKSAN_STDCOST0008_${groupPrefs.config.viewMode}_${workDateFr}_${workDateTo}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const loadData = useCallback(
    async (override?: {
      versionCode?: string;
      factUnit?: string;
      workDateFr?: string;
      workDateTo?: string;
      deptFilter?: string;
      procFilter?: string;
      workCenterFilter?: string;
      sClassFilter?: string;
      keyword?: string;
    }) => {
      setHasSearched(true);
      setIsLoading(true);
      try {
        const res = await getStdCost0008Data({
          versionCode: override?.versionCode ?? (versionCode || undefined),
          factUnit: override?.factUnit ?? factUnit,
          workDateFr: override?.workDateFr ?? workDateFr,
          workDateTo: override?.workDateTo ?? workDateTo,
          deptFilter: override?.deptFilter ?? deptFilter,
          procFilter: override?.procFilter ?? procFilter,
          workCenterFilter: override?.workCenterFilter ?? workCenterFilter,
          sClassFilter: override?.sClassFilter ?? sClassFilter,
          keyword: override?.keyword ?? keyword,
        });
        setData(res);
        if (res.activeVersion && !versionCode) {
          setVersionCode(res.activeVersion.versionCode);
        }
      } catch (err) {
        console.error("Failed to load STDCOST_0008 data:", err);
      } finally {
        setIsLoading(false);
      }
    },
    [
      versionCode,
      factUnit,
      workDateFr,
      workDateTo,
      deptFilter,
      procFilter,
      workCenterFilter,
      sClassFilter,
      keyword,
    ]
  );

  // 화면 오픈 시에는 ERP SP(_SPDSFCWorkReportQuery)를 실행하지 않고 버전 목록만 초기화
  useEffect(() => {
    let mounted = true;
    getStdCost0008Data({ metaOnly: true })
      .then((res) => {
        if (!mounted) return;
        setData(res);
        if (res.activeVersion) {
          setVersionCode(res.activeVersion.versionCode);
        }
      })
      .catch((err) => console.error("Failed to load STDCOST_0008 meta:", err));
    return () => {
      mounted = false;
    };
  }, []);

  const handleSearchSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    loadData();
  };

  const toggleSummarySelection = (summaryKey: string) => {
    if (!summaryKey) return;
    setSelectedSummaryKeys((prev) => {
      const next = new Set(prev);
      if (next.has(summaryKey)) {
        next.delete(summaryKey);
      } else {
        next.add(summaryKey);
      }
      return next;
    });
  };

  const handleToggleSelectAll = () => {
    const allKeys = (data?.routingSummaries ?? [])
      .map((s) => s.summaryKey)
      .filter(Boolean);
    if (selectedSummaryKeys.size === allKeys.length && allKeys.length > 0) {
      setSelectedSummaryKeys(new Set());
    } else {
      setSelectedSummaryKeys(new Set(allKeys));
    }
  };

  const handleApplyToStdCost = () => {
    const targetVer = data?.activeVersion?.versionCode || versionCode;
    if (!targetVer) return;
    if (selectedSummaryKeys.size === 0) {
      alert(
        "표준원가 공정/워크센터에 반영할 생산품·공정 항목을 먼저 선택(체크)해 주세요."
      );
      return;
    }

    const targets = (data?.routingSummaries ?? []).filter((r) =>
      selectedSummaryKeys.has(r.summaryKey)
    );
    if (targets.length === 0) return;

    startTransition(async () => {
      const res = await applyErpWorkReportToStdCostVersion({
        versionCode: targetVer,
        hourBasis,
        items: targets.map((r) => ({
          goodItemNo: r.goodItemNo,
          goodItemName: r.goodItemName,
          goodItemSpec: r.goodItemSpec,
          prodUnitName: r.prodUnitName,
          procName: r.procName,
          workCenterSeq: r.workCenterSeq,
          workCenterName: r.workCenterName,
          cctrSeq: r.cctrSeq,
          cctrName: r.cctrName,
          yieldRate: r.yieldRate,
          stdWorkHours:
            hourBasis === "PROC_HOUR"
              ? r.avgProcHourPerUnit
              : r.avgWorkHourPerUnit,
        })),
      });

      if (!res.success) {
        alert(res.error || "표준원가 반영 실패");
        return;
      }

      showToast(
        `✅ 선택된 ${res.appliedCount}건의 생산품·워크센터 및 단위당 작업시간이 [${targetVer}] 표준원가 버전에 반영되었습니다.`
      );
      setSelectedSummaryKeys(new Set());
      await loadData();
    });
  };

  return (
    <div className="flex flex-col gap-2 p-2.5 bg-slate-50/60 h-full overflow-hidden text-[11px]">
      {/* 토스트 알림 */}
      {toastMsg && (
        <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2 bg-slate-900 text-white px-3.5 py-2 rounded-xl shadow-lg border border-slate-700 text-xs font-medium animate-in fade-in slide-in-from-bottom-3">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* 1. 상단 타이틀 및 표준원가 공정/공수 연동 컨트롤 (고밀도 1줄 구성) */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white px-3.5 py-2 rounded-xl border border-slate-200/80 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase bg-indigo-50 text-indigo-700 border border-indigo-200 rounded">
            STDCOST_0008
          </span>
          <h1 className="text-sm font-bold text-slate-900 tracking-tight">
            ERP 생산 실적 조회
          </h1>
          <span className="px-2 py-0.5 text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded flex items-center gap-1">
            <Database className="w-3 h-3" />
            dbo._SPDSFCWorkReportQuery
          </span>
          <span className="hidden 2xl:inline text-[11px] text-slate-400">
            | ERP 생산실적(작업일보) 조회 및 품목·워크센터·단위당 작업공수(MH/MCH) 표준원가 연동
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* 연동할 표준원가 버전 선택 */}
          <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1">
            <span className="text-[10px] font-semibold text-slate-500">반영 버전:</span>
            <select
              value={versionCode}
              onChange={(e) => {
                const v = e.target.value;
                setVersionCode(v);
                if (hasSearched) {
                  loadData({ versionCode: v });
                }
              }}
              className="bg-transparent text-[11px] font-bold text-slate-900 focus:outline-hidden cursor-pointer"
            >
              {(data?.versions ?? []).map((v) => (
                <option key={v.versionCode} value={v.versionCode}>
                  {v.versionCode} ({v.versionName})
                </option>
              ))}
            </select>
          </div>

          {/* 공수 적용 기준 */}
          <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1">
            <span className="text-[10px] font-semibold text-slate-500">공수 기준:</span>
            <select
              value={hourBasis}
              onChange={(e) =>
                setHourBasis(e.target.value as "PROC_HOUR" | "WORK_HOUR")
              }
              className="bg-transparent text-[11px] font-bold text-indigo-700 focus:outline-hidden cursor-pointer"
            >
              <option value="PROC_HOUR">투입공수(ProcHour, MH)</option>
              <option value="WORK_HOUR">작업시간(WorkHour, MCH)</option>
            </select>
          </div>

          <button
            type="button"
            onClick={handleApplyToStdCost}
            disabled={isPending || selectedSummaryKeys.size === 0}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold shadow-2xs transition cursor-pointer disabled:opacity-40"
          >
            <Download className="w-3 h-3" />
            선택 ({selectedSummaryKeys.size}건) 표준공수 반영
          </button>
        </div>
      </div>

      {/* 2. ERP 스타일 조회 조건 및 요약 합계 패널 (컴팩트 2행) */}
      <form
        onSubmit={handleSearchSubmit}
        className="bg-white rounded-xl border border-slate-200/80 px-3 py-2 shadow-2xs space-y-1.5"
      >
        <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-6 gap-1.5">
          {/* 작업일 기간 */}
          <div className="xl:col-span-2 flex flex-wrap items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1">
            <Calendar className="w-3 h-3 text-indigo-600 shrink-0" />
            <span className="font-bold text-slate-700">작업일:</span>
            <input
              type="date"
              value={workDateFr}
              onChange={(e) => setWorkDateFr(e.target.value)}
              className="bg-white border border-slate-300 rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold"
            />
            <span className="text-slate-400">~</span>
            <input
              type="date"
              value={workDateTo}
              onChange={(e) => setWorkDateTo(e.target.value)}
              className="bg-white border border-slate-300 rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold"
            />
            <button
              type="button"
              onClick={() => {
                setWorkDateFr("2026-11-01");
                setWorkDateTo("2026-11-30");
              }}
              className="px-1.5 py-0.5 rounded bg-white border border-slate-200 hover:bg-slate-100 text-[10px] font-semibold text-slate-600 cursor-pointer"
            >
              11월
            </button>
            <button
              type="button"
              onClick={() => {
                setWorkDateFr("2026-10-01");
                setWorkDateTo("2026-11-06");
              }}
              className="px-1.5 py-0.5 rounded bg-white border border-slate-200 hover:bg-slate-100 text-[10px] font-semibold text-slate-600 cursor-pointer"
            >
              2개월
            </button>
          </div>

          {/* 생산사업장(FactUnit) */}
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1">
            <span className="font-bold text-slate-600 shrink-0">사업장:</span>
            <select
              value={factUnit}
              onChange={(e) => {
                const v = e.target.value;
                setFactUnit(v);
                if (hasSearched) {
                  loadData({ factUnit: v });
                }
              }}
              className="w-full bg-transparent font-semibold text-slate-900 focus:outline-hidden"
            >
              <option value="1">안산공장 (1)</option>
              <option value="2">진천공장 (2)</option>
              <option value="ALL">전체 사업장</option>
            </select>
          </div>

          {/* 생산부서 */}
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1">
            <span className="font-bold text-slate-600 shrink-0">생산부서:</span>
            <select
              value={deptFilter}
              onChange={(e) => {
                const v = e.target.value;
                setDeptFilter(v);
                if (hasSearched) {
                  loadData({ deptFilter: v });
                }
              }}
              className="w-full bg-transparent font-semibold text-slate-900 focus:outline-hidden"
            >
              <option value="ALL">전체 부서</option>
              {(data?.deptOptions ?? []).map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          {/* 공정명 */}
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1">
            <span className="font-bold text-slate-600 shrink-0">공정:</span>
            <select
              value={procFilter}
              onChange={(e) => {
                const v = e.target.value;
                setProcFilter(v);
                if (hasSearched) {
                  loadData({ procFilter: v });
                }
              }}
              className="w-full bg-transparent font-semibold text-slate-900 focus:outline-hidden"
            >
              <option value="ALL">전체 공정</option>
              {(data?.procOptions ?? []).map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          {/* 워크센터 */}
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1">
            <span className="font-bold text-slate-600 shrink-0">워크센터:</span>
            <select
              value={workCenterFilter}
              onChange={(e) => {
                const v = e.target.value;
                setWorkCenterFilter(v);
                if (hasSearched) {
                  loadData({ workCenterFilter: v });
                }
              }}
              className="w-full bg-transparent font-semibold text-slate-900 focus:outline-hidden"
            >
              <option value="ALL">전체 워크센터</option>
              {(data?.workCenterOptions ?? []).map((wc) => (
                <option key={wc} value={wc}>
                  {wc}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 2행: 검색어 + 소분류 필터 + SP 조회 버튼 + 요약 지표 */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
          <div className="flex items-center gap-1.5 flex-1 min-w-[260px]">
            <button
              type="button"
              onClick={handleToggleSelectAll}
              className="h-7 px-2.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 font-bold text-slate-700 cursor-pointer shrink-0"
            >
              {selectedSummaryKeys.size > 0 &&
              selectedSummaryKeys.size === (data?.routingSummaries.length ?? 0)
                ? "전체해제"
                : "전체선택"}
            </button>

            <select
              value={sClassFilter}
              onChange={(e) => {
                const v = e.target.value;
                setSClassFilter(v);
                if (hasSearched) {
                  loadData({ sClassFilter: v });
                }
              }}
              className="h-7 px-2 rounded-lg border border-slate-300 bg-white text-[11px] font-semibold text-slate-700 max-w-[170px]"
            >
              <option value="ALL">소분류: 전체</option>
              {(data?.sClassOptions ?? []).map((sc) => (
                <option key={sc} value={sc}>
                  {sc}
                </option>
              ))}
            </select>

            <div className="relative flex-1">
              <Search className="w-3 h-3 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="생산품명/품번(GoodItem), 규격, 작업지시번호(WorkOrderNo), LOT번호(RealLotNo), 작업자(EmpName), 워크센터 검색..."
                className="w-full h-7 pl-7 pr-2.5 rounded-lg border border-slate-300 text-[11px] focus:outline-hidden focus:border-indigo-500"
              />
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="inline-flex items-center gap-1 h-7 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-[11px] cursor-pointer shrink-0"
            >
              <RefreshCw className={`w-3 h-3 ${isLoading ? "animate-spin" : ""}`} />
              SP 조회
            </button>
          </div>

          {/* 우측 생산실적/공수 요약 배지 */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1">
              <span className="text-[10px] font-semibold text-slate-500">지시/품목</span>
              <span className="font-mono font-extrabold text-slate-900">
                {(data?.totals.uniqueWorkOrderCount ?? 0).toLocaleString()}건 /{" "}
                {(data?.totals.uniqueGoodItemCount ?? 0).toLocaleString()}품목
              </span>
            </div>

            <div className="flex items-center gap-1.5 bg-emerald-50/70 border border-emerald-200 rounded-lg px-2.5 py-1">
              <span className="text-[10px] font-semibold text-emerald-700">양품생산계</span>
              <span className="font-mono font-extrabold text-emerald-900">
                {(data?.totals.sumOkQty ?? 0).toLocaleString()}
              </span>
            </div>

            <div className="flex items-center gap-1.5 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1">
              <span className="text-[10px] font-semibold text-amber-800">작업시간계</span>
              <span className="font-mono font-extrabold text-amber-900">
                {(data?.totals.sumWorkHour ?? 0).toLocaleString()} hr
              </span>
            </div>

            <div className="flex items-center gap-1.5 bg-indigo-50 border border-indigo-200 rounded-lg px-2.5 py-1">
              <span className="text-[10px] font-bold text-indigo-700">투입공수계</span>
              <span className="font-mono font-extrabold text-indigo-900">
                {(data?.totals.sumProcHour ?? 0).toLocaleString()} MH
              </span>
            </div>
          </div>
        </div>
      </form>

      {/* 3. 서브 탭 전환 및 고밀도 데이터 그리드 */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs overflow-hidden flex flex-col flex-1 min-h-0">
        <div className="px-3 py-1.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() => setActiveTab("DETAIL")}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer flex items-center gap-1 ${
                activeTab === "DETAIL"
                  ? "bg-indigo-600 text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <FileSpreadsheet className="w-3 h-3" />
              1. ERP 생산실적(작업일보) 건별 내역 ({data?.totals.rowCount ?? 0}건)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("ROUTING_SUMMARY")}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer flex items-center gap-1 ${
                activeTab === "ROUTING_SUMMARY"
                  ? "bg-indigo-600 text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Clock className="w-3 h-3" />
              2. 품목·공정별 생산공수 집계 및 표준공수 비교 ({data?.routingSummaries.length ?? 0}건)
            </button>
          </div>

          <div className="text-[10px] text-slate-500 flex items-center gap-1">
            <ClipboardCheck className="w-3 h-3 text-indigo-600" />
            <span>
              체크박스로 품목·공정을 선택한 후{" "}
              <strong className="text-indigo-700">[선택 표준공수 반영]</strong> 클릭 시{" "}
              <code>STDCOST_0001</code> 품목/워크센터 및 <code>STDCOST_0002</code> 표준작업시간에 반영
            </span>
          </div>
        </div>

        {/* 사용자 화면 설정 · 부서별 / 워크센터별 작업공수 소계·집계 빠른 전환 바 */}
        {activeTab === "DETAIL" && (
          <div className="px-3 py-1.5 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-1">
              <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-slate-500 mr-1">
                <Layers className="w-3.5 h-3.5 text-[#009966]" />
                화면 보기:
              </span>
              {STDCOST0008_BUILTIN_PRESETS.slice(0, 7).map((preset) => {
                const isActive =
                  groupPrefs.config.viewMode === preset.config.viewMode &&
                  groupPrefs.config.groupByCols.join(",") === preset.config.groupByCols.join(",");
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      groupPrefs.setConfig({
                        ...preset.config,
                        groupByCols: [...preset.config.groupByCols],
                        aggOps: { ...preset.config.aggOps },
                      });
                      setCollapsedGroups(new Set());
                    }}
                    className={`px-2 py-0.5 rounded-md border text-[10.5px] font-semibold transition cursor-pointer ${
                      isActive
                        ? "bg-[#009966] text-white border-[#009966] shadow-2xs"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:border-[#009966] hover:text-[#009966]"
                    }`}
                  >
                    {preset.name}
                  </button>
                );
              })}
              {groupPrefs.savedViews.map((sv) => {
                const isActive =
                  groupPrefs.config.viewMode === sv.config.viewMode &&
                  groupPrefs.config.groupByCols.join(",") === sv.config.groupByCols.join(",");
                return (
                  <button
                    key={sv.id}
                    type="button"
                    onClick={() => {
                      groupPrefs.setConfig({
                        ...sv.config,
                        groupByCols: [...sv.config.groupByCols],
                        aggOps: { ...sv.config.aggOps },
                      });
                      setCollapsedGroups(new Set());
                    }}
                    className={`px-2 py-0.5 rounded-md border text-[10.5px] font-semibold transition cursor-pointer ${
                      isActive
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-2xs"
                        : "bg-indigo-50/70 text-indigo-700 border-indigo-200 hover:bg-indigo-100"
                    }`}
                  >
                    ★ {sv.name}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {isGroupActive && (
                <>
                  <button
                    type="button"
                    onClick={() => setCollapsedGroups(new Set())}
                    className="px-2 py-0.5 rounded border border-slate-200 bg-white hover:bg-slate-50 text-[10.5px] font-semibold text-slate-600 cursor-pointer"
                  >
                    모두펼침
                  </button>
                  <button
                    type="button"
                    onClick={handleCollapseAllGroups}
                    className="px-2 py-0.5 rounded border border-slate-200 bg-white hover:bg-slate-50 text-[10.5px] font-semibold text-slate-600 cursor-pointer"
                  >
                    모두접기
                  </button>
                  <button
                    type="button"
                    onClick={handleExportGroupedCsv}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-[10.5px] font-bold text-emerald-800 cursor-pointer"
                  >
                    <Download className="w-3 h-3" /> 집계 CSV
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setIsGroupModalOpen(true)}
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border text-[10.5px] font-bold transition cursor-pointer ${
                  isGroupActive
                    ? "bg-indigo-600 text-white border-indigo-600 hover:bg-indigo-700"
                    : "bg-white text-indigo-700 border-indigo-300 hover:bg-indigo-50"
                }`}
              >
                <SlidersHorizontal className="w-3 h-3" />
                화면 설정
              </button>
            </div>
          </div>
        )}

        {/* 탭 1: ERP 생산실적(작업일보) 건별 내역 / 사용자 설정 소계·집계 그리드 */}
        {activeTab === "DETAIL" && isGroupActive && groupPrefs.config.viewMode === "summary" && groupedResult && (
          <div className="overflow-y-auto overflow-x-auto flex-1 min-h-0">
            <table
              ref={detailTableRef}
              data-sheet-native-group="true"
              className="w-full border-collapse text-left text-[11px]"
            >
              <thead className="bg-slate-100 border-b border-slate-300 text-slate-700 font-bold sticky top-0 z-10">
                <tr>
                  <th className="py-2 px-3 min-w-[220px]">
                    구분 (
                    {groupPrefs.config.groupByCols
                      .map((id) => STDCOST0008_GROUP_FIELDS.find((f) => f.id === id)?.label ?? id)
                      .join(" → ")}
                    )
                  </th>
                  <th className="py-2 px-2 text-right w-20">실적건수</th>
                  <th className="py-2 px-2 text-right w-20">품목수</th>
                  <th className="py-2 px-2.5 text-right w-24">생산수량</th>
                  <th className="py-2 px-2.5 text-right w-24 bg-emerald-50/70 text-emerald-900">양품수량</th>
                  <th className="py-2 px-2 text-right w-20 text-rose-700">불량수량</th>
                  <th className="py-2 px-2.5 text-right w-24 bg-amber-50/70 text-amber-900">작업시간(hr)</th>
                  <th className="py-2 px-2 text-right w-20">투입인원</th>
                  <th className="py-2 px-2.5 text-right w-28 bg-indigo-50/80 text-indigo-950 font-extrabold">
                    투입공수(MH)
                  </th>
                  {groupPrefs.config.showSharePercent && (
                    <th className="py-2 px-2.5 text-center w-36">공수 비중(%)</th>
                  )}
                  <th className="py-2 px-2.5 text-right w-28">단위공수(MH/양품)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {(() => {
                  const renderSummaryNodes = (
                    nodes: SheetGroupNode<ErpWorkReportRowDTO>[]
                  ): React.ReactNode[] => {
                    const out: React.ReactNode[] = [];
                    for (const node of nodes) {
                      const hasChildren = node.children.length > 0;
                      const isCol = collapsedGroups.has(node.key);
                      const uniqueItemCount = new Set(node.items.map((x) => x.goodItemNo)).size;
                      const okSum = node.metrics.okQty?.sum ?? 0;
                      const procSum = node.metrics.procHour?.sum ?? 0;
                      const weightedUnitMh = okSum > 0 ? procSum / okSum : 0;

                      out.push(
                        <tr
                          key={`sum-${node.key}`}
                          onClick={() => hasChildren && toggleGroupCollapse(node.key)}
                          className={`transition ${
                            hasChildren
                              ? "bg-indigo-50/60 hover:bg-indigo-100/60 font-bold cursor-pointer"
                              : node.depth > 0
                              ? "bg-white hover:bg-slate-50"
                              : "bg-white hover:bg-emerald-50/35"
                          }`}
                        >
                          <td
                            className="py-1.5 px-3 font-bold text-slate-900"
                            style={{ paddingLeft: `${12 + node.depth * 20}px` }}
                          >
                            <span className="inline-flex items-center gap-1.5">
                              {hasChildren ? (
                                isCol ? (
                                  <ChevronRight className="size-3.5 text-indigo-600" />
                                ) : (
                                  <ChevronDown className="size-3.5 text-indigo-600" />
                                )
                              ) : (
                                <span className="size-1.5 rounded-full bg-[#009966]" />
                              )}
                              <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 border border-slate-200 text-slate-600 font-semibold">
                                {node.fieldLabel}
                              </span>
                              <span>{node.label}</span>
                            </span>
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono text-slate-700">
                            {node.rowCount.toLocaleString()}건
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono text-slate-600">
                            {uniqueItemCount.toLocaleString()}종
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono text-slate-700">
                            {formatMetricNumber(node.metrics.prodQty?.value ?? 0, 0)}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono font-bold text-emerald-900 bg-emerald-50/30">
                            {formatMetricNumber(node.metrics.okQty?.value ?? 0, 0)}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono text-rose-700">
                            {formatMetricNumber(node.metrics.badQty?.value ?? 0, 0)}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono font-bold text-amber-900 bg-amber-50/30">
                            {formatMetricNumber(node.metrics.workHour?.value ?? 0, 2)}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono text-slate-700">
                            {formatMetricNumber(node.metrics.workerQty?.value ?? 0, 1)}명
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono font-extrabold text-indigo-900 bg-indigo-50/40">
                            {formatMetricNumber(node.metrics.procHour?.value ?? 0, 2)} MH
                          </td>
                          {groupPrefs.config.showSharePercent && (
                            <td className="py-1.5 px-2.5">
                              <div className="flex items-center gap-1.5">
                                <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${
                                      node.depth === 0 ? "bg-[#009966]" : "bg-indigo-500"
                                    }`}
                                    style={{ width: `${Math.min(100, Math.max(2, node.sharePercent))}%` }}
                                  />
                                </div>
                                <span className="font-mono text-[10.5px] font-bold text-slate-700 w-10 text-right">
                                  {node.sharePercent.toFixed(1)}%
                                </span>
                              </div>
                            </td>
                          )}
                          <td className="py-1.5 px-2.5 text-right font-mono text-slate-700">
                            {weightedUnitMh.toLocaleString("ko-KR", { maximumFractionDigits: 4 })}
                          </td>
                        </tr>
                      );

                      if (hasChildren && !isCol) {
                        out.push(...renderSummaryNodes(node.children));
                      }
                    }
                    return out;
                  };

                  if (groupedResult.nodes.length === 0) {
                    return (
                      <tr>
                        <td colSpan={groupPrefs.config.showSharePercent ? 11 : 10} className="py-10 text-center text-slate-400">
                          {hasSearched
                            ? "집계할 생산실적 데이터가 없습니다."
                            : "상단 조회 조건을 확인한 후 [SP 조회] 버튼을 클릭해 주세요."}
                        </td>
                      </tr>
                    );
                  }
                  return renderSummaryNodes(groupedResult.nodes);
                })()}
              </tbody>
              {groupPrefs.config.showGrandTotal && groupedResult.grandTotal.rowCount > 0 && (
                <tfoot className="sticky bottom-0 z-10 bg-slate-900 text-white font-extrabold">
                  <tr>
                    <td className="py-2 px-3">총합계 (TOTAL)</td>
                    <td className="py-2 px-2 text-right font-mono">
                      {groupedResult.grandTotal.rowCount.toLocaleString()}건
                    </td>
                    <td className="py-2 px-2 text-right font-mono">
                      {(data?.totals.uniqueGoodItemCount ?? 0).toLocaleString()}종
                    </td>
                    <td className="py-2 px-2.5 text-right font-mono">
                      {formatMetricNumber(groupedResult.grandTotal.metrics.prodQty?.value ?? 0, 0)}
                    </td>
                    <td className="py-2 px-2.5 text-right font-mono text-emerald-300">
                      {formatMetricNumber(groupedResult.grandTotal.metrics.okQty?.value ?? 0, 0)}
                    </td>
                    <td className="py-2 px-2 text-right font-mono text-rose-300">
                      {formatMetricNumber(groupedResult.grandTotal.metrics.badQty?.value ?? 0, 0)}
                    </td>
                    <td className="py-2 px-2.5 text-right font-mono text-amber-300">
                      {formatMetricNumber(groupedResult.grandTotal.metrics.workHour?.value ?? 0, 2)}
                    </td>
                    <td className="py-2 px-2 text-right font-mono">
                      {formatMetricNumber(groupedResult.grandTotal.metrics.workerQty?.value ?? 0, 1)}명
                    </td>
                    <td className="py-2 px-2.5 text-right font-mono text-indigo-200">
                      {formatMetricNumber(groupedResult.grandTotal.metrics.procHour?.value ?? 0, 2)} MH
                    </td>
                    {groupPrefs.config.showSharePercent && (
                      <td className="py-2 px-2.5 text-right font-mono">100.0%</td>
                    )}
                    <td className="py-2 px-2.5 text-right font-mono">
                      {((groupedResult.grandTotal.metrics.okQty?.sum ?? 0) > 0
                        ? (groupedResult.grandTotal.metrics.procHour?.sum ?? 0) /
                          (groupedResult.grandTotal.metrics.okQty?.sum ?? 1)
                        : 0
                      ).toLocaleString("ko-KR", { maximumFractionDigits: 4 })}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}

        {/* 탭 1: ERP 생산실적(작업일보) 건별 내역 그리드 (기본 상세 OR 상세+그룹 소계) */}
        {activeTab === "DETAIL" && (!isGroupActive || groupPrefs.config.viewMode === "subtotal") && (
          <div className="overflow-y-auto overflow-x-hidden flex-1 min-h-0">
            <table
              ref={detailTableRef}
              data-sheet-native-group="true"
              className="w-full table-fixed border-collapse text-left text-[11px]"
            >
              <thead className="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold sticky top-0 z-10">
                <tr>
                  <th className="w-[28px] py-1.5 px-1 text-center">선택</th>
                  <th className="w-[5.5%] py-1.5 px-1.5 text-center">작업일</th>
                  <th className="w-[9.5%] py-1.5 px-1.5">부서 / 워크센터</th>
                  <th className="w-[7%] py-1.5 px-1.5">작업지시번호</th>
                  <th className="w-[5.5%] py-1.5 px-1 text-center">공정/작업자</th>
                  <th className="w-[6%] py-1.5 px-1.5 bg-indigo-50/60 text-indigo-950">생산품번</th>
                  <th className="w-[14.5%] py-1.5 px-1.5 bg-indigo-50/60 text-indigo-950">생산품명 (규격/분류)</th>
                  <th className="w-[6%] py-1.5 px-1.5 text-center bg-indigo-50/60 text-indigo-950">실LOT</th>
                  <th className="w-[3.5%] py-1.5 px-1 text-center">단위</th>
                  <th className="w-[5.5%] py-1.5 px-1.5 text-right">지시/생산</th>
                  <th className="w-[5.5%] py-1.5 px-1.5 text-right font-extrabold text-emerald-900 bg-emerald-50/60">
                    양품수량
                  </th>
                  <th className="w-[6%] py-1.5 px-1 text-center">작업시간대</th>
                  <th className="w-[5%] py-1.5 px-1.5 text-right bg-amber-50/60 text-amber-900">
                    시간(hr)
                  </th>
                  <th className="w-[3.5%] py-1.5 px-1 text-right">인원</th>
                  <th className="w-[5.5%] py-1.5 px-1.5 text-right font-extrabold text-indigo-900 bg-indigo-50/60">
                    공수(MH)
                  </th>
                  <th className="w-[5%] py-1.5 px-1.5 text-right">단위공수</th>
                  <th className="w-[4.5%] py-1.5 px-1 text-center">입고/투입</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 leading-tight">
                {(() => {
                  const renderDetailRow = (row: ErpWorkReportRowDTO) => {
                    const summaryKey = `${row.goodItemNo}__${row.procName || "DEFAULT"}__${
                      row.workCenterSeq || row.workCenterName || "WC"
                    }`;
                    const isChecked = selectedSummaryKeys.has(summaryKey);

                    return (
                      <tr
                        key={row.rowKey}
                        onClick={() => toggleSummarySelection(summaryKey)}
                        className={`cursor-pointer transition ${
                          isChecked
                            ? "bg-indigo-50/70 hover:bg-indigo-50"
                            : "hover:bg-slate-50/80"
                        }`}
                      >
                        <td
                          className="py-1 px-1 text-center"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleSummarySelection(summaryKey)}
                            className="size-3 accent-indigo-600 cursor-pointer"
                          />
                        </td>
                        <td className="py-1 px-1.5 text-center font-mono text-slate-700">
                          {row.workDate}
                        </td>
                        <td
                          className="py-1 px-1.5 text-slate-700 truncate"
                          title={`${row.deptName || row.factUnitName} · ${row.workCenterName}`}
                        >
                          <span className="font-semibold">{row.deptName || row.factUnitName}</span>
                          {row.workCenterName && (
                            <span className="ml-1 text-[10px] text-slate-500">· {row.workCenterName}</span>
                          )}
                        </td>
                        <td
                          className="py-1 px-1.5 font-mono font-semibold text-slate-800 truncate"
                          title={row.workOrderNo}
                        >
                          {row.workOrderNo}
                        </td>
                        <td
                          className="py-1 px-1 text-center truncate"
                          title={`${row.procName || "-"} / ${row.empName || "-"}`}
                        >
                          <span className="px-1 py-0.2 rounded bg-slate-100 text-slate-700 font-bold text-[10px]">
                            {row.procName || "-"}
                          </span>{" "}
                          <span className="text-[10px] text-slate-600">{row.empName || ""}</span>
                        </td>
                        <td
                          className="py-1 px-1.5 font-mono font-bold text-indigo-700 bg-indigo-50/20 truncate"
                          title={row.goodItemNo}
                        >
                          {row.goodItemNo}
                        </td>
                        <td
                          className="py-1 px-1.5 bg-indigo-50/20 truncate"
                          title={`${row.goodItemName} | 규격: ${row.goodItemSpec || "-"} | 소분류: ${row.goodItemSClassName || "-"}`}
                        >
                          <span className="font-bold text-slate-900">{row.goodItemName}</span>
                          {row.goodItemSpec && (
                            <span className="ml-1 text-[10px] text-slate-500">({row.goodItemSpec})</span>
                          )}
                        </td>
                        <td
                          className="py-1 px-1.5 text-center font-mono text-slate-700 bg-indigo-50/20 truncate"
                          title={row.realLotNo}
                        >
                          {row.realLotNo || "-"}
                        </td>
                        <td className="py-1 px-1 text-center font-mono text-slate-700">
                          {row.prodUnitName}
                        </td>
                        <td
                          className="py-1 px-1.5 text-right font-mono text-slate-600 truncate"
                          title={`지시: ${row.orderQty.toLocaleString()} / 생산: ${row.prodQty.toLocaleString()} / 불량: ${row.badQty}`}
                        >
                          {row.prodQty.toLocaleString()}
                        </td>
                        <td className="py-1 px-1.5 text-right font-mono font-extrabold text-emerald-900 bg-emerald-50/30 truncate">
                          {row.okQty.toLocaleString()}
                        </td>
                        <td className="py-1 px-1 text-center font-mono text-[10px] text-slate-500 truncate">
                          {row.workStartTime && row.workEndTime
                            ? `${row.workStartTime}~${row.workEndTime}`
                            : "-"}
                        </td>
                        <td className="py-1 px-1.5 text-right font-mono font-bold text-amber-900 bg-amber-50/30 truncate">
                          {row.workHour.toLocaleString()}
                        </td>
                        <td className="py-1 px-1 text-right font-mono text-slate-700">
                          {row.workerQty}명
                        </td>
                        <td className="py-1 px-1.5 text-right font-mono font-extrabold text-indigo-900 bg-indigo-50/30 truncate">
                          {row.procHour.toLocaleString()}
                        </td>
                        <td className="py-1 px-1.5 text-right font-mono text-slate-700 truncate">
                          {row.unitProcHour.toLocaleString(undefined, {
                            maximumFractionDigits: 3,
                          })}
                        </td>
                        <td
                          className="py-1 px-1 text-center"
                          title={row.remark || undefined}
                        >
                          <span
                            className={`px-1 py-0.5 rounded text-[9px] font-bold ${
                              row.isGoodIn === "1"
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            {row.isMatInput === "1" ? "투Y" : "투N"}/
                            {row.isGoodIn === "1" ? "입Y" : "입N"}
                          </span>
                        </td>
                      </tr>
                    );
                  };

                  if (!isGroupActive || !groupedResult) {
                    return (data?.rows ?? []).map(renderDetailRow);
                  }

                  const renderSubtotalTree = (
                    nodes: SheetGroupNode<ErpWorkReportRowDTO>[]
                  ): React.ReactNode[] => {
                    const out: React.ReactNode[] = [];
                    for (const node of nodes) {
                      const isCol = collapsedGroups.has(node.key);
                      const okSum = node.metrics.okQty?.sum ?? 0;
                      const procSum = node.metrics.procHour?.sum ?? 0;
                      const weightedUnit = okSum > 0 ? procSum / okSum : 0;

                      // 그룹 헤더 행
                      out.push(
                        <tr
                          key={`ghdr-${node.key}`}
                          onClick={() => toggleGroupCollapse(node.key)}
                          className={`cursor-pointer border-y border-slate-200 ${
                            node.depth === 0
                              ? "bg-indigo-50/90 hover:bg-indigo-100/80"
                              : "bg-slate-100/85 hover:bg-slate-200/70"
                          }`}
                        >
                          <td
                            colSpan={17}
                            className="py-1.5 px-2.5 font-bold text-slate-900"
                            style={{ paddingLeft: `${10 + node.depth * 18}px` }}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5">
                                {isCol ? (
                                  <ChevronRight className="size-3.5 text-indigo-600" />
                                ) : (
                                  <ChevronDown className="size-3.5 text-indigo-600" />
                                )}
                                <span className="px-1.5 py-0.2 rounded bg-white border border-indigo-200 text-[10px] text-indigo-700 font-bold">
                                  {node.fieldLabel}
                                </span>
                                <span className="text-[11.5px] font-extrabold text-slate-900">
                                  {node.label}
                                </span>
                                <span className="font-mono text-[10.5px] text-slate-500">
                                  ({node.rowCount}건)
                                </span>
                                {groupPrefs.config.showSharePercent && (
                                  <span className="px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-800 font-mono text-[10px] font-bold">
                                    공수비중 {node.sharePercent.toFixed(1)}%
                                  </span>
                                )}
                              </span>
                              <span className="inline-flex flex-wrap items-center gap-2 font-mono text-[10.5px]">
                                <span className="text-emerald-800">
                                  양품 <strong>{formatMetricNumber(node.metrics.okQty?.value ?? 0, 0)}</strong>
                                </span>
                                <span className="text-amber-800">
                                  시간 <strong>{formatMetricNumber(node.metrics.workHour?.value ?? 0, 2)} hr</strong>
                                </span>
                                <span className="text-indigo-900">
                                  공수 <strong>{formatMetricNumber(node.metrics.procHour?.value ?? 0, 2)} MH</strong>
                                </span>
                              </span>
                            </div>
                          </td>
                        </tr>
                      );

                      if (!isCol) {
                        if (node.children.length > 0) {
                          out.push(...renderSubtotalTree(node.children));
                        } else {
                          out.push(...node.items.map(renderDetailRow));
                        }
                      }

                      // 그룹 소계 행
                      out.push(
                        <tr
                          key={`gsub-${node.key}`}
                          className={`font-bold border-b border-slate-300 ${
                            node.depth === 0
                              ? "bg-amber-50/85 text-amber-950"
                              : "bg-slate-100/90 text-slate-800"
                          }`}
                        >
                          <td
                            colSpan={9}
                            className="py-1.5 px-2.5 text-right"
                            style={{ paddingLeft: `${10 + node.depth * 18}px` }}
                          >
                            <span className="inline-flex items-center gap-1.5">
                              <span className="px-1.5 py-0.2 rounded bg-amber-200/80 text-amber-950 text-[10px] font-extrabold">
                                소계
                              </span>
                              <span>
                                {node.pathLabels.join(" > ")} ({node.rowCount}건
                                {groupPrefs.config.showSharePercent
                                  ? ` · 비중 ${node.sharePercent.toFixed(1)}%`
                                  : ""}
                                )
                              </span>
                            </span>
                          </td>
                          <td className="py-1.5 px-1.5 text-right font-mono">
                            {formatMetricNumber(node.metrics.prodQty?.value ?? 0, 0)}
                          </td>
                          <td className="py-1.5 px-1.5 text-right font-mono font-extrabold text-emerald-900">
                            {formatMetricNumber(node.metrics.okQty?.value ?? 0, 0)}
                          </td>
                          <td className="py-1.5 px-1 text-center text-[10px] text-slate-400">-</td>
                          <td className="py-1.5 px-1.5 text-right font-mono font-extrabold text-amber-900">
                            {formatMetricNumber(node.metrics.workHour?.value ?? 0, 2)}
                          </td>
                          <td className="py-1.5 px-1 text-right font-mono">
                            {formatMetricNumber(node.metrics.workerQty?.value ?? 0, 1)}명
                          </td>
                          <td className="py-1.5 px-1.5 text-right font-mono font-extrabold text-indigo-900">
                            {formatMetricNumber(node.metrics.procHour?.value ?? 0, 2)}
                          </td>
                          <td className="py-1.5 px-1.5 text-right font-mono">
                            {weightedUnit.toLocaleString("ko-KR", { maximumFractionDigits: 3 })}
                          </td>
                          <td className="py-1.5 px-1 text-center text-[10px] text-slate-400">-</td>
                        </tr>
                      );
                    }
                    return out;
                  };

                  return renderSubtotalTree(groupedResult.nodes);
                })()}
                {!isLoading && (data?.rows ?? []).length === 0 && (
                  <tr>
                    <td colSpan={17} className="py-10 text-center text-slate-400">
                      {hasSearched
                        ? "해당 조건에 조회된 ERP 생산실적(작업일보) 내역이 없습니다."
                        : "상단 작업일 기간 및 생산사업장 조건을 확인한 후 [SP 조회] 버튼을 클릭하면 ERP 생산실적(_SPDSFCWorkReportQuery)을 조회합니다."}
                    </td>
                  </tr>
                )}
              </tbody>
              {isGroupActive &&
                groupedResult &&
                groupPrefs.config.showGrandTotal &&
                groupedResult.grandTotal.rowCount > 0 && (
                  <tfoot className="sticky bottom-0 z-10 bg-slate-900 text-white font-extrabold">
                    <tr>
                      <td colSpan={9} className="py-2 px-3 text-right">
                        총합계 (TOTAL · {groupedResult.grandTotal.rowCount.toLocaleString()}건)
                      </td>
                      <td className="py-2 px-1.5 text-right font-mono">
                        {formatMetricNumber(groupedResult.grandTotal.metrics.prodQty?.value ?? 0, 0)}
                      </td>
                      <td className="py-2 px-1.5 text-right font-mono text-emerald-300">
                        {formatMetricNumber(groupedResult.grandTotal.metrics.okQty?.value ?? 0, 0)}
                      </td>
                      <td className="py-2 px-1 text-center">-</td>
                      <td className="py-2 px-1.5 text-right font-mono text-amber-300">
                        {formatMetricNumber(groupedResult.grandTotal.metrics.workHour?.value ?? 0, 2)}
                      </td>
                      <td className="py-2 px-1 text-right font-mono">
                        {formatMetricNumber(groupedResult.grandTotal.metrics.workerQty?.value ?? 0, 1)}명
                      </td>
                      <td className="py-2 px-1.5 text-right font-mono text-indigo-200">
                        {formatMetricNumber(groupedResult.grandTotal.metrics.procHour?.value ?? 0, 2)}
                      </td>
                      <td className="py-2 px-1.5 text-right font-mono">
                        {((groupedResult.grandTotal.metrics.okQty?.sum ?? 0) > 0
                          ? (groupedResult.grandTotal.metrics.procHour?.sum ?? 0) /
                            (groupedResult.grandTotal.metrics.okQty?.sum ?? 1)
                          : 0
                        ).toLocaleString("ko-KR", { maximumFractionDigits: 3 })}
                      </td>
                      <td className="py-2 px-1 text-center text-[10px]">100%</td>
                    </tr>
                  </tfoot>
                )}
            </table>
          </div>
        )}

        {/* 탭 2: 품목·공정별 생산공수 집계 및 표준공수 비교 그리드 */}
        {activeTab === "ROUTING_SUMMARY" && (
          <div className="overflow-y-auto overflow-x-hidden flex-1 min-h-0">
            <table className="w-full table-fixed border-collapse text-left text-[11px]">
              <thead className="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold sticky top-0 z-10">
                <tr>
                  <th className="w-[28px] py-1.5 px-1 text-center">선택</th>
                  <th className="w-[6.5%] py-1.5 px-1.5 bg-indigo-50/60 text-indigo-950">생산품번</th>
                  <th className="w-[17%] py-1.5 px-1.5 bg-indigo-50/60 text-indigo-950">생산품명 / 규격</th>
                  <th className="w-[3.5%] py-1.5 px-1 text-center">단위</th>
                  <th className="w-[12%] py-1.5 px-1.5">공정 / 워크센터</th>
                  <th className="w-[6%] py-1.5 px-1.5 text-right">실적건수</th>
                  <th className="w-[6.5%] py-1.5 px-1.5 text-right">총양품량</th>
                  <th className="w-[4.5%] py-1.5 px-1 text-right">수율</th>
                  <th className="w-[6.5%] py-1.5 px-1.5 text-right">총작업(hr)</th>
                  <th className="w-[4.5%] py-1.5 px-1 text-right">인원</th>
                  <th className="w-[6.5%] py-1.5 px-1.5 text-right">총공수(MH)</th>
                  <th className="w-[6.5%] py-1.5 px-1.5 text-right bg-amber-50/60 text-amber-900">
                    단위작업(MCH)
                  </th>
                  <th className="w-[6.5%] py-1.5 px-1.5 text-right bg-emerald-50/60 text-emerald-900">
                    단위공수(MH)
                  </th>
                  <th className="w-[6%] py-1.5 px-1.5 text-right bg-indigo-50/60 text-indigo-900">
                    현행표준
                  </th>
                  <th className="w-[5.5%] py-1.5 px-1.5 text-center">상태</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 leading-tight">
                {(data?.routingSummaries ?? []).map((r) => {
                  const isChecked = selectedSummaryKeys.has(r.summaryKey);

                  return (
                    <tr
                      key={r.summaryKey}
                      onClick={() => toggleSummarySelection(r.summaryKey)}
                      className={`cursor-pointer transition ${
                        isChecked
                          ? "bg-indigo-50/70 hover:bg-indigo-50"
                          : "hover:bg-slate-50/80"
                      }`}
                    >
                      <td
                        className="py-1 px-2 text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleSummarySelection(r.summaryKey)}
                          className="size-3 accent-indigo-600 cursor-pointer"
                        />
                      </td>
                      <td className="py-1 px-2 font-mono font-bold text-indigo-700 bg-indigo-50/15">
                        {r.goodItemNo}
                      </td>
                      <td className="py-1 px-2 bg-indigo-50/15">
                        <span className="font-bold text-slate-900">{r.goodItemName}</span>
                        {r.goodItemSpec && (
                          <span className="ml-1.5 text-[10px] text-slate-500">
                            ({r.goodItemSpec})
                          </span>
                        )}
                      </td>
                      <td className="py-1 px-1.5 text-center font-mono text-slate-700">
                        {r.prodUnitName}
                      </td>
                      <td className="py-1 px-2 text-slate-700">
                        <span className="font-bold text-slate-800">{r.procName || "공정"}</span>
                        <span className="ml-1 text-[10px] text-slate-500">
                          · {r.workCenterName}
                        </span>
                      </td>
                      <td className="py-1 px-1.5 text-right font-mono text-slate-600">
                        {r.reportCount}건 ({r.workOrderCount}지시)
                      </td>
                      <td className="py-1 px-2 text-right font-mono font-bold text-slate-900">
                        {r.totalOkQty.toLocaleString()}
                      </td>
                      <td className="py-1 px-1.5 text-right font-mono text-emerald-700 font-bold">
                        {r.yieldRate}%
                      </td>
                      <td className="py-1 px-2 text-right font-mono font-semibold text-slate-800">
                        {r.totalWorkHour.toLocaleString()} hr
                      </td>
                      <td className="py-1 px-1.5 text-right font-mono text-slate-600">
                        {r.avgWorkerQty}명
                      </td>
                      <td className="py-1 px-2 text-right font-mono font-bold text-slate-900">
                        {r.totalProcHour.toLocaleString()} MH
                      </td>
                      <td className="py-1 px-2 text-right font-mono font-extrabold text-amber-900 bg-amber-50/30">
                        {r.avgWorkHourPerUnit.toLocaleString(undefined, {
                          maximumFractionDigits: 5,
                        })}
                      </td>
                      <td className="py-1 px-2 text-right font-mono font-extrabold text-emerald-900 bg-emerald-50/30">
                        {r.avgProcHourPerUnit.toLocaleString(undefined, {
                          maximumFractionDigits: 5,
                        })}
                      </td>
                      <td className="py-1 px-2 text-right font-mono bg-indigo-50/30">
                        {r.stdWorkHours !== null ? (
                          <span className="font-bold text-indigo-700">
                            {r.stdWorkHours.toLocaleString(undefined, {
                              maximumFractionDigits: 5,
                            })}
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-400">미등록</span>
                        )}
                      </td>
                      <td className="py-1 px-2 text-center">
                        {r.isItemRegisteredInStd ? (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                            품목등록됨
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-bold">
                            신규연동대상
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {!isLoading && (data?.routingSummaries ?? []).length === 0 && (
                  <tr>
                    <td colSpan={15} className="py-10 text-center text-slate-400">
                      {hasSearched
                        ? "해당 기간에 집계된 품목·공정별 생산공수 내역이 없습니다."
                        : "상단 작업일 기간 및 조건을 확인한 후 [SP 조회] 버튼을 클릭하면 품목·공정별 생산공수를 집계합니다."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 사용자 화면 설정 (부서별·워크센터별·다단계 작업공수 소계/집계) 모달 */}
      <SheetGroupConfigModal
        open={isGroupModalOpen}
        title="ERP 생산실적 화면 설정 · 부서/워크센터별 소계·집계"
        groupOptions={STDCOST0008_GROUP_FIELDS.map((f) => ({ id: f.id, label: f.label }))}
        metricOptions={STDCOST0008_METRIC_FIELDS.map((m) => ({
          id: m.id,
          label: m.label,
          unit: m.unit,
          defaultOp: m.defaultOp,
        }))}
        builtinPresets={STDCOST0008_BUILTIN_PRESETS}
        savedViews={groupPrefs.savedViews}
        config={groupPrefs.config}
        onApply={(nextCfg) => {
          groupPrefs.setConfig(nextCfg);
          setCollapsedGroups(new Set());
          if (nextCfg.viewMode === "none" || nextCfg.groupByCols.length === 0) {
            showToast("기본 상세 목록 보기로 전환했습니다.");
          } else {
            const labels = nextCfg.groupByCols
              .map((id) => STDCOST0008_GROUP_FIELDS.find((f) => f.id === id)?.label ?? id)
              .join(" → ");
            showToast(
              `화면 설정 적용: [${labels}] ${
                nextCfg.viewMode === "summary" ? "집계 요약" : "상세 + 소계"
              } 보기`
            );
          }
        }}
        onSavePreset={(name, cfg) => {
          groupPrefs.savePreset(name, cfg);
          showToast(`나만의 화면 설정 [${name}]이 저장되었습니다.`);
        }}
        onDeletePreset={(id) => {
          groupPrefs.deletePreset(id);
          showToast("저장된 화면 설정을 삭제했습니다.");
        }}
        onClose={() => setIsGroupModalOpen(false)}
      />
    </div>
  );
}

