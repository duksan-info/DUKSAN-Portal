"use client";

import * as React from "react";
import {
  Calculator,
  CheckCircle2,
  Database,
  DownloadCloud,
  Layers,
  RefreshCw,
  Search,
  TrendingUp,
} from "lucide-react";
import {
  applyErpItemCostToStdCostVersion,
  getStdCost0009Data,
  type ErpItemCostSummaryRow,
  type StdCost0009PageData,
} from "@/app/actions/stdcost/stdcost-0009";
import { cn } from "@/lib/utils";

function fmtNum(n: number | null | undefined, digits = 0) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "-";
  return Number(n).toLocaleString("ko-KR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  });
}

function formatYM(ym: string) {
  if (!ym || ym.length !== 6) return ym || "-";
  return `${ym.slice(0, 4)}-${ym.slice(4, 6)}`;
}

const CATEGORY_BADGE: Record<
  string,
  { bg: string; text: string }
> = {
  MAT: {
    bg: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800",
    text: "재료비",
  },
  LABOR: {
    bg: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800",
    text: "노무비",
  },
  OSP: {
    bg: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800",
    text: "외주가공비",
  },
  OVERHEAD_DIRECT: {
    bg: "bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-800",
    text: "직접경비",
  },
  OVERHEAD_INDIRECT: {
    bg: "bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
    text: "간접경비",
  },
};

