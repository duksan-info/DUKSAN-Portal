"use client";

import React, { useState, useEffect, useTransition, useCallback } from "react";
import {
  Search,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ArrowUpRight,
  Layers,
  ListTree,
} from "lucide-react";
import {
  getStdCost0010Data,
  getStdCost0010ItemAccountDetail,
  applyErpProdGoodCostToStdCostVersion,
  type StdCost0010PageData,
  type ErpProdFGoodCostRow,
  type ErpProdFGoodAccountDetailRow,
} from "@/app/actions/stdcost/stdcost-0010";

function fmtInt(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "-";
  return Math.round(Number(n)).toLocaleString("ko-KR");
}

function fmtQty(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "-";
  return Number(n).toLocaleString("ko-KR", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
}

function fmtUnit(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "-";
  return Number(n).toLocaleString("ko-KR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function formatYMDisplay(ym: string): string {
  if (!ym || ym.length !== 6) return ym;
  return `${ym.slice(0, 4)}-${ym.slice(4, 6)}`;
}

export function Stdcost0010Screen() {
  const [data, setData] = useState<StdCost0010PageData | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [isDetailLoading, setIsDetailLoading] = useState(false);

  // 조회 조건 (ERP _SESMCProdFGoodCostQuery 파라미터와 1:1 매핑)
  const [versionCode, setVersionCode] = useState<string>("2026-H1-STD");
  const [costUnit, setCostUnit] = useState<string>("1");
  const [costYM, setCostYM] = useState<string>("202609");
  const [assetSeq, setAssetSeq] = useState<string>("ALL");
  const [classKeyword, setClassKeyword] = useState<string>("");
  const [itemName, setItemName] = useState<string>("");
  const [itemNo, setItemNo] = useState<string>("");

  // 상단 그리드 선택 및 체크박스 상태
  const [selectedProduct, setSelectedProduct] =
    useState<ErpProdFGoodCostRow | null>(null);
  const [checkedKeys, setCheckedKeys] = useState<Set<string>>(new Set());

  // 하단 그리드 (선택 제품의 관리회계 계정과목별 상세: _SESMZItemListQuery)
  const [detailRows, setDetailRows] = useState<ErpProdFGoodAccountDetailRow[]>(
    []
  );
  const [detailTotals, setDetailTotals] = useState<{
    sumPreProcAmt: number;
    sumInputAmt: number;
    sumSubFCost: number;
    sumProcAmt: number;
    sumProdCost: number;
  }>({
    sumPreProcAmt: 0,
    sumInputAmt: 0,
    sumSubFCost: 0,
    sumProcAmt: 0,
    sumProdCost: 0,
  });
  const [detailKeyword, setDetailKeyword] = useState<string>("");

  const [toast, setToast] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const showToast = (type: "success" | "error", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4500);
  };

  // 특정 제품 행 클릭 시 하단 관리회계 계정과목별 상세 조회 (_SESMZItemListQuery)
  const loadProductAccountDetail = useCallback(
    async (row: ErpProdFGoodCostRow, targetYM: string, targetUnit: string) => {
      setSelectedProduct(row);
      setIsDetailLoading(true);
      try {
        const res = await getStdCost0010ItemAccountDetail({
          costYM: targetYM,
          itemSeq: row.itemSeq,
          assetSeq: row.assetSeq,
          inQty: row.inQty,
          procAmt: row.procAmt,
          workOrderSeq: row.workOrderSeq,
          costUnit: targetUnit,
          smCostMng: "5512001",
        });
        setDetailRows(res.details);
        setDetailTotals(res.totals);
      } catch (err) {
        showToast(
          "error",
          err instanceof Error
            ? err.message
            : "제품 계정과목 상세 조회 중 오류가 발생했습니다."
        );
      } finally {
        setIsDetailLoading(false);
      }
    },
    []
  );

  // 초기 진입 시 메타 정보만 로드 (자동 조회 방지)
  useEffect(() => {
    let mounted = true;
    getStdCost0010Data({ metaOnly: true })
      .then((res) => {
        if (!mounted) return;
        setData(res);
        if (res.selectedVersionCode) setVersionCode(res.selectedVersionCode);
        if (res.latestCostYM) setCostYM(res.latestCostYM);
      })
      .catch((err) => {
        if (!mounted) return;
        showToast(
          "error",
          err instanceof Error
            ? err.message
            : "초기 설정 로드 중 오류가 발생했습니다."
        );
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleSearch = (overrideYM?: string) => {
    const targetYM = overrideYM ?? costYM;
    startTransition(async () => {
      try {
        const res = await getStdCost0010Data({
          versionCode,
          costYM: targetYM,
          costUnit,
          smCostMng: "5512001",
          fsDomainSeq: "11",
          assetSeq,
          classKeyword,
          itemName,
          itemNo,
          metaOnly: false,
        });
        setData(res);
        setHasSearched(true);
        setCheckedKeys(new Set());

        if (res.rows.length > 0) {
          await loadProductAccountDetail(res.rows[0], targetYM, costUnit);
        } else {
          setSelectedProduct(null);
          setDetailRows([]);
          setDetailTotals({
            sumPreProcAmt: 0,
            sumInputAmt: 0,
            sumSubFCost: 0,
            sumProcAmt: 0,
            sumProdCost: 0,
          });
        }
      } catch (err) {
        showToast(
          "error",
          err instanceof Error
            ? err.message
            : "ERP 제품별 실제원가 조회 중 오류가 발생했습니다."
        );
      }
    });
  };

  const rows = data?.rows ?? [];

  const toggleAll = (checked: boolean) => {
    if (!checked) {
      setCheckedKeys(new Set());
      return;
    }
    setCheckedKeys(new Set(rows.map((r) => r.rowKey)));
  };

  const toggleRow = (key: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = new Set(checkedKeys);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setCheckedKeys(next);
  };

  const handleApplyToStdCost = () => {
    const selectedRows = rows.filter((r) => checkedKeys.has(r.rowKey));
    if (!selectedRows.length) {
      showToast(
        "error",
        "표준원가 및 차이분석에 반영할 제품을 상단 목록에서 1건 이상 체크해 주세요."
      );
      return;
    }

    startTransition(async () => {
      try {
        const res = await applyErpProdGoodCostToStdCostVersion({
          versionCode,
          costYM,
          items: selectedRows.map((r) => ({
            itemNo: r.itemNo,
            itemName: r.itemName,
            spec: r.spec,
            unitName: r.unitName,
            assetName: r.assetName,
            inQty: r.inQty,
            prodAmtUnit: r.prodAmtUnit,
            unitMatCost: r.unitMatCost,
            unitLaborCost: r.unitLaborCost,
            unitExpCost: r.unitExpCost,
          })),
        });
        showToast(
          "success",
          `[${versionCode}] 버전에 제품 ${res.syncedItemCount}건 실단가 및 ${res.yearMonth}월 차이분석 ${res.syncedVarianceCount}건을 반영했습니다.`
        );
        handleSearch();
      } catch (err) {
        showToast(
          "error",
          err instanceof Error
            ? err.message
            : "표준원가 반영 중 오류가 발생했습니다."
        );
      }
    });
  };

  const filteredDetailRows = detailRows.filter((d) => {
    if (!detailKeyword.trim()) return true;
    const kw = detailKeyword.trim().toLowerCase();
    return (
      d.costAccName.toLowerCase().includes(kw) ||
      d.costCategoryLabel.toLowerCase().includes(kw)
    );
  });

  return (
    <div className="w-full max-w-none h-full flex flex-col overflow-hidden p-2.5 gap-1.5 text-[11px] bg-slate-50/40 text-slate-800">
      {/* 토스트 알림 */}
      {toast && (
        <div
          className={`fixed top-3 right-4 z-50 flex items-center gap-2 px-3.5 py-2 rounded-lg shadow-lg border text-xs font-medium ${toast.type === "success"
              ? "bg-emerald-950 text-emerald-100 border-emerald-700"
              : "bg-rose-950 text-rose-100 border-rose-700"
            }`}
        >
          {toast.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* 1. 상단 타이틀 & 표준원가 연동 툴바 */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-3 py-1.5 shadow-2xs">
        <div className="flex items-center gap-2">
          <span className="px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-700 font-mono font-bold text-[10px]">
            STDCOST_0010
          </span>
          <h1 className="text-xs font-bold text-slate-900">
            ERP 실제원가(제품별) 조회 (제품별제조원가조회 Cost관리용)
          </h1>
          <span className="hidden xl:inline-flex items-center gap-1 text-[10px] text-slate-500 font-mono bg-slate-100 px-1.5 py-0.5 rounded">
            SP: _SESMCProdFGoodCostQuery (@ServiceSeq=3135) / _SESMZItemListQuery (@ServiceSeq=4546, @PgmSeq=696)
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 text-[11px]">
            <span className="text-slate-500 font-medium">비교/반영 표준원가 버전:</span>
            <select
              value={versionCode}
              onChange={(e) => setVersionCode(e.target.value)}
              className="h-6 rounded border border-slate-300 bg-slate-50 px-2 text-[11px] font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none"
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
            onClick={handleApplyToStdCost}
            disabled={isPending || checkedKeys.size === 0}
            className="inline-flex items-center gap-1 h-6 px-2.5 rounded bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white font-semibold text-[11px] transition-colors cursor-pointer"
          >
            <ArrowUpRight className="w-3.5 h-3.5" />
            <span>선택 제품 표준원가·차이분석 반영 ({checkedKeys.size}건)</span>
          </button>

          <button
            type="button"
            onClick={() => handleSearch()}
            disabled={isPending}
            className="inline-flex items-center gap-1 h-6 px-3 rounded bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold text-[11px] shadow-2xs transition-colors cursor-pointer"
          >
            {isPending ? (
              <RefreshCw className="w-3 h-3 animate-spin" />
            ) : (
              <Search className="w-3 h-3" />
            )}
            <span>조회</span>
          </button>
        </div>
      </div>

      {/* 2. 조회조건 바 (ERP 화면과 동일한 구성) */}
      <div className="shrink-0 bg-white border border-slate-200 rounded-lg px-3 py-1.5 shadow-2xs flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <div className="flex items-center gap-1">
            <span className="text-rose-600 font-bold text-[10px]">*</span>
            <label className="text-slate-600 font-semibold">회계단위</label>
            <select
              value={costUnit}
              onChange={(e) => setCostUnit(e.target.value)}
              className="h-6 rounded border border-slate-300 bg-rose-50/40 px-2 text-[11px] font-medium text-slate-800"
            >
              <option value="1">덕산약품공업 (CostUnit=1)</option>
            </select>
          </div>

          <div className="flex items-center gap-1">
            <span className="text-rose-600 font-bold text-[10px]">*</span>
            <label className="text-slate-600 font-semibold">원가년월</label>
            <select
              value={costYM}
              onChange={(e) => {
                setCostYM(e.target.value);
              }}
              className="h-6 rounded border border-slate-300 bg-rose-50/40 px-2 text-[11px] font-mono font-bold text-slate-900"
            >
              {(data?.availableCostYMs?.length
                ? data.availableCostYMs
                : ["202609", "202608", "202607"]
              ).map((ym) => (
                <option key={ym} value={ym}>
                  {formatYMDisplay(ym)} ({ym})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1">
            <label className="text-slate-600 font-semibold">재고자산구분</label>
            <select
              value={assetSeq}
              onChange={(e) => setAssetSeq(e.target.value)}
              className="h-6 rounded border border-slate-300 bg-white px-2 text-[11px] text-slate-800"
            >
              <option value="ALL">전체 (제품/반제품 등)</option>
              {(data?.assetOptions ?? []).map((a) => (
                <option key={a.assetSeq} value={String(a.assetSeq)}>
                  {a.assetName} ({a.assetSeq})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1">
            <label className="text-slate-600 font-semibold">품목분류</label>
            <input
              type="text"
              value={classKeyword}
              onChange={(e) => setClassKeyword(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSearch()}
              placeholder="시약, 고순도, 전자 등"
              className="h-6 w-28 rounded border border-slate-300 px-2 text-[11px] placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1">
            <label className="text-slate-600 font-semibold">제품명</label>
            <input
              type="text"
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSearch()}
              placeholder="예: Boric acid, Acetone"
              className="h-6 w-36 rounded border border-slate-300 px-2 text-[11px] placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1">
            <label className="text-slate-600 font-semibold">제품번호</label>
            <input
              type="text"
              value={itemNo}
              onChange={(e) => setItemNo(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSearch()}
              placeholder="예: 1003"
              className="h-6 w-24 rounded border border-slate-300 px-2 text-[11px] font-mono placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        {/* 요약 뱃지 */}
        <div className="flex items-center gap-2 text-[10px]">
          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
            조회제품:{" "}
            <strong className="font-mono text-slate-900">
              {fmtInt(data?.totals.rowCount ?? 0)}
            </strong>
            건
          </span>
          <span className="px-2 py-0.5 rounded bg-orange-50 border border-orange-200 text-orange-900 font-medium">
            당월제품제조원가 합계:{" "}
            <strong className="font-mono">
              {fmtInt(data?.totals.sumProdAmt ?? 0)}
            </strong>
            원
          </span>
          <span className="px-2 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-800 font-medium">
            표준원가 등록품목:{" "}
            <strong className="font-mono">
              {fmtInt(data?.totals.registeredInStdCount ?? 0)}
            </strong>
            건
          </span>
        </div>
      </div>

      {/* 3. 상단 그리드: 제품별 제조원가 목록 (_SESMCProdFGoodCostQuery) */}
      <div className="flex-[58] min-h-0 bg-white border border-slate-200 rounded-lg shadow-2xs flex flex-col overflow-hidden">
        <div className="shrink-0 flex items-center justify-between px-3 py-1 bg-slate-100/80 border-b border-slate-200">
          <div className="flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-indigo-600" />
            <span className="font-bold text-slate-800 text-[11px]">
              제품별 제조원가 내역 (상단 행 클릭 시 하단에 해당 제품의 관리회계 계정과목별 상세원가가 표시됩니다)
            </span>
          </div>
          <span className="text-[10px] text-slate-500">
            단위: 수량(EA/KG/L), 금액(원)
          </span>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
          <table className="w-full table-fixed border-collapse text-[11px]">
            <thead className="sticky top-0 z-20 bg-slate-100 text-slate-700 border-b border-slate-300">
              <tr className="divide-x divide-slate-200">
                <th className="w-[26px] px-1 py-1 text-center">
                  <input
                    type="checkbox"
                    checked={
                      rows.length > 0 && checkedKeys.size === rows.length
                    }
                    onChange={(e) => toggleAll(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                </th>
                <th className="w-[28px] px-1 py-1 text-center font-semibold">
                  No
                </th>
                <th className="w-[8%] px-1.5 py-1 text-left font-semibold">
                  품목분류(대·소)
                </th>
                <th className="w-[12%] px-1.5 py-1 text-left font-semibold">
                  제품명
                </th>
                <th className="w-[5.5%] px-1.5 py-1 text-left font-semibold">
                  제품번호
                </th>
                <th className="w-[8%] px-1.5 py-1 text-left font-semibold">
                  규격
                </th>
                <th className="w-[3%] px-1 py-1 text-center font-semibold">
                  단위
                </th>
                <th className="w-[5%] px-1.5 py-1 text-right font-semibold">
                  수량
                </th>
                <th className="w-[5%] px-1.5 py-1 text-right font-semibold">
                  전월재공
                </th>
                <th className="w-[5.8%] px-1.5 py-1 text-right font-semibold">
                  당월투입
                </th>
                <th className="w-[5%] px-1.5 py-1 text-right font-semibold">
                  반제품투입
                </th>
                <th className="w-[5%] px-1.5 py-1 text-right font-semibold">
                  기말재공
                </th>
                <th className="w-[6.5%] px-1.5 py-1 text-right font-bold bg-orange-200/70 text-orange-950">
                  당월제조원가
                </th>
                <th className="w-[5.8%] px-1.5 py-1 text-right font-bold bg-amber-100/70 text-amber-950">
                  단위당원가
                </th>
                <th className="w-[5.5%] px-1.5 py-1 text-right font-semibold">
                  재료비
                </th>
                <th className="w-[5.2%] px-1.5 py-1 text-right font-semibold">
                  노무비
                </th>
                <th className="w-[5.2%] px-1.5 py-1 text-right font-semibold">
                  경비
                </th>
                <th className="w-[5.2%] px-1.5 py-1 text-right font-semibold bg-indigo-50 text-indigo-900">
                  현행표준
                </th>
                <th className="w-[5.2%] px-1.5 py-1 text-right font-semibold bg-indigo-50 text-indigo-900">
                  단위차이
                </th>
              </tr>

              {/* ERP 화면과 동일한 상단 고정 TOTAL 행 */}
              {hasSearched && rows.length > 0 && data && (
                <tr className="divide-x divide-lime-300 bg-lime-100/95 text-slate-900 font-bold border-b border-lime-400">
                  <td className="px-1 py-1 text-center">-</td>
                  <td className="px-1 py-1 text-center font-mono">1</td>
                  <td
                    colSpan={5}
                    className="px-1.5 py-1 text-left text-emerald-950 tracking-wide truncate"
                  >
                    TOTAL ({fmtInt(data.totals.rowCount)}개 품목 합계)
                  </td>
                  <td className="px-1.5 py-1 text-right font-mono truncate">
                    {fmtInt(data.totals.sumQty)}
                  </td>
                  <td className="px-1.5 py-1 text-right font-mono truncate">
                    {fmtInt(data.totals.sumPreCost)}
                  </td>
                  <td className="px-1.5 py-1 text-right font-mono truncate">
                    {fmtInt(data.totals.sumInputCost)}
                  </td>
                  <td className="px-1.5 py-1 text-right font-mono truncate">
                    {fmtInt(data.totals.sumSubFGoodCost)}
                  </td>
                  <td className="px-1.5 py-1 text-right font-mono truncate">
                    {fmtInt(data.totals.sumProcAmt)}
                  </td>
                  <td className="px-1.5 py-1 text-right font-mono bg-orange-300/75 text-orange-950 truncate">
                    {fmtInt(data.totals.sumProdAmt)}
                  </td>
                  <td className="px-1.5 py-1 text-right font-mono truncate">
                    {fmtUnit(data.totals.sumProdAmtUnit, 0)}
                  </td>
                  <td className="px-1.5 py-1 text-right font-mono truncate">
                    {fmtInt(data.totals.sumProdMat)}
                  </td>
                  <td className="px-1.5 py-1 text-right font-mono truncate">
                    {fmtInt(data.totals.sumProdLabor)}
                  </td>
                  <td className="px-1.5 py-1 text-right font-mono truncate">
                    {fmtInt(data.totals.sumProdExp)}
                  </td>
                  <td className="px-1.5 py-1 text-right font-mono text-slate-500">
                    -
                  </td>
                  <td className="px-1.5 py-1 text-right font-mono text-slate-500">
                    -
                  </td>
                </tr>
              )}
            </thead>

            <tbody className="divide-y divide-slate-200">
              {!hasSearched ? (
                <tr>
                  <td
                    colSpan={19}
                    className="py-12 text-center text-slate-500"
                  >
                    상단에서 <strong>[원가년월]</strong> 등 조회조건을 확인한 후{" "}
                    <strong className="text-indigo-600">[조회]</strong> 버튼을 클릭하면 ERP 제품별 제조원가(
                    <code className="font-mono text-[10px]">
                      _SESMCProdFGoodCostQuery
                    </code>
                    )가 조회됩니다.
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={19}
                    className="py-12 text-center text-slate-400"
                  >
                    조건에 해당하는 제품별 제조원가 내역이 없습니다.
                  </td>
                </tr>
              ) : (
                rows.map((r, idx) => {
                  const isSelected = selectedProduct?.rowKey === r.rowKey;
                  const isChecked = checkedKeys.has(r.rowKey);
                  return (
                    <tr
                      key={r.rowKey}
                      onClick={() =>
                        loadProductAccountDetail(r, costYM, costUnit)
                      }
                      className={`divide-x divide-slate-200/80 cursor-pointer transition-colors ${isSelected
                          ? "bg-indigo-100/80 hover:bg-indigo-100 font-medium"
                          : idx % 2 === 0
                            ? "bg-white hover:bg-slate-50"
                            : "bg-slate-50/40 hover:bg-slate-100/60"
                        }`}
                    >
                      <td
                        className="px-1 py-0.5 text-center"
                        onClick={(e) => toggleRow(r.rowKey, e)}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => { }}
                          className="rounded border-slate-300"
                        />
                      </td>
                      <td className="px-1 py-0.5 text-center font-mono text-slate-500">
                        {idx + 2}
                      </td>
                      <td
                        className="px-1.5 py-0.5 text-slate-600 truncate"
                        title={`${r.classLName || ""} > ${r.classMName || ""} > ${r.classSName || ""}`}
                      >
                        {r.classSName || r.classMName || r.classLName || "-"}
                      </td>
                      <td
                        className="px-1.5 py-0.5 font-semibold text-slate-900 truncate"
                        title={r.itemName}
                      >
                        {r.itemName}
                      </td>
                      <td
                        className="px-1.5 py-0.5 font-mono text-indigo-700 font-semibold truncate"
                        title={r.itemNo}
                      >
                        {r.itemNo}
                      </td>
                      <td
                        className="px-1.5 py-0.5 text-slate-600 truncate"
                        title={r.spec || "-"}
                      >
                        {r.spec || "-"}
                      </td>
                      <td className="px-1 py-0.5 text-center font-mono text-slate-600">
                        {r.unitName}
                      </td>
                      <td className="px-1.5 py-0.5 text-right font-mono text-slate-900">
                        {fmtUnit(r.inQty, 1)}
                      </td>
                      <td className="px-1.5 py-0.5 text-right font-mono text-slate-600">
                        {fmtInt(r.preCost)}
                      </td>
                      <td className="px-1.5 py-0.5 text-right font-mono text-slate-800">
                        {fmtInt(r.inputCost)}
                      </td>
                      <td className="px-1.5 py-0.5 text-right font-mono text-slate-600">
                        {fmtInt(r.subFGoodCost)}
                      </td>
                      <td className="px-1.5 py-0.5 text-right font-mono text-slate-600">
                        {fmtInt(r.procAmt)}
                      </td>
                      <td className="px-1.5 py-0.5 text-right font-mono font-bold bg-orange-100/85 text-orange-950">
                        {fmtInt(r.prodAmt)}
                      </td>
                      <td className="px-1.5 py-0.5 text-right font-mono font-bold bg-amber-50/80 text-amber-950">
                        {fmtUnit(r.prodAmtUnit, 0)}
                      </td>
                      <td className="px-1.5 py-0.5 text-right font-mono text-slate-800">
                        {fmtInt(r.prodMat)}
                      </td>
                      <td className="px-1.5 py-0.5 text-right font-mono text-slate-800">
                        {fmtInt(r.prodLabor)}
                      </td>
                      <td className="px-1.5 py-0.5 text-right font-mono text-slate-800">
                        {fmtInt(r.prodExp)}
                      </td>
                      <td className="px-1.5 py-0.5 text-right font-mono">
                        {r.stdTotalUnitCost !== null ? (
                          <span className="text-indigo-700 font-semibold">
                            {fmtUnit(r.stdTotalUnitCost, 0)}
                          </span>
                        ) : (
                          <span className="text-slate-400 text-[10px]">
                            미등록
                          </span>
                        )}
                      </td>
                      <td className="px-1.5 py-0.5 text-right font-mono">
                        {r.unitCostDiff !== null ? (
                          <span
                            className={
                              r.unitCostDiff > 0
                                ? "text-rose-600 font-semibold"
                                : r.unitCostDiff < 0
                                  ? "text-emerald-600 font-semibold"
                                  : "text-slate-500"
                            }
                          >
                            {r.unitCostDiff > 0 ? "+" : ""}
                            {fmtUnit(r.unitCostDiff, 0)}
                          </span>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. 중단 선택 제품 정보 바 (ERP 화면의 제품명 / 제품번호 / 제품코드 바와 동일) */}
      <div className="shrink-0 bg-white border border-slate-200 rounded-lg px-3 py-1 shadow-2xs flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <ListTree className="w-3.5 h-3.5 text-indigo-600" />
            <span className="font-bold text-slate-700">제품명</span>
            <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-semibold text-slate-900 min-w-[160px]">
              {selectedProduct?.itemName ?? "-"}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="font-bold text-slate-700">제품번호</span>
            <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono font-bold text-indigo-700 min-w-[80px]">
              {selectedProduct?.itemNo ?? "-"}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="font-bold text-slate-700">제품코드(ItemSeq)</span>
            <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-slate-700 min-w-[70px]">
              {selectedProduct?.itemSeq ?? "-"}
            </span>
          </div>

          {selectedProduct && (
            <div className="hidden lg:flex items-center gap-2 text-[10px] text-slate-600">
              <span>
                규격: <strong>{selectedProduct.spec || "-"}</strong>
              </span>
              <span>|</span>
              <span>
                수량:{" "}
                <strong className="font-mono">
                  {fmtQty(selectedProduct.inQty)} {selectedProduct.unitName}
                </strong>
              </span>
              <span>|</span>
              <span>
                단위당 제조원가:{" "}
                <strong className="font-mono text-orange-800">
                  {fmtUnit(selectedProduct.prodAmtUnit, 2)}원
                </strong>{" "}
                (재료 {fmtUnit(selectedProduct.unitMatCost, 0)} / 노무{" "}
                {fmtUnit(selectedProduct.unitLaborCost, 0)} / 경비{" "}
                {fmtUnit(selectedProduct.unitExpCost, 0)})
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={detailKeyword}
            onChange={(e) => setDetailKeyword(e.target.value)}
            placeholder="하단 계정과목 필터..."
            className="h-5 w-36 rounded border border-slate-300 px-2 text-[10px] placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
          />
          {isDetailLoading && (
            <span className="inline-flex items-center gap-1 text-[10px] text-indigo-600 font-medium">
              <RefreshCw className="w-3 h-3 animate-spin" />
              계정과목 상세 조회중...
            </span>
          )}
        </div>
      </div>

      {/* 5. 하단 그리드: 선택 제품 관리회계 계정과목별 상세 (_SESMZItemListQuery) */}
      <div className="flex-[42] min-h-0 bg-white border border-slate-200 rounded-lg shadow-2xs flex flex-col overflow-hidden">
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
          <table className="w-full table-fixed border-collapse text-[11px]">
            <thead className="sticky top-0 z-20 bg-slate-100 text-slate-700 border-b border-slate-300">
              <tr className="divide-x divide-slate-200">
                <th className="w-[36px] px-2 py-1 text-center font-semibold">
                  No
                </th>
                <th className="w-[22%] px-3 py-1 text-left font-semibold">
                  관리회계 계정과목
                </th>
                <th className="w-[9%] px-2 py-1 text-center font-semibold">
                  원가성격 분류
                </th>
                <th className="w-[10%] px-3 py-1 text-right font-semibold">
                  전월재공금액
                </th>
                <th className="w-[11%] px-3 py-1 text-right font-semibold">
                  당월투입금액
                </th>
                <th className="w-[10%] px-3 py-1 text-right font-semibold">
                  당월반제품투입금액
                </th>
                <th className="w-[10%] px-3 py-1 text-right font-semibold">
                  당월기말재공금액
                </th>
                <th className="w-[11%] px-3 py-1 text-right font-bold bg-orange-100/80 text-orange-950">
                  당월제품제조원가
                </th>
                <th className="w-[9%] px-3 py-1 text-right font-semibold bg-amber-50 text-amber-950">
                  단위당 계정원가
                </th>
                <th className="w-[6%] px-2 py-1 text-right font-semibold">
                  구성비(%)
                </th>
              </tr>

              {/* 하단 고정 TOTAL 행 (ERP 화면과 동일) */}
              {selectedProduct && detailRows.length > 0 && (
                <tr className="divide-x divide-lime-300 bg-lime-100/95 text-slate-900 font-bold border-b border-lime-400">
                  <td className="px-2 py-1 text-center font-mono">1</td>
                  <td className="px-3 py-1 text-left text-emerald-950">
                    TOTAL ({detailRows.length}개 계정과목)
                  </td>
                  <td className="px-2.5 py-1 text-center text-slate-600">-</td>
                  <td className="px-3 py-1 text-right font-mono">
                    {fmtInt(detailTotals.sumPreProcAmt)}
                  </td>
                  <td className="px-3 py-1 text-right font-mono">
                    {fmtInt(detailTotals.sumInputAmt)}
                  </td>
                  <td className="px-3 py-1 text-right font-mono">
                    {fmtInt(detailTotals.sumSubFCost)}
                  </td>
                  <td className="px-3 py-1 text-right font-mono">
                    {fmtInt(detailTotals.sumProcAmt)}
                  </td>
                  <td className="px-3 py-1 text-right font-mono bg-orange-200/75 text-orange-950">
                    {fmtInt(detailTotals.sumProdCost)}
                  </td>
                  <td className="px-3 py-1 text-right font-mono">
                    {fmtUnit(
                      selectedProduct.inQty > 0
                        ? detailTotals.sumProdCost / selectedProduct.inQty
                        : 0,
                      2
                    )}
                  </td>
                  <td className="px-2.5 py-1 text-right font-mono">100.00%</td>
                </tr>
              )}
            </thead>

            <tbody className="divide-y divide-slate-200">
              {!selectedProduct ? (
                <tr>
                  <td
                    colSpan={10}
                    className="py-8 text-center text-slate-400"
                  >
                    상단 제품 목록에서 제품을 선택하면 해당 제품의 관리회계 계정과목별 상세 제조원가(
                    <code className="font-mono text-[10px]">
                      _SESMZItemListQuery
                    </code>
                    )가 표시됩니다.
                  </td>
                </tr>
              ) : filteredDetailRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={10}
                    className="py-8 text-center text-slate-400"
                  >
                    계정과목 상세 내역이 없습니다.
                  </td>
                </tr>
              ) : (
                filteredDetailRows.map((d, idx) => (
                  <tr
                    key={d.rowKey}
                    className={`divide-x divide-slate-200/80 ${idx % 2 === 0
                        ? "bg-white hover:bg-slate-50"
                        : "bg-slate-50/40 hover:bg-slate-100/60"
                      }`}
                  >
                    <td className="px-2 py-0.5 text-center font-mono text-slate-500">
                      {idx + 2}
                    </td>
                    <td className="px-3 py-0.5 font-medium text-slate-900">
                      {d.costAccName}
                    </td>
                    <td className="px-2.5 py-0.5 text-center whitespace-nowrap">
                      <span
                        className={`inline-block px-1.5 py-0.2 rounded text-[10px] font-semibold ${d.costCategoryLabel.includes("재료")
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : d.costCategoryLabel.includes("노무")
                              ? "bg-sky-50 text-sky-700 border border-sky-200"
                              : d.costCategoryLabel.includes("외주")
                                ? "bg-purple-50 text-purple-700 border border-purple-200"
                                : "bg-amber-50 text-amber-800 border border-amber-200"
                          }`}
                      >
                        {d.costCategoryLabel}
                      </span>
                    </td>
                    <td className="px-3 py-0.5 text-right font-mono text-slate-600">
                      {fmtInt(d.preProcAmt)}
                    </td>
                    <td className="px-3 py-0.5 text-right font-mono text-slate-800">
                      {fmtInt(d.inputAmt)}
                    </td>
                    <td className="px-3 py-0.5 text-right font-mono text-slate-600">
                      {fmtInt(d.subFCost)}
                    </td>
                    <td className="px-3 py-0.5 text-right font-mono text-slate-600">
                      {fmtInt(d.procAmt)}
                    </td>
                    <td className="px-3 py-0.5 text-right font-mono font-semibold bg-orange-50/70 text-orange-950">
                      {fmtInt(d.prodCost)}
                    </td>
                    <td className="px-3 py-0.5 text-right font-mono text-slate-700">
                      {fmtUnit(d.unitAccCost, 2)}
                    </td>
                    <td className="px-2.5 py-0.5 text-right font-mono text-slate-600">
                      {fmtUnit(d.sharePct, 2)}%
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

