"use client";

import React, { useCallback, useEffect, useState, useTransition } from "react";
import {
  Calendar,
  CheckCircle2,
  Database,
  Download,
  Factory,
  FileSpreadsheet,
  GitBranch,
  RefreshCw,
  Search,
} from "lucide-react";
import {
  applyErpProdBomToStdCostVersion,
  getStdCost0007Data,
  type StdCost0007DataResponse,
} from "@/app/actions/stdcost/stdcost-0007";

export function Stdcost0007Screen() {
  const [data, setData] = useState<StdCost0007DataResponse | null>(null);
  const [versionCode, setVersionCode] = useState<string>("");
  const [factUnit, setFactUnit] = useState<string>("1");
  const [inputDateFr, setInputDateFr] = useState<string>("2026-11-01");
  const [inputDateTo, setInputDateTo] = useState<string>("2026-11-06");
  const [deptFilter, setDeptFilter] = useState<string>("ALL");
  const [procFilter, setProcFilter] = useState<string>("ALL");
  const [assetFilter, setAssetFilter] = useState<string>("ALL");
  const [isHarm, setIsHarm] = useState<"0" | "1">("0");
  const [keyword, setKeyword] = useState<string>("");

  const [activeTab, setActiveTab] = useState<"DETAIL" | "BOM_SUMMARY">("DETAIL");
  const [qtyBasis, setQtyBasis] = useState<"ACTUAL" | "PLANNED">("ACTUAL");
  const [selectedBomKeys, setSelectedBomKeys] = useState<Set<string>>(new Set());

  const [hasSearched, setHasSearched] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isPending, startTransition] = useTransition();
  const [toastMsg, setToastMsg] = useState<string | null>(null);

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
      inputDateFr?: string;
      inputDateTo?: string;
      deptFilter?: string;
      procFilter?: string;
      assetFilter?: string;
      isHarm?: "0" | "1";
      keyword?: string;
    }) => {
      setHasSearched(true);
      setIsLoading(true);
      try {
        const res = await getStdCost0007Data({
          versionCode: override?.versionCode ?? (versionCode || undefined),
          factUnit: override?.factUnit ?? factUnit,
          inputDateFr: override?.inputDateFr ?? inputDateFr,
          inputDateTo: override?.inputDateTo ?? inputDateTo,
          deptFilter: override?.deptFilter ?? deptFilter,
          procFilter: override?.procFilter ?? procFilter,
          assetFilter: override?.assetFilter ?? assetFilter,
          isHarm: override?.isHarm ?? isHarm,
          keyword: override?.keyword ?? keyword,
        });
        setData(res);
        if (res.activeVersion && !versionCode) {
          setVersionCode(res.activeVersion.versionCode);
        }
      } catch (err) {
        console.error("Failed to load STDCOST_0007 data:", err);
      } finally {
        setIsLoading(false);
      }
    },
    [
      versionCode,
      factUnit,
      inputDateFr,
      inputDateTo,
      deptFilter,
      procFilter,
      assetFilter,
      isHarm,
      keyword,
    ]
  );

  // 화면 오픈 시에는 ERP SP(duksan_SPDSFCMatInputListQuery)를 실행하지 않고 버전 목록만 초기화
  useEffect(() => {
    let mounted = true;
    getStdCost0007Data({ metaOnly: true })
      .then((res) => {
        if (!mounted) return;
        setData(res);
        if (res.activeVersion) {
          setVersionCode(res.activeVersion.versionCode);
        }
      })
      .catch((err) => console.error("Failed to load STDCOST_0007 meta:", err));
    return () => {
      mounted = false;
    };
  }, []);

  const handleSearchSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    loadData();
  };

  const toggleBomKeySelection = (summaryKey: string) => {
    if (!summaryKey) return;
    setSelectedBomKeys((prev) => {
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
    const allKeys = (data?.bomSummaries ?? []).map((s) => s.summaryKey).filter(Boolean);
    if (selectedBomKeys.size === allKeys.length && allKeys.length > 0) {
      setSelectedBomKeys(new Set());
    } else {
      setSelectedBomKeys(new Set(allKeys));
    }
  };

  const handleApplyBomToStdCost = () => {
    const targetVer = data?.activeVersion?.versionCode || versionCode;
    if (!targetVer) return;
    if (selectedBomKeys.size === 0) {
      alert("표준원가 BOM에 반영할 생산품-투입자재 항목을 먼저 선택(체크)해 주세요.");
      return;
    }

    const targets = (data?.bomSummaries ?? []).filter((b) =>
      selectedBomKeys.has(b.summaryKey)
    );
    if (targets.length === 0) return;

    startTransition(async () => {
      const res = await applyErpProdBomToStdCostVersion({
        versionCode: targetVer,
        qtyBasis,
        items: targets.map((b) => ({
          goodItemNo: b.goodItemNo,
          goodItemName: b.goodItemName,
          goodItemSpec: b.goodItemSpec,
          matItemNo: b.matItemNo,
          matItemName: b.matItemName,
          matItemSpec: b.matItemSpec,
          matUnitName: b.matUnitName,
          mappedMatStdType: b.mappedMatStdType,
          procName: b.procName,
          workCenterName: b.workCenterName,
          cctrSeq: b.cctrSeq,
          cctrName: b.cctrName,
          unitNetQty:
            qtyBasis === "ACTUAL" ? b.avgActualUnitQty : b.avgPlannedUnitQty,
        })),
      });

      if (!res.success) {
        alert(res.error || "표준원가 BOM 반영 실패");
        return;
      }

      showToast(
        `✅ 선택된 ${res.appliedBomCount}건의 생산품-자재투입 BOM 및 워크센터가 [${targetVer}] 표준원가 버전에 반영되었습니다.`
      );
      setSelectedBomKeys(new Set());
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

      {/* 1. 상단 타이틀 및 표준원가 BOM 연동 컨트롤 (고밀도 1줄 구성) */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white px-3.5 py-2 rounded-xl border border-slate-200/80 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase bg-indigo-50 text-indigo-700 border border-indigo-200 rounded">
            STDCOST_0007
          </span>
          <h1 className="text-sm font-bold text-slate-900 tracking-tight">
            ERP 생산 자재 투입 조회
          </h1>
          <span className="px-2 py-0.5 text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded flex items-center gap-1">
            <Database className="w-3 h-3" />
            dbo.duksan_SPDSFCMatInputListQuery
          </span>
          <span className="hidden 2xl:inline text-[11px] text-slate-400">
            | 생산실적 자재투입 내역 조회 및 표준원가 BOM/워크센터 연동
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

          {/* BOM 소요량 적용 기준 */}
          <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1">
            <span className="text-[10px] font-semibold text-slate-500">소요량 기준:</span>
            <select
              value={qtyBasis}
              onChange={(e) => setQtyBasis(e.target.value as "ACTUAL" | "PLANNED")}
              className="bg-transparent text-[11px] font-bold text-indigo-700 focus:outline-hidden cursor-pointer"
            >
              <option value="ACTUAL">실제 단위투입량</option>
              <option value="PLANNED">계획 단위소요량</option>
            </select>
          </div>

          <button
            type="button"
            onClick={handleApplyBomToStdCost}
            disabled={isPending || selectedBomKeys.size === 0}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold shadow-2xs transition cursor-pointer disabled:opacity-40"
          >
            <Download className="w-3 h-3" />
            선택 ({selectedBomKeys.size}건) 표준 BOM 반영
          </button>
        </div>
      </div>

      {/* 2. ERP 스타일 조회 조건 및 요약 합계 패널 (컴팩트 2행) */}
      <form
        onSubmit={handleSearchSubmit}
        className="bg-white rounded-xl border border-slate-200/80 px-3 py-2 shadow-2xs space-y-1.5"
      >
        <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-6 gap-1.5">
          {/* 투입일 기간 */}
          <div className="xl:col-span-2 flex flex-wrap items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1">
            <Calendar className="w-3 h-3 text-indigo-600 shrink-0" />
            <span className="font-bold text-slate-700">투입일:</span>
            <input
              type="date"
              value={inputDateFr}
              onChange={(e) => setInputDateFr(e.target.value)}
              className="bg-white border border-slate-300 rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold"
            />
            <span className="text-slate-400">~</span>
            <input
              type="date"
              value={inputDateTo}
              onChange={(e) => setInputDateTo(e.target.value)}
              className="bg-white border border-slate-300 rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold"
            />
            <button
              type="button"
              onClick={() => {
                setInputDateFr("2026-11-01");
                setInputDateTo("2026-11-30");
              }}
              className="px-1.5 py-0.5 rounded bg-white border border-slate-200 hover:bg-slate-100 text-[10px] font-semibold text-slate-600 cursor-pointer"
            >
              11월
            </button>
            <button
              type="button"
              onClick={() => {
                setInputDateFr("2026-10-01");
                setInputDateTo("2026-11-06");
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

          {/* 투입자재 자산분류 */}
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1">
            <span className="font-bold text-slate-600 shrink-0">자재분류:</span>
            <select
              value={assetFilter}
              onChange={(e) => {
                const v = e.target.value;
                setAssetFilter(v);
                if (hasSearched) {
                  loadData({ assetFilter: v });
                }
              }}
              className="w-full bg-transparent font-semibold text-slate-900 focus:outline-hidden"
            >
              <option value="ALL">전체 자산분류</option>
              {(data?.assetOptions ?? []).map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 2행: 검색어 + 유해화학물질 필터 + SP 조회 버튼 + 요약 지표 */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
          <div className="flex items-center gap-1.5 flex-1 min-w-[260px]">
            <button
              type="button"
              onClick={handleToggleSelectAll}
              className="h-7 px-2.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 font-bold text-slate-700 cursor-pointer shrink-0"
            >
              {selectedBomKeys.size > 0 &&
              selectedBomKeys.size === (data?.bomSummaries.length ?? 0)
                ? "전체해제"
                : "전체선택"}
            </button>

            <select
              value={isHarm}
              onChange={(e) => {
                const v = e.target.value as "0" | "1";
                setIsHarm(v);
                if (hasSearched) {
                  loadData({ isHarm: v });
                }
              }}
              className="h-7 px-2 rounded-lg border border-slate-300 bg-white text-[11px] font-semibold text-slate-700"
            >
              <option value="0">유해물질: 전체(0)</option>
              <option value="1">유해물질만(1)</option>
            </select>

            <div className="relative flex-1">
              <Search className="w-3 h-3 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="생산품명/품번(GoodItem), 투입자재명/품번(MatItem), 작업지시번호, LOT번호, 워크센터 검색..."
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

          {/* 우측 생산/자재투입 요약 배지 */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1">
              <span className="text-[10px] font-semibold text-slate-500">작업지시/생산품</span>
              <span className="font-mono font-extrabold text-slate-900">
                {(data?.totals.uniqueWorkOrderCount ?? 0).toLocaleString()}건 /{" "}
                {(data?.totals.uniqueGoodItemCount ?? 0).toLocaleString()}품목
              </span>
            </div>

            <div className="flex items-center gap-1.5 bg-emerald-50/70 border border-emerald-200 rounded-lg px-2.5 py-1">
              <span className="text-[10px] font-semibold text-emerald-700">양품생산계</span>
              <span className="font-mono font-extrabold text-emerald-900">
                {(data?.totals.sumProdOkQty ?? 0).toLocaleString()}
              </span>
            </div>

            <div className="flex items-center gap-1.5 bg-indigo-50 border border-indigo-200 rounded-lg px-2.5 py-1">
              <span className="text-[10px] font-bold text-indigo-700">자재투입량계</span>
              <span className="font-mono font-extrabold text-indigo-900">
                {(data?.totals.sumMatInputQty ?? 0).toLocaleString()}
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
              1. ERP 생산실적 및 자재투입 건별 내역 ({data?.totals.rowCount ?? 0}건)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("BOM_SUMMARY")}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer flex items-center gap-1 ${
                activeTab === "BOM_SUMMARY"
                  ? "bg-indigo-600 text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <GitBranch className="w-3 h-3" />
              2. 생산품별 자재투입 집계 및 표준 BOM 비교 ({data?.bomSummaries.length ?? 0}건)
            </button>
          </div>

          <div className="text-[10px] text-slate-500 flex items-center gap-1">
            <Factory className="w-3 h-3 text-indigo-600" />
            <span>
              체크박스로 생산품-투입자재 항목 선택 후{" "}
              <strong className="text-indigo-700">[선택 표준 BOM 반영]</strong> 클릭 시{" "}
              <code>STDCOST_0001</code> / <code>STDCOST_0002</code>에 즉시 반영
            </span>
          </div>
        </div>

        {/* 탭 1: ERP 생산실적 및 자재투입 건별 내역 그리드 (단일화면 고정폭) */}
        {activeTab === "DETAIL" && (
          <div className="overflow-y-auto overflow-x-hidden flex-1 min-h-0">
            <table className="w-full table-fixed border-collapse text-left text-[11px]">
              <thead className="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold sticky top-0 z-10">
                <tr>
                  <th className="w-[28px] py-1.5 px-1 text-center">선택</th>
                  <th className="w-[5.5%] py-1.5 px-1.5 text-center">투입일</th>
                  <th className="w-[7%] py-1.5 px-1.5">작업지시번호</th>
                  <th className="w-[9.5%] py-1.5 px-1.5">부서 / 워크센터</th>
                  <th className="w-[4.5%] py-1.5 px-1 text-center">공정</th>
                  <th className="w-[6%] py-1.5 px-1.5 bg-indigo-50/60 text-indigo-950">생산품번</th>
                  <th className="w-[13.5%] py-1.5 px-1.5 bg-indigo-50/60 text-indigo-950">생산품명 (규격/LOT)</th>
                  <th className="w-[5.5%] py-1.5 px-1.5 text-right bg-indigo-50/60 text-indigo-950">양품수량</th>
                  <th className="w-[6.5%] py-1.5 px-1.5 bg-emerald-50/60 text-emerald-950">자재품번</th>
                  <th className="w-[14%] py-1.5 px-1.5 bg-emerald-50/60 text-emerald-950">투입자재명 (규격/LOT)</th>
                  <th className="w-[4.5%] py-1.5 px-1 text-center bg-emerald-50/60 text-emerald-950">분류</th>
                  <th className="w-[3.5%] py-1.5 px-1 text-center">단위</th>
                  <th className="w-[5.5%] py-1.5 px-1.5 text-right">소요량</th>
                  <th className="w-[6%] py-1.5 px-1.5 text-right font-extrabold text-amber-900 bg-amber-50/60">
                    실제투입
                  </th>
                  <th className="w-[4.5%] py-1.5 px-1.5 text-right">차이</th>
                  <th className="w-[5.5%] py-1.5 px-1 text-center">표준BOM</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 leading-tight">
                {(data?.rows ?? []).map((row) => {
                  const summaryKey = `${row.goodItemNo}__${row.matItemNo}`;
                  const isChecked = selectedBomKeys.has(summaryKey);

                  return (
                    <tr
                      key={row.rowKey}
                      onClick={() => toggleBomKeySelection(summaryKey)}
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
                          onChange={() => toggleBomKeySelection(summaryKey)}
                          className="size-3 accent-indigo-600 cursor-pointer"
                        />
                      </td>
                      <td className="py-1 px-1.5 text-center font-mono text-slate-700">
                        {row.inputDate}
                      </td>
                      <td
                        className="py-1 px-1.5 font-mono font-semibold text-slate-800 truncate"
                        title={row.workOrderNo}
                      >
                        {row.workOrderNo}
                      </td>
                      <td
                        className="py-1 px-1.5 text-slate-700 truncate"
                        title={`${row.deptName} / ${row.workCenterName} (${row.isOspName})`}
                      >
                        <span className="font-semibold">{row.deptName}</span>
                        {row.workCenterName && (
                          <span className="ml-1 text-[10px] text-slate-500">· {row.workCenterName}</span>
                        )}
                      </td>
                      <td className="py-1 px-1 text-center">
                        <span className="px-1 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px]">
                          {row.procName || "-"}
                        </span>
                      </td>
                      <td
                        className="py-1 px-1.5 font-mono font-bold text-indigo-700 bg-indigo-50/20 truncate"
                        title={row.goodItemNo}
                      >
                        {row.goodItemNo}
                      </td>
                      <td
                        className="py-1 px-1.5 bg-indigo-50/20 truncate"
                        title={`${row.goodItemName} | 규격: ${row.goodItemSpec || "-"} | LOT: ${row.rRealLotNo || "-"}`}
                      >
                        <span className="font-bold text-slate-900">{row.goodItemName}</span>
                        {(row.goodItemSpec || row.rRealLotNo) && (
                          <span className="ml-1 text-[10px] text-slate-500">
                            ({row.goodItemSpec || row.rRealLotNo})
                          </span>
                        )}
                      </td>
                      <td className="py-1 px-1.5 text-right font-mono font-bold text-indigo-900 bg-indigo-50/20 truncate">
                        {row.okQty.toLocaleString()}
                      </td>
                      <td
                        className="py-1 px-1.5 font-mono font-bold text-emerald-700 bg-emerald-50/20 truncate"
                        title={row.matItemNo}
                      >
                        {row.matItemNo}
                      </td>
                      <td
                        className="py-1 px-1.5 bg-emerald-50/20 truncate"
                        title={`${row.matItemName} | 규격: ${row.matItemSpec || "-"} | LOT: ${row.realLotNo || "-"}`}
                      >
                        <span className="font-bold text-slate-900">{row.matItemName}</span>
                        {(row.matItemSpec || row.realLotNo) && (
                          <span className="ml-1 text-[10px] text-slate-500">
                            ({row.matItemSpec || row.realLotNo})
                          </span>
                        )}
                      </td>
                      <td className="py-1 px-1 text-center bg-emerald-50/20">
                        <span className="px-1 py-0.5 rounded bg-white border border-slate-200 text-slate-700 font-bold text-[10px]">
                          {row.assetName}
                        </span>
                      </td>
                      <td className="py-1 px-1 text-center font-mono text-slate-700">
                        {row.matUnitName}
                      </td>
                      <td className="py-1 px-1.5 text-right font-mono text-slate-700 truncate">
                        {row.matNeedQty.toLocaleString()}
                      </td>
                      <td className="py-1 px-1.5 text-right font-mono font-extrabold text-amber-900 bg-amber-50/30 truncate">
                        {row.qty.toLocaleString()}
                      </td>
                      <td className="py-1 px-1.5 text-right font-mono text-slate-600 truncate">
                        {row.matNeedBalance.toLocaleString()}
                      </td>
                      <td className="py-1 px-1 text-center">
                        {row.isBomRegisteredInStd ? (
                          <span className="px-1 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                            등록({row.stdBomNetQty})
                          </span>
                        ) : (
                          <span className="px-1 py-0.5 rounded bg-slate-100 text-slate-500 text-[10px]">
                            미등록
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {!isLoading && (data?.rows ?? []).length === 0 && (
                  <tr>
                    <td colSpan={16} className="py-10 text-center text-slate-400">
                      {hasSearched
                        ? "해당 조건에 조회된 ERP 생산실적 및 자재투입 내역이 없습니다."
                        : "상단 투입일 기간 및 생산사업장 조건을 확인한 후 [SP 조회] 버튼을 클릭하면 ERP 생산실적을 조회합니다."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* 탭 2: 생산품별 자재투입 집계 및 표준 BOM 비교 그리드 */}
        {activeTab === "BOM_SUMMARY" && (
          <div className="overflow-y-auto overflow-x-hidden flex-1 min-h-0">
            <table className="w-full table-fixed border-collapse text-left text-[11px]">
              <thead className="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold sticky top-0 z-10">
                <tr>
                  <th className="w-[28px] py-1.5 px-1 text-center">선택</th>
                  <th className="w-[6%] py-1.5 px-1.5 bg-indigo-50/60 text-indigo-950">생산품번</th>
                  <th className="w-[15%] py-1.5 px-1.5 bg-indigo-50/60 text-indigo-950">생산품명 / 규격</th>
                  <th className="w-[6.5%] py-1.5 px-1.5 bg-emerald-50/60 text-emerald-950">자재품번</th>
                  <th className="w-[15%] py-1.5 px-1.5 bg-emerald-50/60 text-emerald-950">투입자재명 / 규격</th>
                  <th className="w-[6%] py-1.5 px-1 text-center">분류/단위</th>
                  <th className="w-[10%] py-1.5 px-1.5">공정 / 워크센터</th>
                  <th className="w-[4.5%] py-1.5 px-1.5 text-right">지시수</th>
                  <th className="w-[6.5%] py-1.5 px-1.5 text-right">총생산량</th>
                  <th className="w-[6.5%] py-1.5 px-1.5 text-right">총투입량</th>
                  <th className="w-[6.5%] py-1.5 px-1.5 text-right bg-slate-100/80">
                    계획단위소요
                  </th>
                  <th className="w-[6.5%] py-1.5 px-1.5 text-right bg-amber-50/60 text-amber-900">
                    실제단위투입
                  </th>
                  <th className="w-[5.5%] py-1.5 px-1.5 text-right bg-indigo-50/60 text-indigo-900">
                    표준BOM
                  </th>
                  <th className="w-[4.5%] py-1.5 px-1 text-center">상태</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 leading-tight">
                {(data?.bomSummaries ?? []).map((b) => {
                  const isChecked = selectedBomKeys.has(b.summaryKey);

                  return (
                    <tr
                      key={b.summaryKey}
                      onClick={() => toggleBomKeySelection(b.summaryKey)}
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
                          onChange={() => toggleBomKeySelection(b.summaryKey)}
                          className="size-3 accent-indigo-600 cursor-pointer"
                        />
                      </td>
                      <td className="py-1 px-2 font-mono font-bold text-indigo-700 bg-indigo-50/15">
                        {b.goodItemNo}
                      </td>
                      <td className="py-1 px-2 bg-indigo-50/15">
                        <span className="font-bold text-slate-900">{b.goodItemName}</span>
                        {b.goodItemSpec && (
                          <span className="ml-1.5 text-[10px] text-slate-500">({b.goodItemSpec})</span>
                        )}
                      </td>
                      <td className="py-1 px-2 font-mono font-bold text-emerald-700 bg-emerald-50/15">
                        {b.matItemNo}
                      </td>
                      <td className="py-1 px-2 bg-emerald-50/15">
                        <span className="font-bold text-slate-900">{b.matItemName}</span>
                        {b.matItemSpec && (
                          <span className="ml-1.5 text-[10px] text-slate-500">({b.matItemSpec})</span>
                        )}
                      </td>
                      <td className="py-1 px-2 text-center">
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px]">
                          {b.assetName} ({b.matUnitName})
                        </span>
                      </td>
                      <td className="py-1 px-2 text-slate-700">
                        <span className="font-bold text-slate-800">{b.procName || "공정"}</span>
                        <span className="ml-1 text-[10px] text-slate-500">· {b.workCenterName}</span>
                      </td>
                      <td className="py-1 px-2 text-right font-mono text-slate-600">
                        {b.workOrderCount}건
                      </td>
                      <td className="py-1 px-2 text-right font-mono font-bold text-slate-900">
                        {b.totalProdOkQty.toLocaleString()}
                      </td>
                      <td className="py-1 px-2 text-right font-mono font-bold text-slate-900">
                        {b.totalMatInputQty.toLocaleString()}
                      </td>
                      <td className="py-1 px-2 text-right font-mono font-semibold text-slate-700">
                        {b.avgPlannedUnitQty.toLocaleString(undefined, {
                          maximumFractionDigits: 6,
                        })}
                      </td>
                      <td className="py-1 px-2 text-right font-mono font-extrabold text-amber-900 bg-amber-50/30">
                        {b.avgActualUnitQty.toLocaleString(undefined, {
                          maximumFractionDigits: 6,
                        })}
                      </td>
                      <td className="py-1 px-2 text-right font-mono bg-indigo-50/30">
                        {b.stdBomNetQty !== null ? (
                          <span className="font-bold text-indigo-700">
                            {b.stdBomNetQty.toLocaleString(undefined, {
                              maximumFractionDigits: 6,
                            })}
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-400">미등록</span>
                        )}
                      </td>
                      <td className="py-1 px-2 text-center">
                        {b.isBomRegisteredInStd ? (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                            등록됨
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-bold">
                            신규대상
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {!isLoading && (data?.bomSummaries ?? []).length === 0 && (
                  <tr>
                    <td colSpan={14} className="py-10 text-center text-slate-400">
                      {hasSearched
                        ? "해당 기간에 집계된 생산품별 자재투입 BOM 내역이 없습니다."
                        : "상단 투입일 기간 및 조건을 확인한 후 [SP 조회] 버튼을 클릭하면 생산품별 자재투입 소요량을 집계합니다."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