export function Stdcost0009Screen() {
  const [data, setData] = React.useState<StdCost0009PageData | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [syncing, setSyncing] = React.useState(false);
  const [hasQueried, setHasQueried] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [toast, setToast] = React.useState<string | null>(null);

  const [activeTab, setActiveTab] = React.useState<"DETAIL" | "SUMMARY">(
    "DETAIL"
  );

  // Search filter state matching _SESMZItemListQuery XML parameters
  const [versionCode, setVersionCode] = React.useState<string>("");
  const [costYMFr, setCostYMFr] = React.useState("202609");
  const [costYMTo, setCostYMTo] = React.useState("202609");
  const [assetSeq, setAssetSeq] = React.useState("ALL");
  const [costAccSeq, setCostAccSeq] = React.useState("ALL");
  const [costCategoryFilter, setCostCategoryFilter] = React.useState("ALL");
  const [itemNo, setItemNo] = React.useState("");
  const [itemName, setItemName] = React.useState("");
  const [costAccName, setCostAccName] = React.useState("");

  // Selected items for standard cost / variance sync
  const [selectedItemNos, setSelectedItemNos] = React.useState<Set<string>>(
    new Set()
  );

  const showToast = React.useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 4000);
  }, []);

  const loadData = React.useCallback(
    async (override?: { versionCode?: string; metaOnly?: boolean; ym?: string }) => {
      setLoading(true);
      setError(null);
      try {
        const res = await getStdCost0009Data({
          versionCode: override?.versionCode ?? (versionCode || undefined),
          costYM: override?.ym ?? costYMTo,
          costYMFr: override?.ym ?? costYMFr,
          costYMTo: override?.ym ?? costYMTo,
          assetSeq,
          costAccSeq,
          costCategoryFilter,
          itemNo,
          itemName,
          costAccName,
          metaOnly: override?.metaOnly ?? false,
        });
        setData(res);
        if (res.selectedVersionCode && !versionCode) {
          setVersionCode(res.selectedVersionCode);
        }
        if (override?.metaOnly && res.latestCostYM) {
          setCostYMFr(res.latestCostYM);
          setCostYMTo(res.latestCostYM);
        }
        if (!override?.metaOnly) {
          setHasQueried(true);
          setSelectedItemNos(new Set());
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "ERP 제품별 계정별 원가 데이터를 불러오는 중 오류가 발생했습니다."
        );
      } finally {
        setLoading(false);
      }
    },
    [
      versionCode,
      costYMFr,
      costYMTo,
      assetSeq,
      costAccSeq,
      costCategoryFilter,
      itemNo,
      itemName,
      costAccName,
    ]
  );

  // Load metadata only on screen open (do not auto-query on open)
  React.useEffect(() => {
    void loadData({ metaOnly: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleToggleItem = (no: string) => {
    setSelectedItemNos((prev) => {
      const next = new Set(prev);
      if (next.has(no)) next.delete(no);
      else next.add(no);
      return next;
    });
  };

  const handleSelectAllItems = () => {
    if (!data) return;
    if (selectedItemNos.size === data.itemSummaries.length) {
      setSelectedItemNos(new Set());
    } else {
      setSelectedItemNos(new Set(data.itemSummaries.map((i) => i.itemNo)));
    }
  };

  const handleSyncToStdCost = async (targetItems?: ErpItemCostSummaryRow[]) => {
    if (!data?.selectedVersionCode) {
      setError("연동할 표준원가 버전을 먼저 선택해 주세요.");
      return;
    }
    const list =
      targetItems ??
      data.itemSummaries.filter((r) => selectedItemNos.has(r.itemNo));
    if (list.length === 0) {
      setError("표준원가 및 차이분석에 반영할 품목을 1건 이상 선택해 주세요.");
      return;
    }

    setSyncing(true);
    setError(null);
    try {
      const res = await applyErpItemCostToStdCostVersion({
        versionCode: data.selectedVersionCode,
        yearMonth: costYMTo,
        items: list.map((r) => ({
          itemNo: r.itemNo,
          itemName: r.itemName,
          assetName: r.assetName,
          prodQty: r.prodQty > 0 ? r.prodQty : r.inQty,
          unitActualCost: r.unitActualCost,
          unitMatCost: r.unitMatCost,
          unitLaborCost: r.unitLaborCost,
          unitOspCost: r.unitOspCost,
          unitOverheadCost: r.unitOverheadCost,
        })),
      });
      showToast(
        `[${data.selectedVersionCode}] 버전에 품목단가 ${res.syncedItemCount}건 및 실제원가 차이분석(${res.yearMonth}) ${res.syncedVarianceCount}건이 반영되었습니다.`
      );
      setSelectedItemNos(new Set());
      await loadData({ versionCode: data.selectedVersionCode, metaOnly: false });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "표준원가 버전 연동 중 오류가 발생했습니다."
      );
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="w-full max-w-none flex h-full flex-col gap-1.5 overflow-hidden p-2 text-[11px]">
      {/* Top Header + Inline KPI Summary */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
            <Database className="size-3" />
            STDCOST_0009
          </span>
          <h1 className="text-[12px] font-bold text-slate-900 dark:text-slate-100">
            ERP 제품별 계정별 원가 조회
          </h1>
          <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
            _SESMZItemListQuery (PgmSeq=697)
          </span>
          <div className="hidden xl:flex items-center gap-1.5 text-[10px] border-l border-slate-200 pl-2">
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">
              원장 <strong>{fmtNum(data?.summary.totalRows ?? 0)}</strong>행 / 품목{" "}
              <strong>{fmtNum(data?.summary.distinctItemCount ?? 0)}</strong>개
            </span>
            <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-indigo-800">
              당월제조원가{" "}
              <strong className="font-mono">
                {fmtNum(data?.summary.totalProdCost ?? 0)}
              </strong>
              원
            </span>
            <span className="rounded bg-blue-50 px-1.5 py-0.5 text-blue-800">
              재료비{" "}
              <strong className="font-mono">
                {fmtNum(data?.summary.totalMatCost ?? 0)}
              </strong>
            </span>
            <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-800">
              노무비{" "}
              <strong className="font-mono">
                {fmtNum(data?.summary.totalLaborCost ?? 0)}
              </strong>
            </span>
            <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-800">
              외주+경비{" "}
              <strong className="font-mono">
                {fmtNum(
                  (data?.summary.totalOspCost ?? 0) +
                    (data?.summary.totalOverheadCost ?? 0)
                )}
              </strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
            연동 버전:
          </span>
          <select
            value={versionCode}
            onChange={(e) => {
              const nextCode = e.target.value;
              setVersionCode(nextCode);
              void loadData({ versionCode: nextCode, metaOnly: !hasQueried });
            }}
            className="h-6 rounded border border-slate-300 bg-white px-1.5 text-[11px] font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none"
          >
            {data?.versions.map((v) => (
              <option key={v.versionCode} value={v.versionCode}>
                {v.versionCode} ({v.versionName})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void loadData({ metaOnly: false })}
            disabled={loading}
            className="inline-flex h-6 items-center gap-1 rounded bg-indigo-600 px-2.5 text-[11px] font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={cn("size-3", loading && "animate-spin")} />
            조회
          </button>
        </div>
      </div>

      {/* Toast & Error */}
      {toast && (
        <div className="shrink-0 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-medium text-emerald-800">
          <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" />
          <span>{toast}</span>
        </div>
      )}
      {error && (
        <div className="shrink-0 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1 text-[11px] font-medium text-rose-700">
          {error}
        </div>
      )}

      {/* Single-Row Compact Filter Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void loadData({ metaOnly: false });
        }}
        className="shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 shadow-xs flex flex-wrap items-center gap-x-2.5 gap-y-1"
      >
        <div className="flex items-center gap-1">
          <label className="text-[10px] font-semibold text-slate-600 whitespace-nowrap">
            원가년월
          </label>
          <select
            value={costYMFr}
            onChange={(e) => {
              setCostYMFr(e.target.value);
              if (e.target.value > costYMTo) setCostYMTo(e.target.value);
            }}
            className="h-6 rounded border border-slate-300 bg-white px-1.5 text-[11px] font-mono"
          >
            {(data?.availableCostYMs?.length
              ? data.availableCostYMs
              : ["202609", "202608", "202607"]
            ).map((ym) => (
              <option key={ym} value={ym}>
                {formatYM(ym)}
              </option>
            ))}
          </select>
          <span className="text-slate-400">~</span>
          <select
            value={costYMTo}
            onChange={(e) => setCostYMTo(e.target.value)}
            className="h-6 rounded border border-slate-300 bg-white px-1.5 text-[11px] font-mono"
          >
            {(data?.availableCostYMs?.length
              ? data.availableCostYMs
              : ["202609", "202608", "202607"]
            ).map((ym) => (
              <option key={ym} value={ym}>
                {formatYM(ym)}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1">
          <label className="text-[10px] font-semibold text-slate-600 whitespace-nowrap">
            자산분류
          </label>
          <select
            value={assetSeq}
            onChange={(e) => setAssetSeq(e.target.value)}
            className="h-6 rounded border border-slate-300 bg-white px-1.5 text-[11px]"
          >
            <option value="ALL">전체</option>
            {data?.assetOptions.map((a) => (
              <option key={a.assetSeq} value={String(a.assetSeq)}>
                {a.assetName}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1">
          <label className="text-[10px] font-semibold text-slate-600 whitespace-nowrap">
            원가성격
          </label>
          <select
            value={costCategoryFilter}
            onChange={(e) => setCostCategoryFilter(e.target.value)}
            className="h-6 rounded border border-slate-300 bg-white px-1.5 text-[11px]"
          >
            <option value="ALL">전체</option>
            <option value="MAT">재료비</option>
            <option value="LABOR">노무비</option>
            <option value="OSP">외주가공비</option>
            <option value="OVERHEAD_DIRECT">직접경비</option>
            <option value="OVERHEAD_INDIRECT">간접경비</option>
          </select>
        </div>

        <div className="flex items-center gap-1">
          <label className="text-[10px] font-semibold text-slate-600 whitespace-nowrap">
            원가계정
          </label>
          <select
            value={costAccSeq}
            onChange={(e) => setCostAccSeq(e.target.value)}
            className="h-6 max-w-[170px] rounded border border-slate-300 bg-white px-1.5 text-[11px]"
          >
            <option value="ALL">전체 계정</option>
            {data?.costAccOptions.map((c) => (
              <option key={c.costAccSeq} value={String(c.costAccSeq)}>
                [{c.costAccSeq}] {c.costAccName}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1">
          <label className="text-[10px] font-semibold text-slate-600 whitespace-nowrap">
            제품번호
          </label>
          <input
            type="text"
            value={itemNo}
            onChange={(e) => setItemNo(e.target.value)}
            placeholder="예: 1003"
            className="h-6 w-24 rounded border border-slate-300 bg-white px-2 text-[11px]"
          />
        </div>

        <div className="flex items-center gap-1">
          <label className="text-[10px] font-semibold text-slate-600 whitespace-nowrap">
            제품명
          </label>
          <input
            type="text"
            value={itemName}
            onChange={(e) => setItemName(e.target.value)}
            placeholder="제품명..."
            className="h-6 w-28 rounded border border-slate-300 bg-white px-2 text-[11px]"
          />
        </div>

        <div className="flex items-center gap-1">
          <label className="text-[10px] font-semibold text-slate-600 whitespace-nowrap">
            계정명
          </label>
          <input
            type="text"
            value={costAccName}
            onChange={(e) => setCostAccName(e.target.value)}
            placeholder="원재료, 급여..."
            className="h-6 w-24 rounded border border-slate-300 bg-white px-2 text-[11px]"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="ml-auto inline-flex h-6 items-center gap-1 rounded bg-indigo-600 px-3 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
        >
          <Search className="size-3" />
          조회
        </button>
      </form>

      {/* Main Content Card with Tabs */}
      <div className="flex flex-1 min-h-0 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-1.5 dark:border-slate-800">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab("DETAIL")}
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition",
                activeTab === "DETAIL"
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
              )}
            >
              <Layers className="size-3" />
              1. 계정별 원가 원장 (_SESMZItemListQuery:{" "}
              {fmtNum(data?.rows.length ?? 0)}행)
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("SUMMARY")}
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition",
                activeTab === "SUMMARY"
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
              )}
            >
              <Calculator className="size-3" />
              2. 제품별 원가 집계 & 표준원가 비교/반영 (
              {fmtNum(data?.itemSummaries.length ?? 0)}개 품목)
            </button>
          </div>

          {activeTab === "SUMMARY" && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleSelectAllItems}
                className="rounded border border-slate-300 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {selectedItemNos.size === (data?.itemSummaries.length ?? 0) &&
                selectedItemNos.size > 0
                  ? "전체 선택 해제"
                  : "조회 품목 전체 선택"}
              </button>
              <button
                type="button"
                disabled={syncing || selectedItemNos.size === 0}
                onClick={() => void handleSyncToStdCost()}
                className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
              >
                <DownloadCloud className="size-3" />
                {syncing
                  ? "표준원가 반영 중..."
                  : `선택 품목 (${selectedItemNos.size}건) 표준원가·차이분석 반영`}
              </button>
            </div>
          )}
        </div>

        {/* Tab 1: Raw Account-Level Ledger */}
        {activeTab === "DETAIL" && (
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
            <table className="w-full table-fixed border-collapse text-left text-[11px]">
              <thead className="sticky top-0 z-10 bg-slate-100 text-[10px] font-bold text-slate-600 shadow-2xs dark:bg-slate-800 dark:text-slate-300">
                <tr className="divide-x divide-slate-200 dark:divide-slate-700">
                  <th className="w-[5%] px-1.5 py-1.5 text-center">년월</th>
                  <th className="w-[4.5%] px-1 py-1.5 text-center">분류</th>
                  <th className="w-[6%] px-1.5 py-1.5">제품번호</th>
                  <th className="w-[14%] px-1.5 py-1.5">제품명</th>
                  <th className="w-[5.5%] px-1.5 py-1.5 text-right">생산량</th>
                  <th className="w-[5.5%] px-1.5 py-1.5 text-right">입고량</th>
                  <th className="w-[4.5%] px-1 py-1.5 text-center">계정코드</th>
                  <th className="w-[13%] px-1.5 py-1.5">관리회계 계정과목</th>
                  <th className="w-[6%] px-1 py-1.5 text-center">원가성격</th>
                  <th className="w-[6%] px-1.5 py-1.5 text-right">전월재공</th>
                  <th className="w-[6.5%] px-1.5 py-1.5 text-right">당월투입액</th>
                  <th className="w-[5.5%] px-1.5 py-1.5 text-right">당월재공</th>
                  <th className="w-[5.5%] px-1.5 py-1.5 text-right">타계정</th>
                  <th className="w-[6.5%] px-1.5 py-1.5 text-right text-indigo-700 dark:text-indigo-300">
                    당월제조원가
                  </th>
                  <th className="w-[6%] px-1.5 py-1.5 text-right">단위계정원가</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {!hasQueried ? (
                  <tr>
                    <td
                      colSpan={15}
                      className="px-4 py-12 text-center text-xs text-slate-500"
                    >
                      원가년월 및 검색 조건을 확인한 뒤 우측 상단 또는 검색바의{" "}
                      <strong className="text-indigo-600 dark:text-indigo-400">
                        [조회]
                      </strong>{" "}
                      버튼을 클릭하면 ERP 제품별 계정별 원가(
                      <code>_SESMZItemListQuery</code>)를 조회합니다.
                    </td>
                  </tr>
                ) : loading ? (
                  <tr>
                    <td
                      colSpan={15}
                      className="px-4 py-12 text-center text-xs text-slate-500"
                    >
                      ERP 관리회계 제품별 계정별 원가 데이터를 조회하고 있습니다...
                    </td>
                  </tr>
                ) : (data?.rows.length ?? 0) === 0 ? (
                  <tr>
                    <td
                      colSpan={15}
                      className="px-4 py-12 text-center text-xs text-slate-500"
                    >
                      조회된 원가 내역이 없습니다.
                    </td>
                  </tr>
                ) : (
                  data?.rows.map((row) => {
                    const badge =
                      CATEGORY_BADGE[row.costCategory] ??
                      CATEGORY_BADGE.OVERHEAD_INDIRECT;
                    return (
                      <tr
                        key={row.rowKey}
                        className="divide-x divide-slate-100 hover:bg-slate-50/80 dark:divide-slate-800/60 dark:hover:bg-slate-800/40"
                      >
                        <td className="px-2 py-1 text-center font-mono text-slate-600 dark:text-slate-400">
                          {formatYM(row.costYM)}
                        </td>
                        <td className="px-2 py-1 text-center">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {row.assetName}
                          </span>
                        </td>
                        <td className="px-2 py-1 font-mono font-semibold text-indigo-700 dark:text-indigo-300">
                          {row.itemNo}
                        </td>
                        <td
                          className="max-w-[230px] truncate px-2 py-1 font-medium text-slate-900 dark:text-slate-100"
                          title={row.itemName}
                        >
                          {row.itemName}
                        </td>
                        <td className="px-2 py-1 text-right font-mono">
                          {fmtNum(row.prodQty, 2)}
                        </td>
                        <td className="px-2 py-1 text-right font-mono text-slate-500">
                          {fmtNum(row.inQty, 2)}
                        </td>
                        <td className="px-2 py-1 text-center font-mono text-slate-500">
                          {row.costAccSeq}
                        </td>
                        <td className="px-2 py-1 font-medium text-slate-800 dark:text-slate-200">
                          {row.costAccName}
                        </td>
                        <td className="px-2 py-1 text-center">
                          <span
                            className={cn(
                              "inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold",
                              badge.bg
                            )}
                          >
                            {row.costCategoryLabel}
                          </span>
                        </td>
                        <td className="px-2 py-1 text-right font-mono text-slate-500">
                          {fmtNum(row.preProcAmt)}
                        </td>
                        <td className="px-2 py-1 text-right font-mono text-slate-800 dark:text-slate-200">
                          {fmtNum(row.inputAmt)}
                        </td>
                        <td className="px-2 py-1 text-right font-mono text-slate-500">
                          {fmtNum(row.procAmt)}
                        </td>
                        <td className="px-2 py-1 text-right font-mono text-slate-500">
                          {fmtNum(row.subFCost)}
                        </td>
                        <td className="px-2 py-1 text-right font-mono font-bold text-indigo-700 dark:text-indigo-300">
                          {fmtNum(row.prodCost)}
                        </td>
                        <td className="px-2 py-1 text-right font-mono text-slate-700 dark:text-slate-300">
                          {fmtNum(row.unitProdCost, 1)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 2: Item-Level Cost Aggregation & Standard Cost Comparison */}
        {activeTab === "SUMMARY" && (
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
            <table className="w-full table-fixed border-collapse text-left text-[11px]">
              <thead className="sticky top-0 z-10 bg-slate-100 text-[10px] font-bold text-slate-600 shadow-2xs dark:bg-slate-800 dark:text-slate-300">
                <tr className="divide-x divide-slate-200 dark:divide-slate-700">
                  <th className="w-[28px] px-1 py-1.5 text-center">
                    <input
                      type="checkbox"
                      checked={
                        (data?.itemSummaries.length ?? 0) > 0 &&
                        selectedItemNos.size === data?.itemSummaries.length
                      }
                      onChange={handleSelectAllItems}
                      className="size-3.5 rounded border-slate-300"
                    />
                  </th>
                  <th className="w-[4.5%] px-1 py-1.5 text-center">분류</th>
                  <th className="w-[6.5%] px-1.5 py-1.5">제품번호</th>
                  <th className="w-[16%] px-1.5 py-1.5">제품명</th>
                  <th className="w-[6%] px-1.5 py-1.5 text-right">생산량</th>
                  <th className="w-[7%] px-1.5 py-1.5 text-right text-blue-700 dark:text-blue-300">
                    단위 재료비
                  </th>
                  <th className="w-[7%] px-1.5 py-1.5 text-right text-emerald-700 dark:text-emerald-300">
                    단위 노무비
                  </th>
                  <th className="w-[7%] px-1.5 py-1.5 text-right text-amber-700 dark:text-amber-300">
                    단위 외주/경비
                  </th>
                  <th className="w-[8%] px-1.5 py-1.5 text-right font-bold text-indigo-700 dark:text-indigo-300">
                    단위 실제원가
                  </th>
                  <th className="w-[8.5%] px-1.5 py-1.5 text-right">당월 총제조원가</th>
                  <th className="w-[8%] px-1.5 py-1.5 text-right">
                    현행 표준원가
                  </th>
                  <th className="w-[10%] px-1.5 py-1.5 text-right">단위 원가차이</th>
                  <th className="w-[7%] px-1.5 py-1.5 text-center">즉시 반영</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {!hasQueried ? (
                  <tr>
                    <td
                      colSpan={13}
                      className="px-4 py-12 text-center text-xs text-slate-500"
                    >
                      먼저 <strong>[조회]</strong> 버튼을 클릭하여 ERP 제품별 계정별 원가를 불러와 주세요.
                    </td>
                  </tr>
                ) : (data?.itemSummaries.length ?? 0) === 0 ? (
                  <tr>
                    <td
                      colSpan={13}
                      className="px-4 py-12 text-center text-xs text-slate-500"
                    >
                      집계된 제품별 원가 내역이 없습니다.
                    </td>
                  </tr>
                ) : (
                  data?.itemSummaries.map((item) => {
                    const checked = selectedItemNos.has(item.itemNo);
                    return (
                      <tr
                        key={item.itemNo}
                        className={cn(
                          "divide-x divide-slate-100 hover:bg-slate-50/80 dark:divide-slate-800/60 dark:hover:bg-slate-800/40",
                          checked && "bg-indigo-50/50 dark:bg-indigo-950/30"
                        )}
                      >
                        <td className="px-2 py-1 text-center">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleToggleItem(item.itemNo)}
                            className="size-3.5 rounded border-slate-300"
                          />
                        </td>
                        <td className="px-2 py-1 text-center">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {item.assetName}
                          </span>
                        </td>
                        <td className="px-2 py-1 font-mono font-semibold text-indigo-700 dark:text-indigo-300">
                          {item.itemNo}
                        </td>
                        <td
                          className="max-w-[230px] truncate px-2 py-1 font-medium text-slate-900 dark:text-slate-100"
                          title={item.itemName}
                        >
                          {item.itemName}
                        </td>
                        <td className="px-2 py-1 text-right font-mono">
                          {fmtNum(item.prodQty > 0 ? item.prodQty : item.inQty, 2)}
                        </td>
                        <td className="px-2 py-1 text-right font-mono text-blue-700 dark:text-blue-300">
                          {fmtNum(item.unitMatCost, 1)}
                        </td>
                        <td className="px-2 py-1 text-right font-mono text-emerald-700 dark:text-emerald-300">
                          {fmtNum(item.unitLaborCost, 1)}
                        </td>
                        <td className="px-2 py-1 text-right font-mono text-amber-700 dark:text-amber-300">
                          {fmtNum(item.unitOspCost + item.unitOverheadCost, 1)}
                        </td>
                        <td className="px-2 py-1 text-right font-mono font-bold text-indigo-700 dark:text-indigo-300">
                          {fmtNum(item.unitActualCost, 1)}
                        </td>
                        <td className="px-2 py-1 text-right font-mono text-slate-700 dark:text-slate-300">
                          {fmtNum(item.totalProdCost)}
                        </td>
                        <td className="px-2 py-1 text-right font-mono">
                          {item.stdTotalUnitCost !== null ? (
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {fmtNum(item.stdTotalUnitCost, 1)}
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-400">
                              미등록
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-1 text-right font-mono">
                          {item.unitCostDiff !== null ? (
                            <span
                              className={cn(
                                "font-semibold",
                                item.unitCostDiff > 0
                                  ? "text-rose-600 dark:text-rose-400"
                                  : item.unitCostDiff < 0
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : "text-slate-500"
                              )}
                            >
                              {item.unitCostDiff > 0 ? "+" : ""}
                              {fmtNum(item.unitCostDiff, 1)} (
                              {item.diffRatePct !== null
                                ? `${item.diffRatePct > 0 ? "+" : ""}${item.diffRatePct}%`
                                : "0%"}
                              )
                            </span>
                          ) : (
                            "-"
                          )}
                        </td>
                        <td className="px-2 py-1 text-center">
                          <button
                            type="button"
                            disabled={syncing}
                            onClick={() => void handleSyncToStdCost([item])}
                            className="inline-flex items-center gap-0.5 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300"
                          >
                            <TrendingUp className="size-2.5" />
                            표준/차이 반영
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
