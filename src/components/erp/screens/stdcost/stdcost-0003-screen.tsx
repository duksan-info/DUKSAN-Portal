"use client";

import React, { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import {
  Calculator,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  FileSpreadsheet,
  Layers,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  getStdCost0003Data,
  runStdCostRollupBatch,
  type StdCost0003DataResponse,
  type StdCostRollupResultDTO,
} from "@/app/actions/stdcost/stdcost-0003";

const ITEM_TYPE_MAP: Record<string, { label: string; badgeClass: string }> = {
  FIN: {
    label: "완제품",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  HALF: {
    label: "반제품",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
  },
  RAW: {
    label: "원재료",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  SUB: {
    label: "부재료",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  },
};

export function Stdcost0003Screen() {
  const [data, setData] = useState<StdCost0003DataResponse | null>(null);
  const [selectedVersionCode, setSelectedVersionCode] = useState<string>("");
  const [viewMode, setViewMode] = useState<"MULTI" | "SINGLE">("MULTI");
  const [typeFilter, setTypeFilter] = useState<string>("ALL");
  const [searchKeyword, setSearchKeyword] = useState<string>("");
  const [selectedItemCode, setSelectedItemCode] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isPending, startTransition] = useTransition();
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const loadData = useCallback(async (versionCode?: string) => {
    setIsLoading(true);
    try {
      const res = await getStdCost0003Data(versionCode);
      setData(res);
      if (res.activeVersion) {
        setSelectedVersionCode(res.activeVersion.versionCode);
      }
      if (res.rollupResults.length > 0) {
        setSelectedItemCode((prev) => {
          if (prev && res.rollupResults.some((r) => r.itemCode === prev)) {
            return prev;
          }
          const firstFin = res.rollupResults.find((r) => r.itemType === "FIN");
          return firstFin ? firstFin.itemCode : res.rollupResults[0].itemCode;
        });
      }
    } catch (err) {
      console.error("Failed to load STDCOST_0003 data:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeVersion = data?.activeVersion ?? null;

  const handleVersionChange = (nextCode: string) => {
    setSelectedVersionCode(nextCode);
    loadData(nextCode);
  };

  const handleRunRollupSp = () => {
    if (!activeVersion) return;
    startTransition(async () => {
      try {
        await runStdCostRollupBatch(activeVersion.versionCode);
        await loadData(activeVersion.versionCode);
        showToast(
          `[${activeVersion.versionCode}] SP(DuksanPortal_SP_STDCOST_ROLLUP_BATCH) 다단계 표준원가 일괄 적상이 완료되었습니다.`
        );
      } catch (err) {
        alert(err instanceof Error ? err.message : "표준원가 적상 배치 실행 중 오류가 발생했습니다.");
      }
    });
  };

  const filteredRollupResults = useMemo(() => {
    const list = data?.rollupResults ?? [];
    const kw = searchKeyword.trim().toLowerCase();
    return list.filter((item) => {
      if (typeFilter !== "ALL" && item.itemType !== typeFilter) return false;
      if (!kw) return true;
      return (
        item.itemCode.toLowerCase().includes(kw) ||
        item.itemName.toLowerCase().includes(kw) ||
        (item.spec ?? "").toLowerCase().includes(kw)
      );
    });
  }, [data?.rollupResults, typeFilter, searchKeyword]);

  const selectedItem: StdCostRollupResultDTO | null = useMemo(() => {
    const list = data?.rollupResults ?? [];
    if (list.length === 0) return null;
    return list.find((r) => r.itemCode === selectedItemCode) ?? list[0];
  }, [data?.rollupResults, selectedItemCode]);

  const selectedItemBomDetails = useMemo(() => {
    if (!selectedItem || !data?.bomCostDetails) return [];
    return data.bomCostDetails.filter((b) => b.parentItemCode === selectedItem.itemCode);
  }, [data?.bomCostDetails, selectedItem]);

  // 요약 KPI 계산
  const kpiStats = useMemo(() => {
    const list = data?.rollupResults ?? [];
    const finItems = list.filter((i) => i.itemType === "FIN");
    const halfItems = list.filter((i) => i.itemType === "HALF");

    const avgFinCost =
      finItems.length > 0
        ? finItems.reduce((acc, cur) => acc + cur.totalStdUnitCost, 0) / finItems.length
        : 0;
    const avgHalfCost =
      halfItems.length > 0
        ? halfItems.reduce((acc, cur) => acc + cur.totalStdUnitCost, 0) / halfItems.length
        : 0;

    const totalFinCostSum = finItems.reduce((acc, cur) => acc + cur.totalStdUnitCost, 0);
    const totalFinMatSum = finItems.reduce((acc, cur) => acc + cur.mlMaterialCost, 0);
    const totalFinConversionSum = finItems.reduce(
      (acc, cur) =>
        acc +
        cur.mlLaborCost +
        cur.mlVarOverheadCost +
        cur.mlFixOverheadCost +
        cur.mlOutsourceCost,
      0
    );

    const matSharePct =
      totalFinCostSum > 0 ? (totalFinMatSum / totalFinCostSum) * 100 : 0;
    const conversionSharePct =
      totalFinCostSum > 0 ? (totalFinConversionSum / totalFinCostSum) * 100 : 0;

    return {
      finCount: finItems.length,
      halfCount: halfItems.length,
      avgFinCost,
      avgHalfCost,
      matSharePct,
      conversionSharePct,
    };
  }, [data?.rollupResults]);

  const latestRollupLog = useMemo(() => {
    return (data?.jobLogs ?? []).find((l) => l.procName === "DuksanPortal_SP_STDCOST_ROLLUP_BATCH") ?? null;
  }, [data?.jobLogs]);

  return (
    <div className="w-full max-w-none h-full flex flex-col overflow-hidden p-2 gap-1.5 text-[11px] bg-slate-50/60">
      {/* 상단 알림 토스트 */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2.5 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-lg border border-slate-700 text-sm font-medium animate-in fade-in slide-in-from-bottom-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* 상단 헤더 & 인라인 KPI & SP 배치 실행 컨트롤 바 */}
      <div className="bg-white px-3 py-1.5 rounded-lg border border-slate-200/80 shadow-2xs shrink-0 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="px-1.5 py-0.5 text-[10px] font-bold tracking-wider uppercase bg-indigo-50 text-indigo-700 border border-indigo-200 rounded">
            STDCOST_0003
          </span>
          <h1 className="text-sm font-bold text-slate-900 tracking-tight">
            표준원가 적상(배치) 및 원가명세서 조회
          </h1>
          <span className="hidden sm:inline-flex px-1.5 py-0.5 text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded items-center gap-1">
            <Database className="w-3 h-3" />
            DuksanPortal_SP_STDCOST_ROLLUP_BATCH
          </span>
        </div>

        {/* 인라인 KPI 요약 */}
        <div className="hidden xl:flex items-center gap-2 text-[10px]">
          <div className="px-2 py-0.5 rounded bg-indigo-50/70 border border-indigo-200">
            <span className="text-indigo-700">완제품 평균:</span>{" "}
            <span className="font-mono font-bold text-indigo-900">
              ₩{Math.round(kpiStats.avgFinCost).toLocaleString()}
            </span>
          </div>
          <div className="px-2 py-0.5 rounded bg-amber-50/70 border border-amber-200">
            <span className="text-amber-700">반제품 평균:</span>{" "}
            <span className="font-mono font-bold text-amber-900">
              ₩{Math.round(kpiStats.avgHalfCost).toLocaleString()}
            </span>
          </div>
          <div className="px-2 py-0.5 rounded bg-emerald-50/70 border border-emerald-200">
            <span className="text-emerald-700">원부재료 비중:</span>{" "}
            <span className="font-mono font-bold text-emerald-800">
              {kpiStats.matSharePct.toFixed(1)}%
            </span>
          </div>
          {latestRollupLog && (
            <div className="px-2 py-0.5 rounded bg-slate-50 border border-slate-200">
              <span className="text-slate-500">최근 적상:</span>{" "}
              <span className="font-mono font-bold text-emerald-600">
                {latestRollupLog.status} ({latestRollupLog.processedCount}건)
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* 버전 선택 드롭다운 */}
          <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-md px-2 py-0.5">
            <span className="text-[10px] font-semibold text-slate-500">적상 버전:</span>
            <select
              value={selectedVersionCode}
              onChange={(e) => handleVersionChange(e.target.value)}
              disabled={isLoading || isPending}
              className="bg-transparent text-[11px] font-bold text-slate-900 focus:outline-hidden cursor-pointer pr-1"
            >
              {(data?.versions ?? []).map((v) => (
                <option key={v.versionCode} value={v.versionCode}>
                  {v.versionCode} ({v.versionName})
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => loadData(selectedVersionCode)}
            disabled={isLoading || isPending}
            className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 transition cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${isLoading ? "animate-spin" : ""}`} />
            새로고침
          </button>

          <button
            type="button"
            onClick={handleRunRollupSp}
            disabled={isPending || !activeVersion}
            className="inline-flex items-center gap-1.5 h-7 px-3 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold shadow-2xs transition cursor-pointer disabled:opacity-50"
          >
            <Play className="w-3 h-3 fill-white" />
            {isPending ? "적상 계산 중..." : "SP 다단계 표준원가 일괄 적상 실행"}
          </button>
        </div>
      </div>

      {/* 메인 영역: 좌측 품목별 적상 결과 그리드 + 우측 선택 품목 표준원가 명세서 */}
      <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-12 gap-2 overflow-hidden">
        {/* 좌측: 품목별 다단계 원가 적상(Roll-up) 결과 테이블 (7 cols) */}
        <div className="xl:col-span-7 bg-white rounded-lg border border-slate-200/80 shadow-2xs flex flex-col h-full min-h-0 overflow-hidden">
          <div className="px-3 py-1.5 border-b border-slate-100 bg-slate-50/70 shrink-0 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                품목별 다단계 원가 적상(Roll-up) 목록
              </h2>

              <div className="flex items-center gap-1">
                {[
                  { key: "ALL", label: "전체" },
                  { key: "FIN", label: "완제품" },
                  { key: "HALF", label: "반제품" },
                  { key: "RAW", label: "원재료" },
                  { key: "SUB", label: "부재료" },
                ].map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setTypeFilter(tab.key)}
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold transition cursor-pointer ${
                      typeFilter === tab.key
                        ? "bg-indigo-600 text-white"
                        : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {/* 누적 vs 당단계 전환 */}
              <div className="inline-flex rounded-md bg-slate-200/70 p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode("MULTI")}
                  className={`px-2 py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
                    viewMode === "MULTI"
                      ? "bg-white text-indigo-700 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  누적(Multi)
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("SINGLE")}
                  className={`px-2 py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
                    viewMode === "SINGLE"
                      ? "bg-white text-indigo-700 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  당단계(Single)
                </button>
              </div>

              <div className="relative w-40">
                <Search className="w-3 h-3 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchKeyword}
                  onChange={(e) => setSearchKeyword(e.target.value)}
                  placeholder="품목코드/품목명..."
                  className="w-full h-6 pl-6 pr-2 text-[11px] bg-white border border-slate-200 rounded focus:outline-hidden focus:border-indigo-500"
                />
              </div>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
            <table className="w-full table-fixed text-[11px] text-left border-collapse">
              <thead className="sticky top-0 z-10">
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold text-[10px]">
                  <th className="py-1.5 px-1.5 text-center w-[5%]">LLC</th>
                  <th className="py-1.5 px-2 w-[21%]">품목코드 / 품목명</th>
                  <th className="py-1.5 px-1 text-center w-[6%]">구분</th>
                  <th className="py-1.5 px-1 text-right w-[6%]">수율</th>
                  <th className="py-1.5 px-1.5 text-right w-[9%]">원부재료비</th>
                  <th className="py-1.5 px-1.5 text-right w-[9%]">직접노무비</th>
                  <th className="py-1.5 px-1.5 text-right w-[9%]">제조경비</th>
                  <th className="py-1.5 px-1.5 text-right w-[8%]">외주비</th>
                  <th className="py-1.5 px-1.5 text-right bg-indigo-50/50 text-indigo-900 w-[10%]">
                    최종 표준단가
                  </th>
                  <th className="py-1.5 px-1.5 text-right bg-orange-50/60 text-orange-950 w-[9%]">
                    ERP 실단가
                  </th>
                  <th className="py-1.5 px-1.5 text-right w-[8%]">
                    실제차이
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRollupResults.map((row) => {
                  const isSelected = selectedItem?.itemCode === row.itemCode;
                  const typeMeta = ITEM_TYPE_MAP[row.itemType] ?? {
                    label: row.itemType,
                    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
                  };

                  const matCost =
                    viewMode === "MULTI" ? row.mlMaterialCost : row.slMaterialCost;
                  const labCost =
                    viewMode === "MULTI" ? row.mlLaborCost : row.slLaborCost;
                  const ohCost =
                    viewMode === "MULTI"
                      ? row.mlVarOverheadCost + row.mlFixOverheadCost
                      : row.slVarOverheadCost + row.slFixOverheadCost;
                  const outCost =
                    viewMode === "MULTI" ? row.mlOutsourceCost : row.slOutsourceCost;

                  return (
                    <tr
                      key={row.id}
                      onClick={() => setSelectedItemCode(row.itemCode)}
                      className={`cursor-pointer transition ${
                        isSelected
                          ? "bg-indigo-50/70 hover:bg-indigo-50"
                          : "hover:bg-slate-50/80"
                      }`}
                    >
                      <td className="py-1.5 px-1.5 text-center">
                        <span className="inline-flex items-center justify-center px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-100 text-slate-700">
                          L{row.lowLevelCode}
                        </span>
                      </td>
                      <td className="py-1.5 px-2 truncate" title={`${row.itemCode} ${row.itemName}`}>
                        <div className="font-bold text-slate-900 truncate">{row.itemCode}</div>
                        <div className="text-[10px] text-slate-500 truncate">{row.itemName}</div>
                      </td>
                      <td className="py-1.5 px-1 text-center">
                        <span
                          className={`inline-block px-1 py-0.5 text-[9px] font-bold rounded border ${typeMeta.badgeClass}`}
                        >
                          {typeMeta.label}
                        </span>
                      </td>
                      <td className="py-1.5 px-1 text-right font-mono text-[10px] text-slate-600">
                        {row.yieldRate.toFixed(1)}%
                      </td>
                      <td className="py-1.5 px-1.5 text-right font-mono font-semibold text-slate-800">
                        {Math.round(matCost).toLocaleString()}
                      </td>
                      <td className="py-1.5 px-1.5 text-right font-mono text-slate-700">
                        {Math.round(labCost).toLocaleString()}
                      </td>
                      <td className="py-1.5 px-1.5 text-right font-mono text-slate-700">
                        {Math.round(ohCost).toLocaleString()}
                      </td>
                      <td className="py-1.5 px-1.5 text-right font-mono text-slate-700">
                        {Math.round(outCost).toLocaleString()}
                      </td>
                      <td className="py-1.5 px-1.5 text-right font-mono font-extrabold text-indigo-700 bg-indigo-50/30">
                        ₩{Math.round(row.totalStdUnitCost).toLocaleString()}
                      </td>
                      <td className="py-1.5 px-1.5 text-right font-mono font-semibold bg-orange-50/40 text-orange-950">
                        {row.erpActualUnitCost !== null ? (
                          <div title={row.erpActualSource || ""}>
                            ₩{Math.round(row.erpActualUnitCost).toLocaleString()}
                          </div>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>
                      <td className="py-1.5 px-1.5 text-right font-mono font-semibold">
                        {row.erpUnitCostDiff !== null ? (
                          <span
                            className={
                              row.erpUnitCostDiff > 0
                                ? "text-rose-600"
                                : row.erpUnitCostDiff < 0
                                ? "text-emerald-600"
                                : "text-slate-500"
                            }
                          >
                            {row.erpUnitCostDiff > 0 ? "+" : ""}
                            {Math.round(row.erpUnitCostDiff).toLocaleString()}
                          </span>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {filteredRollupResults.length === 0 && (
                  <tr>
                    <td colSpan={11} className="py-10 text-center text-slate-400">
                      조회된 원가 적상 결과가 없습니다.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* 우측: 선택 품목 표준원가 명세서 (Cost Sheet Breakdown) (5 cols) */}
        <div className="xl:col-span-5 bg-white rounded-lg border border-slate-200/80 shadow-2xs flex flex-col h-full min-h-0 overflow-hidden">
          <div className="px-3 py-1.5 border-b border-slate-100 bg-slate-50/70 shrink-0 flex items-center justify-between">
            <h2 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              품목별 표준원가 명세서 (Standard Cost Sheet)
            </h2>
            {selectedItem && (
              <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-extrabold border border-indigo-200">
                {selectedItem.itemCode}
              </span>
            )}
          </div>

          {selectedItem ? (
            <div className="p-2.5 flex flex-col gap-2 flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
              {/* 선택 품목 헤더 카드 */}
              <div className="bg-slate-900 text-white px-3 py-2 rounded-lg shrink-0 flex items-center justify-between">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-500/30 text-indigo-200 border border-indigo-400/30">
                      Level {selectedItem.lowLevelCode}
                    </span>
                    <span className="text-[10px] text-slate-300 truncate">{selectedItem.spec || "-"}</span>
                  </div>
                  <div className="text-xs font-extrabold mt-0.5 truncate">
                    {selectedItem.itemName} ({selectedItem.itemCode})
                  </div>
                  <div className="text-[10px] text-slate-400">
                    단위: 1 {selectedItem.unit} | 공정수율: {selectedItem.yieldRate.toFixed(1)}%
                  </div>
                </div>
                <div className="text-right shrink-0 ml-2">
                  <div className="text-[10px] text-slate-400">단위당 최종 표준원가</div>
                  <div className="text-lg font-black text-emerald-400">
                    ₩
                    {selectedItem.totalStdUnitCost.toLocaleString(undefined, {
                      minimumFractionDigits: 0,
                      maximumFractionDigits: 2,
                    })}
                  </div>
                </div>
              </div>

              {/* 5대 원가요소 비중 바 & 비교표 */}
              <div className="border border-slate-200 rounded-lg p-2.5 shrink-0">
                <div className="text-[11px] font-bold text-slate-800 mb-1.5 flex items-center justify-between">
                  <span>5대 원가요소별 단가 및 구성비 (누적 vs 당단계)</span>
                  <span className="text-[10px] font-normal text-slate-500">단위: 원 / {selectedItem.unit}</span>
                </div>

                {/* 누적 비중 프로그레스 바 */}
                {selectedItem.totalStdUnitCost > 0 && (
                  <div className="h-2 w-full rounded-full overflow-hidden flex bg-slate-100 mb-2">
                    <div
                      style={{
                        width: `${(selectedItem.mlMaterialCost / selectedItem.totalStdUnitCost) * 100}%`,
                      }}
                      className="bg-emerald-500"
                      title="원부재료비"
                    />
                    <div
                      style={{
                        width: `${(selectedItem.mlLaborCost / selectedItem.totalStdUnitCost) * 100}%`,
                      }}
                      className="bg-blue-500"
                      title="직접노무비"
                    />
                    <div
                      style={{
                        width: `${(selectedItem.mlVarOverheadCost / selectedItem.totalStdUnitCost) * 100}%`,
                      }}
                      className="bg-amber-500"
                      title="변동제조경비"
                    />
                    <div
                      style={{
                        width: `${(selectedItem.mlFixOverheadCost / selectedItem.totalStdUnitCost) * 100}%`,
                      }}
                      className="bg-purple-500"
                      title="고정제조경비"
                    />
                    <div
                      style={{
                        width: `${(selectedItem.mlOutsourceCost / selectedItem.totalStdUnitCost) * 100}%`,
                      }}
                      className="bg-rose-500"
                      title="외주가공비"
                    />
                  </div>
                )}

                <table className="w-full table-fixed text-[11px] border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 text-[10px]">
                      <th className="py-1 text-left w-[34%]">원가요소</th>
                      <th className="py-1 text-right w-[24%]">당단계(Single)</th>
                      <th className="py-1 text-right w-[24%]">누적(Multi)</th>
                      <th className="py-1 text-right w-[18%]">구성비(%)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {[
                      {
                        label: "1. 원부재료비",
                        dot: "bg-emerald-500",
                        sl: selectedItem.slMaterialCost,
                        ml: selectedItem.mlMaterialCost,
                      },
                      {
                        label: "2. 직접노무비",
                        dot: "bg-blue-500",
                        sl: selectedItem.slLaborCost,
                        ml: selectedItem.mlLaborCost,
                      },
                      {
                        label: "3. 변동제조경비",
                        dot: "bg-amber-500",
                        sl: selectedItem.slVarOverheadCost,
                        ml: selectedItem.mlVarOverheadCost,
                      },
                      {
                        label: "4. 고정제조경비",
                        dot: "bg-purple-500",
                        sl: selectedItem.slFixOverheadCost,
                        ml: selectedItem.mlFixOverheadCost,
                      },
                      {
                        label: "5. 외주가공비",
                        dot: "bg-rose-500",
                        sl: selectedItem.slOutsourceCost,
                        ml: selectedItem.mlOutsourceCost,
                      },
                    ].map((el) => {
                      const share =
                        selectedItem.totalStdUnitCost > 0
                          ? (el.ml / selectedItem.totalStdUnitCost) * 100
                          : 0;
                      return (
                        <tr key={el.label}>
                          <td className="py-1 font-semibold text-slate-700 flex items-center gap-1.5">
                            <span className={`w-2 h-2 rounded-full ${el.dot}`} />
                            {el.label}
                          </td>
                          <td className="py-1 text-right font-mono text-slate-600">
                            {el.sl.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                          </td>
                          <td className="py-1 text-right font-mono font-bold text-slate-900">
                            {el.ml.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                          </td>
                          <td className="py-1 text-right font-mono font-semibold text-indigo-600">
                            {share.toFixed(1)}%
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-slate-200 font-extrabold text-slate-900 bg-slate-50">
                      <td className="py-1.5 pl-1">합계 (단위당 표준원가)</td>
                      <td className="py-1.5 text-right font-mono">
                        {(
                          selectedItem.slMaterialCost +
                          selectedItem.slLaborCost +
                          selectedItem.slVarOverheadCost +
                          selectedItem.slFixOverheadCost +
                          selectedItem.slOutsourceCost
                        ).toLocaleString(undefined, { maximumFractionDigits: 1 })}
                      </td>
                      <td className="py-1.5 text-right font-mono text-indigo-700">
                        ₩
                        {selectedItem.totalStdUnitCost.toLocaleString(undefined, {
                          maximumFractionDigits: 1,
                        })}
                      </td>
                      <td className="py-1.5 text-right font-mono">100.0%</td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* 하위 BOM 투입 자품목 및 공정원가 산출 내역 */}
              <div className="border border-slate-200 rounded-lg p-2.5 flex-1 flex flex-col min-h-0">
                <div className="text-[11px] font-bold text-slate-800 mb-1.5 shrink-0 flex items-center justify-between">
                  <span>하위 BOM 투입 자품목 및 공정 원가 기여 내역</span>
                  <span className="text-[10px] font-medium text-slate-500">
                    투입 {selectedItemBomDetails.length}건
                  </span>
                </div>

                {selectedItemBomDetails.length > 0 ? (
                  <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
                    <table className="w-full table-fixed text-[10px] border-collapse">
                      <thead className="sticky top-0 bg-slate-50">
                        <tr className="border-b border-slate-200 text-slate-600 font-bold">
                          <th className="py-1 px-1.5 text-left w-[32%]">투입 자품목 / 작업공정</th>
                          <th className="py-1 px-1 text-right w-[14%]">표준투입량</th>
                          <th className="py-1 px-1 text-right w-[13%]">자품목단가</th>
                          <th className="py-1 px-1 text-right w-[14%]">재료비기여</th>
                          <th className="py-1 px-1 text-right w-[13%]">가공/외주</th>
                          <th className="py-1 px-1 text-right w-[14%]">합계</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedItemBomDetails.map((b) => {
                          const convCost =
                            b.laborCostContribution +
                            b.varOverheadCostContribution +
                            b.fixOverheadCostContribution +
                            b.outsourceCostContribution;
                          return (
                            <tr key={b.id} className="hover:bg-slate-50">
                              <td className="py-1 px-1.5 truncate" title={`${b.childItemCode} ${b.childItemName}`}>
                                <div className="font-bold text-slate-800 truncate">
                                  {b.childItemCode} ({b.childItemName})
                                </div>
                                <div className="text-[9px] text-slate-500 truncate">
                                  {b.isOutsourced
                                    ? `외주: ${b.outsourceVendor || "외주처"}`
                                    : b.workCenterCode
                                      ? `공정: ${b.workCenterName || b.workCenterCode} (${b.stdWorkHours}MH)`
                                      : "공정 없음"}
                                </div>
                              </td>
                              <td className="py-1 px-1 text-right font-mono text-slate-700">
                                {b.stdInputQty.toFixed(3)} {b.childUnit}
                              </td>
                              <td className="py-1 px-1 text-right font-mono text-slate-600">
                                {Math.round(b.childUnitStdCost).toLocaleString()}
                              </td>
                              <td className="py-1 px-1 text-right font-mono font-semibold text-emerald-700">
                                {Math.round(b.childMaterialCostContribution).toLocaleString()}
                              </td>
                              <td className="py-1 px-1 text-right font-mono font-semibold text-blue-700">
                                {Math.round(convCost).toLocaleString()}
                              </td>
                              <td className="py-1 px-1 text-right font-mono font-extrabold text-slate-900">
                                {Math.round(b.rowTotalCost).toLocaleString()}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="py-4 text-center text-[11px] text-slate-400 bg-slate-50/60 rounded-lg">
                    원부재료(최하위 레벨 품목)이므로 하위 BOM 투입 내역이 없으며, 구매 표준단가가 원부재료비로 직접 반영됩니다.
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="p-8 text-center text-xs text-slate-400">
              품목을 선택해 주세요.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

