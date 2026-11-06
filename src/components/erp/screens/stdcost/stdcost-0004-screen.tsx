"use client";

import React, { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Calendar,
  CheckCircle2,
  Database,
  Play,
  RefreshCw,
  Scale,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import {
  getStdCost0004Data,
  runStdCostVarianceBatch,
  type StdCost0004DataResponse,
} from "@/app/actions/stdcost/stdcost-0004";

function formatVarianceBadge(val: number) {
  if (Math.abs(val) < 0.01) {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600">
        보합
      </span>
    );
  }
  // 실제원가 - 표준원가: 음수(<0)이면 실제원가가 낮으므로 유리(Favorable), 양수(>0)이면 불리(Unfavorable)
  if (val < 0) {
    return (
      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
        <ArrowDownRight className="w-3 h-3" />
        [F] 유리
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
      <ArrowUpRight className="w-3 h-3" />
      [U] 불리
    </span>
  );
}

function formatKrwMillion(val: number) {
  const abs = Math.abs(val);
  if (abs >= 100_000_000) {
    return `${(val / 100_000_000).toFixed(2)}억`;
  }
  if (abs >= 10_000) {
    return `${Math.round(val / 10_000).toLocaleString()}만`;
  }
  return `${Math.round(val).toLocaleString()}원`;
}

export function Stdcost0004Screen() {
  const [data, setData] = useState<StdCost0004DataResponse | null>(null);
  const [selectedVersionCode, setSelectedVersionCode] = useState<string>("");
  const [selectedYearMonth, setSelectedYearMonth] = useState<string>("2026-04");
  const [breakdownMode, setBreakdownMode] = useState<"CAUSE" | "ELEMENT">("CAUSE");
  const [typeFilter, setTypeFilter] = useState<string>("ALL");
  const [searchKeyword, setSearchKeyword] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isPending, startTransition] = useTransition();
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const loadData = useCallback(async (versionCode?: string, yearMonth?: string) => {
    setIsLoading(true);
    try {
      const res = await getStdCost0004Data(versionCode, yearMonth);
      setData(res);
      if (res.activeVersion) {
        setSelectedVersionCode(res.activeVersion.versionCode);
      }
      if (res.yearMonth) {
        setSelectedYearMonth(res.yearMonth);
      }
    } catch (err) {
      console.error("Failed to load STDCOST_0004 data:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeVersion = data?.activeVersion ?? null;

  const handleVersionChange = (nextVersion: string) => {
    setSelectedVersionCode(nextVersion);
    loadData(nextVersion, selectedYearMonth);
  };

  const handleYearMonthChange = (nextYm: string) => {
    setSelectedYearMonth(nextYm);
    loadData(selectedVersionCode, nextYm);
  };

  const handleRunVarianceSp = () => {
    if (!activeVersion) return;
    startTransition(async () => {
      try {
        await runStdCostVarianceBatch(activeVersion.versionCode, selectedYearMonth);
        await loadData(activeVersion.versionCode, selectedYearMonth);
        showToast(
          `[${activeVersion.versionCode} / ${selectedYearMonth}] SP(USP_STDCOST_VARIANCE_BATCH) 표준 대 실제원가 차이분석이 완료되었습니다.`
        );
      } catch (err) {
        alert(err instanceof Error ? err.message : "차이분석 배치 실행 중 오류가 발생했습니다.");
      }
    });
  };

  const filteredVariances = useMemo(() => {
    const list = data?.variances ?? [];
    const kw = searchKeyword.trim().toLowerCase();
    return list.filter((row) => {
      if (typeFilter !== "ALL" && row.itemType !== typeFilter) return false;
      if (!kw) return true;
      return (
        row.itemCode.toLowerCase().includes(kw) ||
        row.itemName.toLowerCase().includes(kw)
      );
    });
  }, [data?.variances, typeFilter, searchKeyword]);

  // 전체 요약 합계
  const summaryTotals = useMemo(() => {
    const list = filteredVariances;
    const stdTotal = list.reduce((acc, r) => acc + r.stdTotalCost, 0);
    const actualTotal = list.reduce((acc, r) => acc + r.actualTotalCost, 0);
    const totalVariance = list.reduce((acc, r) => acc + r.totalVariance, 0);
    const priceVariance = list.reduce((acc, r) => acc + r.priceVariance, 0);
    const usageVariance = list.reduce((acc, r) => acc + r.usageVariance, 0);
    const volumeVariance = list.reduce((acc, r) => acc + r.volumeVariance, 0);
    const matVariance = list.reduce((acc, r) => acc + r.matVariance, 0);
    const laborVariance = list.reduce((acc, r) => acc + r.laborVariance, 0);
    const overheadVariance = list.reduce((acc, r) => acc + r.overheadVariance, 0);
    const outsourceVariance = list.reduce((acc, r) => acc + r.outsourceVariance, 0);

    const totalVarianceRate = stdTotal > 0 ? (totalVariance / stdTotal) * 100 : 0;

    return {
      stdTotal,
      actualTotal,
      totalVariance,
      totalVarianceRate,
      priceVariance,
      usageVariance,
      volumeVariance,
      matVariance,
      laborVariance,
      overheadVariance,
      outsourceVariance,
    };
  }, [filteredVariances]);

  return (
    <div className="flex flex-col gap-5 p-6 bg-slate-50/60 min-h-full">
      {/* 알림 토스트 */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2.5 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-lg border border-slate-700 text-sm font-medium animate-in fade-in slide-in-from-bottom-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* 상단 헤더 및 SP 배치 실행 컨트롤 바 */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 text-[11px] font-bold tracking-wider uppercase bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-md">
              STDCOST_0004
            </span>
            <span className="px-2.5 py-0.5 text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-md flex items-center gap-1">
              <Database className="w-3 h-3" />
              SP: dbo.USP_STDCOST_VARIANCE_BATCH
            </span>
          </div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight mt-0.5">
            표준원가 대 실제원가 차이분석 (Variance Analysis)
          </h1>
          <p className="text-xs text-slate-500">
            월별 실제 결산원가와 표준원가를 대조하여 가격(임율)차이, 수량(수율)차이, 조업도(능률)차이를 분해·분석합니다.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* 버전 선택 */}
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
            <span className="text-xs font-semibold text-slate-500">기준 버전</span>
            <select
              value={selectedVersionCode}
              onChange={(e) => handleVersionChange(e.target.value)}
              disabled={isLoading || isPending}
              className="bg-transparent text-sm font-bold text-slate-900 focus:outline-hidden cursor-pointer pr-1"
            >
              {(data?.versions ?? []).map((v) => (
                <option key={v.versionCode} value={v.versionCode}>
                  {v.versionCode} ({v.versionName})
                </option>
              ))}
            </select>
          </div>

          {/* 결산 년월 선택 */}
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
            <Calendar className="w-3.5 h-3.5 text-slate-500" />
            <span className="text-xs font-semibold text-slate-500">결산년월</span>
            <select
              value={selectedYearMonth}
              onChange={(e) => handleYearMonthChange(e.target.value)}
              disabled={isLoading || isPending}
              className="bg-transparent text-sm font-bold text-indigo-700 focus:outline-hidden cursor-pointer pr-1"
            >
              {(data?.availableYearMonths ?? ["2026-04"]).map((ym) => (
                <option key={ym} value={ym}>
                  {ym}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => loadData(selectedVersionCode, selectedYearMonth)}
            disabled={isLoading || isPending}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
            새로고침
          </button>

          <button
            type="button"
            onClick={handleRunVarianceSp}
            disabled={isPending || !activeVersion}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition cursor-pointer disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5 fill-white" />
            {isPending ? "SP 차이분석 중..." : "SP 표준 대 실제원가 차이분석 실행"}
          </button>
        </div>
      </div>

      {/* 상단 4대 원가차이 KPI 카드 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* 1. 총원가차이 */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">총원가차이 (실제 - 표준)</span>
            {formatVarianceBadge(summaryTotals.totalVariance)}
          </div>
          <div
            className={`text-xl font-extrabold mt-1.5 ${
              summaryTotals.totalVariance > 0
                ? "text-rose-600"
                : summaryTotals.totalVariance < 0
                  ? "text-emerald-600"
                  : "text-slate-900"
            }`}
          >
            {summaryTotals.totalVariance > 0 ? "+" : ""}
            ₩{Math.round(summaryTotals.totalVariance).toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 flex items-center justify-between">
            <span>표준 대비 차이율: {summaryTotals.totalVarianceRate > 0 ? "+" : ""}{summaryTotals.totalVarianceRate.toFixed(2)}%</span>
            <span className="font-semibold text-slate-700">({formatKrwMillion(summaryTotals.totalVariance)})</span>
          </div>
        </div>

        {/* 2. 가격/임율 차이 */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">① 가격 / 임율 차이 (Price)</span>
            {formatVarianceBadge(summaryTotals.priceVariance)}
          </div>
          <div
            className={`text-xl font-extrabold mt-1.5 ${
              summaryTotals.priceVariance > 0
                ? "text-rose-600"
                : summaryTotals.priceVariance < 0
                  ? "text-emerald-600"
                  : "text-slate-900"
            }`}
          >
            {summaryTotals.priceVariance > 0 ? "+" : ""}
            ₩{Math.round(summaryTotals.priceVariance).toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            (실제단가 - 표준단가) × 실제투입량
          </div>
        </div>

        {/* 3. 수량/수율 차이 */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">② 수량 / 수율 차이 (Usage)</span>
            {formatVarianceBadge(summaryTotals.usageVariance)}
          </div>
          <div
            className={`text-xl font-extrabold mt-1.5 ${
              summaryTotals.usageVariance > 0
                ? "text-rose-600"
                : summaryTotals.usageVariance < 0
                  ? "text-emerald-600"
                  : "text-slate-900"
            }`}
          >
            {summaryTotals.usageVariance > 0 ? "+" : ""}
            ₩{Math.round(summaryTotals.usageVariance).toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            (실제투입량 - 표준소요량) × 표준단가
          </div>
        </div>

        {/* 4. 조업도/능률 차이 */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">③ 조업도 / 능률 차이 (Volume)</span>
            {formatVarianceBadge(summaryTotals.volumeVariance)}
          </div>
          <div
            className={`text-xl font-extrabold mt-1.5 ${
              summaryTotals.volumeVariance > 0
                ? "text-rose-600"
                : summaryTotals.volumeVariance < 0
                  ? "text-emerald-600"
                  : "text-slate-900"
            }`}
          >
            {summaryTotals.volumeVariance > 0 ? "+" : ""}
            ₩{Math.round(summaryTotals.volumeVariance).toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            고정제조경비 배부차이 및 작업능률 차이
          </div>
        </div>
      </div>

      {/* 중단: 품목별 표준 vs 실제 단가 비교 시각화 & 원가요소별 차이 요약 */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* 좌측: 품목별 표준단가 vs 실제단가 비교 그래프 (7 cols) */}
        <div className="xl:col-span-7 bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-indigo-600" />
                품목별 단위당 표준원가 vs 실제원가 비교 ({selectedYearMonth})
              </h2>
              <p className="text-[11px] text-slate-500">
                실제단가가 표준단가보다 높으면 불리[U](적색), 낮으면 유리[F](녹색)로 표시됩니다.
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-semibold">
              <span className="flex items-center gap-1 text-slate-600">
                <span className="w-2.5 h-2.5 rounded-xs bg-indigo-500 inline-block" /> 표준단가
              </span>
              <span className="flex items-center gap-1 text-slate-600">
                <span className="w-2.5 h-2.5 rounded-xs bg-rose-500 inline-block" /> 실제단가(불리)
              </span>
              <span className="flex items-center gap-1 text-slate-600">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" /> 실제단가(유리)
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-3">
            {filteredVariances.map((item) => {
              const maxUnit = Math.max(
                ...filteredVariances.map((v) => Math.max(v.stdUnitCost, v.actualUnitCost)),
                1
              );
              const stdPct = Math.min((item.stdUnitCost / maxUnit) * 100, 100);
              const actPct = Math.min((item.actualUnitCost / maxUnit) * 100, 100);
              const isUnfavorable = item.actualUnitCost > item.stdUnitCost;

              return (
                <div key={item.id} className="p-2.5 rounded-xl bg-slate-50/70 border border-slate-100">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <div className="font-bold text-slate-800 flex items-center gap-2">
                      <span>{item.itemCode}</span>
                      <span className="text-slate-500 font-medium">{item.itemName}</span>
                      {formatVarianceBadge(item.totalVariance)}
                    </div>
                    <div className="text-right font-semibold">
                      <span className="text-slate-500 mr-2">
                        표준: ₩{Math.round(item.stdUnitCost).toLocaleString()}
                      </span>
                      <span className={isUnfavorable ? "text-rose-600 font-bold" : "text-emerald-600 font-bold"}>
                        실제: ₩{Math.round(item.actualUnitCost).toLocaleString()} ({item.varianceRate > 0 ? "+" : ""}
                        {item.varianceRate.toFixed(2)}%)
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-col gap-1">
                    <div className="h-2 w-full bg-slate-200/70 rounded-full overflow-hidden">
                      <div
                        style={{ width: `${stdPct}%` }}
                        className="h-full bg-indigo-500 rounded-full"
                      />
                    </div>
                    <div className="h-2 w-full bg-slate-200/70 rounded-full overflow-hidden">
                      <div
                        style={{ width: `${actPct}%` }}
                        className={`h-full rounded-full ${
                          isUnfavorable ? "bg-rose-500" : "bg-emerald-500"
                        }`}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 우측: 원가요소별 vs 원인별 차이 요약 매트릭스 (5 cols) */}
        <div className="xl:col-span-5 bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Scale className="w-4 h-4 text-emerald-600" />
              당월 총원가 대조 및 원가요소별 차이 요약
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              표준원가 총액 대비 실제원가 총액 및 4대 원가요소별 차이 분해
            </p>

            <div className="grid grid-cols-2 gap-3 mt-3">
              <div className="p-3 rounded-xl bg-indigo-50/60 border border-indigo-100">
                <div className="text-[11px] font-semibold text-indigo-700">당월 표준원가 총액</div>
                <div className="text-base font-extrabold text-slate-900 mt-0.5">
                  ₩{Math.round(summaryTotals.stdTotal).toLocaleString()}
                </div>
                <div className="text-[10px] text-slate-500">({formatKrwMillion(summaryTotals.stdTotal)})</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-100/80 border border-slate-200">
                <div className="text-[11px] font-semibold text-slate-700">당월 실제 결산원가 총액</div>
                <div className="text-base font-extrabold text-slate-900 mt-0.5">
                  ₩{Math.round(summaryTotals.actualTotal).toLocaleString()}
                </div>
                <div className="text-[10px] text-slate-500">({formatKrwMillion(summaryTotals.actualTotal)})</div>
              </div>
            </div>

            <div className="mt-4 border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                    <th className="py-2 px-3 text-left">원가요소 구분</th>
                    <th className="py-2 px-3 text-right">차이 금액 (실제 - 표준)</th>
                    <th className="py-2 px-3 text-center">판정</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[
                    { label: "원부재료비 차이", val: summaryTotals.matVariance },
                    { label: "직접노무비 차이", val: summaryTotals.laborVariance },
                    { label: "제조경비(변동+고정) 차이", val: summaryTotals.overheadVariance },
                    { label: "외주가공비 차이", val: summaryTotals.outsourceVariance },
                  ].map((row) => (
                    <tr key={row.label}>
                      <td className="py-2 px-3 font-semibold text-slate-700">{row.label}</td>
                      <td
                        className={`py-2 px-3 text-right font-bold ${
                          row.val > 0
                            ? "text-rose-600"
                            : row.val < 0
                              ? "text-emerald-600"
                              : "text-slate-700"
                        }`}
                      >
                        {row.val > 0 ? "+" : ""}₩{Math.round(row.val).toLocaleString()}
                      </td>
                      <td className="py-2 px-3 text-center">{formatVarianceBadge(row.val)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 border-t-2 border-slate-200 font-extrabold text-slate-900">
                    <td className="py-2 px-3">총원가차이 합계</td>
                    <td
                      className={`py-2 px-3 text-right ${
                        summaryTotals.totalVariance > 0 ? "text-rose-600" : "text-emerald-600"
                      }`}
                    >
                      {summaryTotals.totalVariance > 0 ? "+" : ""}₩
                      {Math.round(summaryTotals.totalVariance).toLocaleString()}
                    </td>
                    <td className="py-2 px-3 text-center">
                      {formatVarianceBadge(summaryTotals.totalVariance)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/80 text-[11px] text-amber-900 leading-relaxed">
            <strong>차이분석 회계 기준 안내:</strong> 차이는 <code>실제원가 - 표준원가</code>로 산출되며,
            양수(<code>+</code>)는 표준원가 초과 발생인 <strong>불리한 차이(Unfavorable, [U])</strong>,
            음수(<code>-</code>)는 원가 절감인 <strong>유리한 차이(Favorable, [F])</strong>를 의미합니다.
          </div>
        </div>
      </div>

      {/* 하단: 품목별 상세 원가차이 명세 그리드 */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Activity className="w-4 h-4 text-indigo-600" />
              품목별 표준원가 대 실제원가 차이 상세 명세표 ({selectedYearMonth})
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              우측 토글을 통해 [원인별 차이(가격/수량/조업도)]와 [원가요소별 차이(재료/노무/경비/외주)]를 전환하여 분석할 수 있습니다.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* 분석 관점 전환 토글 */}
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setBreakdownMode("CAUSE")}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1 ${
                  breakdownMode === "CAUSE"
                    ? "bg-white text-indigo-700 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <SlidersHorizontal className="w-3 h-3" />
                원인별 차이 (가격/수량/조업도)
              </button>
              <button
                type="button"
                onClick={() => setBreakdownMode("ELEMENT")}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                  breakdownMode === "ELEMENT"
                    ? "bg-white text-indigo-700 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                원가요소별 차이 (재료/노무/경비/외주)
              </button>
            </div>
          </div>
        </div>

        {/* 필터 및 검색 */}
        <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {[
              { key: "ALL", label: "전체 품목" },
              { key: "FIN", label: "완제품(FIN)" },
              { key: "HALF", label: "반제품(HALF)" },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setTypeFilter(tab.key)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  typeFilter === tab.key
                    ? "bg-indigo-600 text-white"
                    : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-60">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              placeholder="품목코드 / 품목명 검색..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                <th className="py-2.5 px-3">품목코드 / 품목명</th>
                <th className="py-2.5 px-2 text-center">구분</th>
                <th className="py-2.5 px-3 text-right">실제생산량</th>
                <th className="py-2.5 px-3 text-right">표준단가</th>
                <th className="py-2.5 px-3 text-right">실제단가</th>
                <th className="py-2.5 px-3 text-right">표준원가 총액</th>
                <th className="py-2.5 px-3 text-right">실제원가 총액</th>
                {breakdownMode === "CAUSE" ? (
                  <>
                    <th className="py-2.5 px-3 text-right bg-amber-50/40">① 가격/임율차이</th>
                    <th className="py-2.5 px-3 text-right bg-amber-50/40">② 수량/수율차이</th>
                    <th className="py-2.5 px-3 text-right bg-amber-50/40">③ 조업도/능률차이</th>
                  </>
                ) : (
                  <>
                    <th className="py-2.5 px-3 text-right bg-blue-50/40">재료비 차이</th>
                    <th className="py-2.5 px-3 text-right bg-blue-50/40">노무비 차이</th>
                    <th className="py-2.5 px-3 text-right bg-blue-50/40">경비/외주 차이</th>
                  </>
                )}
                <th className="py-2.5 px-3 text-right bg-indigo-50/50 text-indigo-900">
                  총원가차이
                </th>
                <th className="py-2.5 px-3 text-center">차이율 / 판정</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredVariances.map((row) => {
                const renderDiffCell = (val: number) => (
                  <span
                    className={`font-semibold ${
                      val > 0 ? "text-rose-600" : val < 0 ? "text-emerald-600" : "text-slate-600"
                    }`}
                  >
                    {val > 0 ? "+" : ""}
                    {Math.round(val).toLocaleString()}
                  </span>
                );

                return (
                  <tr key={row.id} className="hover:bg-slate-50/80">
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-slate-900">{row.itemCode}</div>
                      <div className="text-[11px] text-slate-500">{row.itemName}</div>
                    </td>
                    <td className="py-2.5 px-2 text-center">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                          row.itemType === "FIN"
                            ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                            : "bg-amber-50 text-amber-700 border-amber-200"
                        }`}
                      >
                        {row.itemType === "FIN" ? "완제품" : "반제품"}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold text-slate-700">
                      {row.actualProdQty.toLocaleString()} {row.unit}
                    </td>
                    <td className="py-2.5 px-3 text-right font-medium text-slate-700">
                      ₩{Math.round(row.stdUnitCost).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                      ₩{Math.round(row.actualUnitCost).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-600">
                      ₩{Math.round(row.stdTotalCost).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold text-slate-800">
                      ₩{Math.round(row.actualTotalCost).toLocaleString()}
                    </td>
                    {breakdownMode === "CAUSE" ? (
                      <>
                        <td className="py-2.5 px-3 text-right bg-amber-50/20">
                          {renderDiffCell(row.priceVariance)}
                        </td>
                        <td className="py-2.5 px-3 text-right bg-amber-50/20">
                          {renderDiffCell(row.usageVariance)}
                        </td>
                        <td className="py-2.5 px-3 text-right bg-amber-50/20">
                          {renderDiffCell(row.volumeVariance)}
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="py-2.5 px-3 text-right bg-blue-50/20">
                          {renderDiffCell(row.matVariance)}
                        </td>
                        <td className="py-2.5 px-3 text-right bg-blue-50/20">
                          {renderDiffCell(row.laborVariance)}
                        </td>
                        <td className="py-2.5 px-3 text-right bg-blue-50/20">
                          {renderDiffCell(row.overheadVariance + row.outsourceVariance)}
                        </td>
                      </>
                    )}
                    <td className="py-2.5 px-3 text-right font-extrabold bg-indigo-50/30">
                      {renderDiffCell(row.totalVariance)}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <span
                          className={`font-bold ${
                            row.varianceRate > 0 ? "text-rose-600" : "text-emerald-600"
                          }`}
                        >
                          {row.varianceRate > 0 ? "+" : ""}
                          {row.varianceRate.toFixed(2)}%
                        </span>
                        {formatVarianceBadge(row.totalVariance)}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

