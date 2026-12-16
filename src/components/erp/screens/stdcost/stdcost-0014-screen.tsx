"use client";

import React, { useEffect, useMemo, useState, useTransition } from "react";
import {
  Search,
  RefreshCw,
  Download,
  FlaskConical,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Layers,
  ListTree,
} from "lucide-react";
import {
  getStdCost0014Data,
  applyErpMatConsumptionCostToStdCostVersion,
  type StdCost0014Response,
  type ErpProdMatInputRowDto,
  type ErpMatConsumptionSummaryDto,
} from "@/app/actions/stdcost/stdcost-0014";

function fmtNum(val: number | null | undefined, digits = 0): string {
  const n = Number(val ?? 0);
  if (!Number.isFinite(n)) return "0";
  return n.toLocaleString("ko-KR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function Stdcost0014Screen() {
  const [data, setData] = useState<StdCost0014Response | null>(null);
  const [hasQueried, setHasQueried] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [isSyncing, setIsSyncing] = useState(false);
  const [viewMode, setViewMode] = useState<"DETAIL" | "SUMMARY">("DETAIL");

  // Search Filters
  const [versionCode, setVersionCode] = useState<string>("");
  const [costUnit, setCostUnit] = useState<number>(1);
  const [frWorkDate, setFrWorkDate] = useState<string>("2026-09-01");
  const [toWorkDate, setToWorkDate] = useState<string>("2026-11-06");
  const [deptName, setDeptName] = useState<string>("");
  const [workCenterName, setWorkCenterName] = useState<string>("");
  const [cctrName, setCctrName] = useState<string>("");
  const [procName, setProcName] = useState<string>("");
  const [assetSeq, setAssetSeq] = useState<number>(0);
  const [matItemName, setMatItemName] = useState<string>("");
  const [matItemNo, setMatItemNo] = useState<string>("");
  const [itemName, setItemName] = useState<string>("");
  const [itemNo, setItemNo] = useState<string>("");

  const [checkedMatNos, setCheckedMatNos] = useState<Set<string>>(new Set());
  const [banner, setBanner] = useState<{
    type: "success" | "error" | "info";
    text: string;
  } | null>(null);

  useEffect(() => {
    startTransition(async () => {
      try {
        const res = await getStdCost0014Data({ metaOnly: true });
        setData(res);
        if (res.selectedVersionCode) {
          setVersionCode(res.selectedVersionCode);
        }
      } catch (err: any) {
        setBanner({
          type: "error",
          text: err?.message || "초기 메타데이터 로드 중 오류가 발생했습니다.",
        });
      }
    });
  }, []);

  const handleQuery = (override?: {
    frWorkDate?: string;
    toWorkDate?: string;
    assetSeq?: number;
    matItemNo?: string;
    itemNo?: string;
  }) => {
    setBanner(null);
    const targetFr = override?.frWorkDate ?? frWorkDate;
    const targetTo = override?.toWorkDate ?? toWorkDate;
    const targetAsset =
      override?.assetSeq !== undefined ? override.assetSeq : assetSeq;
    const targetMatNo =
      override?.matItemNo !== undefined ? override.matItemNo : matItemNo;
    const targetItemNo =
      override?.itemNo !== undefined ? override.itemNo : itemNo;

    startTransition(async () => {
      try {
        const res = await getStdCost0014Data({
          versionCode: versionCode || undefined,
          costUnit,
          frWorkDate: targetFr,
          toWorkDate: targetTo,
          deptName,
          workCenterName,
          cctrName,
          procName,
          assetSeq: targetAsset,
          matItemName,
          matItemNo: targetMatNo,
          itemName,
          itemNo: targetItemNo,
          metaOnly: false,
        });
        setData(res);
        setHasQueried(true);
        const initialChecked = new Set<string>(
          res.materialSummaries
            .filter((m) => m.weightedAvgUnitCost > 0)
            .slice(0, 30)
            .map((m) => m.matItemNo),
        );
        setCheckedMatNos(initialChecked);
      } catch (err: any) {
        setBanner({
          type: "error",
          text: err?.message || "ERP 원재료 소모원가 조회 중 오류가 발생했습니다.",
        });
      }
    });
  };

  const toggleAllMaterials = (checked: boolean) => {
    if (!data?.materialSummaries) return;
    if (checked) {
      setCheckedMatNos(
        new Set(data.materialSummaries.map((m) => m.matItemNo)),
      );
    } else {
      setCheckedMatNos(new Set());
    }
  };

  const toggleMaterial = (matNo: string) => {
    setCheckedMatNos((prev) => {
      const next = new Set(prev);
      if (next.has(matNo)) next.delete(matNo);
      else next.add(matNo);
      return next;
    });
  };

  const handleSyncToStdCost = async () => {
    if (!data?.materialSummaries.length) return;
    const targetVersionCode = versionCode || data.selectedVersionCode || "";
    if (!targetVersionCode) {
      setBanner({ type: "error", text: "반영할 표준원가 버전을 선택해주세요." });
      return;
    }

    const selectedMats = data.materialSummaries.filter(
      (m) => checkedMatNos.has(m.matItemNo) && m.weightedAvgUnitCost > 0,
    );
    if (!selectedMats.length) {
      setBanner({
        type: "error",
        text: "표준원가에 반영할 자재를 1건 이상 선택해주세요.",
      });
      return;
    }

    setIsSyncing(true);
    setBanner(null);
    try {
      const res = await applyErpMatConsumptionCostToStdCostVersion({
        versionCode: targetVersionCode,
        frWorkDate: data.appliedFilter.frWorkDate,
        toWorkDate: data.appliedFilter.toWorkDate,
        runRollupAfterSync: true,
        materials: selectedMats.map((m) => ({
          matItemSeq: m.matItemSeq,
          matItemNo: m.matItemNo,
          matItemName: m.matItemName,
          matItemSpec: m.matItemSpec,
          suggestedStdCategory: m.suggestedStdCategory,
          weightedAvgUnitCost: m.weightedAvgUnitCost,
          totalQty: m.totalQty,
          totalAmt: m.totalAmt,
        })),
      });
      setBanner({ type: "success", text: res.message });
      handleQuery();
    } catch (err: any) {
      setBanner({
        type: "error",
        text: err?.message || "표준원가 단가 반영 중 오류가 발생했습니다.",
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const handleExportCsv = () => {
    if (!data?.rows.length) return;
    const lines: string[] = [];
    if (viewMode === "DETAIL") {
      lines.push(
        "No,생산사업장,작업일,생산부서,워크센터,활동센터,자재재고자산분류,제품명,제품번호,공정품명,공정품번호,공정명,투입자재품명,투입자재번호,투입자재규격,투입수량,소모단가(원),소모원가(원),표준원가단가(원),단가차이(원),생산수량,작업지시번호,LotNo,최초입력시간,최초 입력자,최종수정시간,최종수정자",
      );
      for (const r of data.rows) {
        lines.push(
          [
            r.rowNo,
            `"${r.factUnitName}"`,
            r.workDate,
            `"${r.deptName}"`,
            `"${r.workCenterName.replace(/"/g, '""')}"`,
            `"${r.cctrName.replace(/"/g, '""')}"`,
            `"${r.assetName}"`,
            `"${r.fgoodName.replace(/"/g, '""')}"`,
            `"${r.fgoodNo}"`,
            `"${r.assyName.replace(/"/g, '""')}"`,
            `"${r.assyNo}"`,
            `"${r.procName}"`,
            `"${r.matItemName.replace(/"/g, '""')}"`,
            `"${r.matItemNo}"`,
            `"${r.matItemSpec.replace(/"/g, '""')}"`,
            r.qty,
            r.unitCost,
            r.amt,
            r.stdRegisteredUnitPriceKrw ?? "",
            r.stdUnitPriceDiffKrw ?? "",
            r.outputQty,
            `"${r.workOrderNo}"`,
            `"${r.realLotNo}"`,
            "",
            "",
            "",
            "",
          ].join(","),
        );
      }
    } else {
      lines.push(
        "No,자산분류,투입자재품명,투입자재번호,규격,투입횟수,투입제품수,대표제품명,총투입수량,총소모원가(원),가중평균소모단가(원),표준원가등록단가(원),단가차이(원),차이율(%),최초입력시간,최초 입력자,최종수정시간,최종수정자",
      );
      for (const m of data.materialSummaries) {
        lines.push(
          [
            m.rowNo,
            `"${m.assetName}"`,
            `"${m.matItemName.replace(/"/g, '""')}"`,
            `"${m.matItemNo}"`,
            `"${m.matItemSpec.replace(/"/g, '""')}"`,
            m.inputRowCount,
            m.usedProductCount,
            `"${m.sampleFGoodName.replace(/"/g, '""')}"`,
            m.totalQty,
            m.totalAmt,
            m.weightedAvgUnitCost,
            m.stdRegisteredUnitPriceKrw ?? "",
            m.stdUnitPriceDiffKrw ?? "",
            m.stdUnitPriceDiffPct ?? "",
            "",
            "",
            "",
            "",
          ].join(","),
        );
      }
    }

    const blob = new Blob(["\uFEFF" + lines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ERP_원재료소모원가_${viewMode}_${frWorkDate}_${toWorkDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totalAvgUnitCost = useMemo(() => {
    if (!data?.summary.totalInputQty) return 0;
    return Math.round(
      data.summary.totalConsumptionAmt / data.summary.totalInputQty,
    );
  }, [data?.summary]);

  return (
    <div className="w-full max-w-none h-full flex flex-col overflow-hidden bg-slate-50 p-2 gap-1.5 text-[11px] text-slate-800">
      {/* 1. 상단 통합 헤더 & KPI & 표준원가 연동 바 (1줄 구성) */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex h-5 w-5 items-center justify-center rounded bg-indigo-600 text-white">
            <FlaskConical className="h-3 w-3" />
          </div>
          <span className="font-bold text-[12px] text-slate-900">
            ERP 원재료 소모원가 조회
          </span>
          <span className="rounded bg-indigo-50 px-1.5 py-0.2 text-[10px] font-mono font-semibold text-indigo-700 border border-indigo-200">
            _SESMCProdMatInputQuery
          </span>
          {hasQueried && data && (
            <div className="flex items-center gap-1.5 ml-1">
              <span className="rounded bg-slate-100 px-1.5 py-0.2 text-[10px] text-slate-700">
                투입 <strong>{fmtNum(data.summary.totalRowCount)}</strong>건 · 자재{" "}
                <strong className="text-indigo-700">
                  {fmtNum(data.summary.uniqueMaterialCount)}
                </strong>
                종 · 제품 <strong>{fmtNum(data.summary.uniqueProductCount)}</strong>종
              </span>
              <span className="rounded bg-indigo-50 border border-indigo-200 px-1.5 py-0.2 text-[10px] font-semibold text-indigo-900">
                총 소모원가: <strong className="font-mono">{fmtNum(data.summary.totalConsumptionAmt)}</strong>원
              </span>
              <span className="hidden xl:inline-block rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 text-[10px] text-emerald-800">
                원자재 <strong className="font-mono">{fmtNum(data.summary.rawMaterialAmt)}</strong> / 부자재{" "}
                <strong className="font-mono">{fmtNum(data.summary.subMaterialAmt)}</strong>
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-semibold text-slate-500">버전:</span>
          <select
            value={versionCode}
            onChange={(e) => setVersionCode(e.target.value)}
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
            onClick={handleSyncToStdCost}
            disabled={isPending || isSyncing || !hasQueried || !checkedMatNos.size}
            className="inline-flex h-6 items-center gap-1 rounded bg-emerald-600 px-2 text-[11px] font-semibold text-white shadow-2xs hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
          >
            <Sparkles className="h-3 w-3" />
            {isSyncing
              ? "반영 중..."
              : `선택 자재(${checkedMatNos.size}종) 가중평균 소모단가 → 표준원가 반영 & 롤업`}
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!hasQueried || !data?.rows.length}
            className="inline-flex h-6 items-center gap-1 rounded border border-slate-300 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            <Download className="h-3 w-3" />
            CSV
          </button>
        </div>
      </div>

      {/* 알림 배너 */}
      {banner && (
        <div
          className={`shrink-0 flex items-center justify-between rounded border px-2.5 py-1 text-[11px] ${banner.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : banner.type === "error"
                ? "border-rose-200 bg-rose-50 text-rose-800"
                : "border-blue-200 bg-blue-50 text-blue-800"
            }`}
        >
          <div className="flex items-center gap-1.5 font-medium">
            {banner.type === "success" ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <AlertCircle className="h-3.5 w-3.5 text-rose-600" />
            )}
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-[10px] underline opacity-75 hover:opacity-100"
          >
            닫기
          </button>
        </div>
      )}

      {/* 2. 초고밀도 조회조건 바 */}
      <div className="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1 shadow-2xs flex flex-wrap items-center gap-x-2 gap-y-1">
        <div className="flex items-center gap-1">
          <label className="font-semibold text-rose-700 whitespace-nowrap text-[10px]">
            회계단위
          </label>
          <select
            value={costUnit}
            onChange={(e) => setCostUnit(Number(e.target.value))}
            className="h-5.5 rounded border border-slate-300 bg-white px-1.5 text-[11px]"
          >
            <option value={1}>덕산약품</option>
          </select>
        </div>

        <div className="flex items-center gap-1">
          <label className="font-semibold text-rose-700 whitespace-nowrap text-[10px]">
            작업일
          </label>
          <input
            type="date"
            value={frWorkDate}
            onChange={(e) => setFrWorkDate(e.target.value)}
            className="h-5.5 rounded border border-slate-300 bg-amber-50/40 px-1 text-[11px] font-mono"
          />
          <span className="text-slate-400">~</span>
          <input
            type="date"
            value={toWorkDate}
            onChange={(e) => setToWorkDate(e.target.value)}
            className="h-5.5 rounded border border-slate-300 bg-amber-50/40 px-1 text-[11px] font-mono"
          />
        </div>

        <div className="flex items-center gap-1">
          <label className="font-semibold text-slate-600 whitespace-nowrap text-[10px]">
            자산분류
          </label>
          <select
            value={assetSeq}
            onChange={(e) => setAssetSeq(Number(e.target.value))}
            className="h-5.5 rounded border border-slate-300 bg-white px-1.5 text-[11px]"
          >
            <option value={0}>전체</option>
            {data?.assetOptions.map((a) => (
              <option key={a.assetSeq} value={a.assetSeq}>
                {a.assetName}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1">
          <label className="font-semibold text-slate-600 whitespace-nowrap text-[10px]">
            투입자재명/품번
          </label>
          <input
            type="text"
            value={matItemName}
            onChange={(e) => setMatItemName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleQuery()}
            placeholder="자재명"
            className="h-5.5 w-24 rounded border border-slate-300 px-1.5 text-[11px]"
          />
          <input
            type="text"
            value={matItemNo}
            onChange={(e) => setMatItemNo(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleQuery()}
            placeholder="자재품번"
            className="h-5.5 w-20 rounded border border-slate-300 px-1.5 font-mono text-[11px]"
          />
        </div>

        <div className="flex items-center gap-1">
          <label className="font-semibold text-slate-600 whitespace-nowrap text-[10px]">
            제품명/품번
          </label>
          <input
            type="text"
            value={itemName}
            onChange={(e) => setItemName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleQuery()}
            placeholder="제품명"
            className="h-5.5 w-24 rounded border border-slate-300 px-1.5 text-[11px]"
          />
          <input
            type="text"
            value={itemNo}
            onChange={(e) => setItemNo(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleQuery()}
            placeholder="제품번호"
            className="h-5.5 w-18 rounded border border-slate-300 px-1.5 font-mono text-[11px]"
          />
        </div>

        <div className="flex items-center gap-1">
          <label className="font-semibold text-slate-600 whitespace-nowrap text-[10px]">
            부서/워크센터/공정
          </label>
          <input
            type="text"
            value={deptName}
            onChange={(e) => setDeptName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleQuery()}
            placeholder="부서"
            className="h-5.5 w-16 rounded border border-slate-300 bg-sky-50/30 px-1.5 text-[11px]"
          />
          <input
            type="text"
            value={workCenterName}
            onChange={(e) => setWorkCenterName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleQuery()}
            placeholder="워크센터"
            className="h-5.5 w-22 rounded border border-slate-300 bg-sky-50/30 px-1.5 text-[11px]"
          />
          <input
            type="text"
            value={procName}
            onChange={(e) => setProcName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleQuery()}
            placeholder="공정"
            className="h-5.5 w-14 rounded border border-slate-300 bg-sky-50/30 px-1.5 text-[11px]"
          />
        </div>

        <div className="ml-auto flex items-center gap-1.5">
          <div className="inline-flex rounded border border-slate-300 bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("DETAIL")}
              className={`inline-flex h-5 items-center gap-1 rounded px-2 text-[10px] font-semibold transition-colors cursor-pointer ${viewMode === "DETAIL"
                  ? "bg-white text-indigo-700 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
                }`}
            >
              <ListTree className="h-3 w-3" />
              상세내역 ({data?.rows.length ?? 0})
            </button>
            <button
              type="button"
              onClick={() => setViewMode("SUMMARY")}
              className={`inline-flex h-5 items-center gap-1 rounded px-2 text-[10px] font-semibold transition-colors cursor-pointer ${viewMode === "SUMMARY"
                  ? "bg-white text-indigo-700 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
                }`}
            >
              <Layers className="h-3 w-3" />
              자재별집계 ({data?.materialSummaries.length ?? 0})
            </button>
          </div>

          <button
            type="button"
            onClick={() => handleQuery()}
            disabled={isPending}
            className="inline-flex h-5.5 items-center gap-1 rounded bg-indigo-600 px-2.5 text-[11px] font-semibold text-white shadow-2xs hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
          >
            {isPending ? (
              <RefreshCw className="h-3 w-3 animate-spin" />
            ) : (
              <Search className="h-3 w-3" />
            )}
            조회
          </button>
        </div>
      </div>

      {/* 3. 메인 그리드 영역 (수평 스크롤 없는 100% table-fixed 단일 화면) */}
      {!hasQueried ? (
        <div className="flex-1 flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white p-6 text-center">
          <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
            <FlaskConical className="h-5 w-5" />
          </div>
          <h3 className="text-[13px] font-bold text-slate-800">
            ERP 원재료 소모원가 조회 (_SESMCProdMatInputQuery) 대기 중
          </h3>
          <p className="mt-1 max-w-xl text-[11px] text-slate-500">
            상단 <strong>[조회]</strong> 버튼을 클릭하면 작업일 기간(
            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-indigo-700">
              {frWorkDate} ~ {toWorkDate}
            </code>
            ) 동안 투입된 원부재료의 소모수량·소모원가·실제 소모단가를 한 화면에서 조회합니다.
          </p>
          <button
            type="button"
            onClick={() => handleQuery()}
            className="mt-3 inline-flex h-7 items-center gap-1.5 rounded-md bg-indigo-600 px-4 text-[11px] font-semibold text-white shadow-xs hover:bg-indigo-700 cursor-pointer"
          >
            <Search className="h-3.5 w-3.5" />
            기간({frWorkDate} ~ {toWorkDate}) 원재료 소모원가 즉시 조회
          </button>
        </div>
      ) : viewMode === "DETAIL" ? (
        /* [뷰 1] 품목별투입 상세내역 (수평 스크롤 제로 table-fixed) */
        <div className="flex-1 min-h-0 flex flex-col rounded-lg border border-slate-300 bg-white shadow-2xs overflow-hidden">
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
            <table className="w-full table-fixed border-collapse text-[10.5px]">
              <thead className="sticky top-0 z-20 bg-slate-100 text-slate-700 border-b border-slate-300">
                <tr>
                  <th className="w-[26px] border-r border-slate-200 px-1 py-1 text-center">
                    <input
                      type="checkbox"
                      checked={
                        data !== null &&
                        data.materialSummaries.length > 0 &&
                        checkedMatNos.size === data.materialSummaries.length
                      }
                      onChange={(e) => toggleAllMaterials(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                  </th>
                  <th className="w-[34px] border-r border-slate-200 px-1 py-1 text-center">
                    No
                  </th>
                  <th className="w-[68px] border-r border-slate-200 px-1 py-1 text-center">
                    사업장/부서
                  </th>
                  <th className="w-[68px] border-r border-slate-200 px-1 py-1 text-center">
                    작업일
                  </th>
                  <th className="w-[12%] border-r border-slate-200 px-1.5 py-1 text-left">
                    워크센터 / 활동센터
                  </th>
                  <th className="w-[46px] border-r border-slate-200 px-1 py-1 text-center">
                    자산분류
                  </th>
                  <th className="w-[14%] border-r border-slate-200 px-1.5 py-1 text-left">
                    제품명 (품번 / 공정품)
                  </th>
                  <th className="w-[38px] border-r border-slate-200 px-1 py-1 text-center">
                    공정
                  </th>
                  <th className="w-[17%] border-r border-slate-200 px-1.5 py-1 text-left font-bold text-slate-900">
                    투입자재품명 / 규격
                  </th>
                  <th className="w-[74px] border-r border-slate-200 px-1.5 py-1 text-left font-bold text-indigo-800">
                    투입자재번호
                  </th>
                  <th className="w-[64px] border-r border-slate-200 px-1.5 py-1 text-right">
                    투입수량
                  </th>
                  <th className="w-[74px] border-r border-slate-200 bg-emerald-50/70 px-1.5 py-1 text-right font-bold text-emerald-900">
                    소모단가(원)
                  </th>
                  <th className="w-[82px] border-r border-slate-200 bg-indigo-50/70 px-1.5 py-1 text-right font-bold text-indigo-900">
                    소모원가(원)
                  </th>
                  <th className="w-[72px] border-r border-slate-200 px-1.5 py-1 text-right">
                    표준단가(원)
                  </th>
                  <th className="w-[66px] border-r border-slate-200 px-1.5 py-1 text-right">
                    단가차이
                  </th>
                  <th className="w-[54px] border-r border-slate-200 px-1 py-1 text-right">
                    생산수량
                  </th>
                  <th className="w-[96px] px-1.5 py-1 text-left">
                    작지번호 / Lot
                  </th>
                </tr>
                {/* 상단 고정 TOTAL 행 */}
                {data && data.rows.length > 0 && (
                  <tr className="bg-[#d9f7be] font-bold text-slate-900 border-b border-emerald-400">
                    <td className="border-r border-emerald-300 px-1 py-0.5 text-center">
                      -
                    </td>
                    <td className="border-r border-emerald-300 px-1 py-0.5 text-center font-mono">
                      1
                    </td>
                    <td
                      colSpan={8}
                      className="border-r border-emerald-300 px-2 py-0.5 text-left font-bold text-emerald-950 truncate"
                    >
                      TOTAL (조회: {fmtNum(data.summary.totalRowCount)}건 / 자재:{" "}
                      {fmtNum(data.summary.uniqueMaterialCount)}종 / 제품:{" "}
                      {fmtNum(data.summary.uniqueProductCount)}종)
                    </td>
                    <td className="border-r border-emerald-300 px-1.5 py-0.5 text-right font-mono">
                      {fmtNum(data.summary.totalInputQty, 1)}
                    </td>
                    <td className="border-r border-emerald-300 px-1.5 py-0.5 text-right font-mono text-emerald-900">
                      {fmtNum(totalAvgUnitCost)}
                    </td>
                    <td className="border-r border-emerald-300 px-1.5 py-0.5 text-right font-mono text-indigo-950">
                      {fmtNum(data.summary.totalConsumptionAmt)}
                    </td>
                    <td
                      colSpan={4}
                      className="px-1.5 py-0.5 text-left text-[10px] text-emerald-900 truncate"
                    >
                      원자재 {fmtNum(data.summary.rawMaterialAmt)} / 부자재{" "}
                      {fmtNum(data.summary.subMaterialAmt)}
                    </td>
                  </tr>
                )}
              </thead>
              <tbody className="divide-y divide-slate-200">
                {!data || data.rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={17}
                      className="px-4 py-10 text-center text-slate-400"
                    >
                      조회 조건에 해당하는 ERP 원재료 소모원가 내역이 없습니다.
                    </td>
                  </tr>
                ) : (
                  data.rows.map((row: ErpProdMatInputRowDto, idx: number) => {
                    const checked = checkedMatNos.has(row.matItemNo);
                    return (
                      <tr
                        key={`${row.rowNo}-${row.matItemNo}`}
                        className={`hover:bg-indigo-50/40 ${checked ? "bg-indigo-50/15" : ""
                          }`}
                      >
                        <td className="border-r border-slate-200 px-1 py-0.5 text-center">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleMaterial(row.matItemNo)}
                            className="rounded border-slate-300"
                          />
                        </td>
                        <td className="border-r border-slate-200 px-1 py-0.5 text-center font-mono text-slate-500">
                          {idx + 2}
                        </td>
                        <td
                          className="border-r border-slate-200 px-1 py-0.5 text-center truncate"
                          title={`${row.factUnitName} / ${row.deptName}`}
                        >
                          {row.deptName || row.factUnitName}
                        </td>
                        <td className="border-r border-slate-200 px-1 py-0.5 text-center font-mono">
                          {row.workDate}
                        </td>
                        <td
                          className="border-r border-slate-200 px-1.5 py-0.5 truncate"
                          title={`워크센터: ${row.workCenterName} / 활동센터: ${row.cctrName}`}
                        >
                          {row.workCenterName || row.cctrName}
                        </td>
                        <td className="border-r border-slate-200 px-1 py-0.5 text-center">
                          <span
                            className={`inline-block rounded px-1 py-0.1 text-[9.5px] font-semibold ${row.assetName.includes("원자재")
                                ? "bg-blue-50 text-blue-700"
                                : row.assetName.includes("부자재")
                                  ? "bg-amber-50 text-amber-800"
                                  : "bg-slate-100 text-slate-700"
                              }`}
                          >
                            {row.assetName}
                          </span>
                        </td>
                        <td
                          className="border-r border-slate-200 px-1.5 py-0.5 truncate"
                          title={`[${row.fgoodNo}] ${row.fgoodName} (공정품: ${row.assyNo} ${row.assyName})`}
                        >
                          <span className="font-mono font-semibold text-slate-600 mr-1">
                            {row.fgoodNo}
                          </span>
                          <span className="font-medium text-slate-800">
                            {row.fgoodName}
                          </span>
                        </td>
                        <td className="border-r border-slate-200 px-1 py-0.5 text-center truncate">
                          {row.procName}
                        </td>
                        <td
                          className="border-r border-slate-200 px-1.5 py-0.5 truncate"
                          title={`${row.matItemName} (${row.matItemSpec})`}
                        >
                          <span className="font-semibold text-slate-900">
                            {row.matItemName}
                          </span>
                          {row.matItemSpec && (
                            <span className="ml-1 text-[9.5px] text-slate-500">
                              ({row.matItemSpec})
                            </span>
                          )}
                        </td>
                        <td
                          className="border-r border-slate-200 px-1.5 py-0.5 font-mono font-bold text-indigo-700 truncate"
                          title={row.matItemNo}
                        >
                          {row.matItemNo}
                        </td>
                        <td className="border-r border-slate-200 px-1.5 py-0.5 text-right font-mono font-semibold">
                          {fmtNum(row.qty, 2)}
                        </td>
                        <td className="border-r border-slate-200 bg-emerald-50/30 px-1.5 py-0.5 text-right font-mono font-bold text-emerald-800">
                          {fmtNum(row.unitCost, 1)}
                        </td>
                        <td className="border-r border-slate-200 bg-indigo-50/30 px-1.5 py-0.5 text-right font-mono font-bold text-indigo-900">
                          {fmtNum(row.amt)}
                        </td>
                        <td className="border-r border-slate-200 px-1.5 py-0.5 text-right font-mono">
                          {row.stdRegisteredUnitPriceKrw != null ? (
                            fmtNum(row.stdRegisteredUnitPriceKrw, 0)
                          ) : (
                            <span className="text-[9.5px] text-slate-400">
                              미등록
                            </span>
                          )}
                        </td>
                        <td className="border-r border-slate-200 px-1.5 py-0.5 text-right font-mono">
                          {row.stdUnitPriceDiffKrw != null ? (
                            <span
                              className={
                                row.stdUnitPriceDiffKrw > 0
                                  ? "font-semibold text-rose-600"
                                  : row.stdUnitPriceDiffKrw < 0
                                    ? "font-semibold text-blue-600"
                                    : "text-slate-500"
                              }
                            >
                              {row.stdUnitPriceDiffKrw > 0 ? "+" : ""}
                              {fmtNum(row.stdUnitPriceDiffKrw, 0)}
                            </span>
                          ) : (
                            "-"
                          )}
                        </td>
                        <td className="border-r border-slate-200 px-1 py-0.5 text-right font-mono text-slate-600">
                          {fmtNum(row.outputQty)}
                        </td>
                        <td
                          className="px-1.5 py-0.5 font-mono text-[9.5px] text-slate-600 truncate"
                          title={`작업지시: ${row.workOrderNo} / Lot: ${row.realLotNo}`}
                        >
                          {row.workOrderNo}
                          {row.realLotNo ? ` · ${row.realLotNo}` : ""}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* [뷰 2] 투입자재별 가중평균 소모단가 집계 (수평 스크롤 제로 table-fixed) */
        <div className="flex-1 min-h-0 flex flex-col rounded-lg border border-slate-300 bg-white shadow-2xs overflow-hidden">
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
            <table className="w-full table-fixed border-collapse text-[10.5px]">
              <thead className="sticky top-0 z-20 bg-slate-100 text-slate-700 border-b border-slate-300">
                <tr>
                  <th className="w-[28px] border-r border-slate-200 px-1 py-1 text-center">
                    <input
                      type="checkbox"
                      checked={
                        data !== null &&
                        data.materialSummaries.length > 0 &&
                        checkedMatNos.size === data.materialSummaries.length
                      }
                      onChange={(e) => toggleAllMaterials(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                  </th>
                  <th className="w-[36px] border-r border-slate-200 px-1 py-1 text-center">
                    No
                  </th>
                  <th className="w-[54px] border-r border-slate-200 px-1 py-1 text-center">
                    자산분류
                  </th>
                  <th className="w-[90px] border-r border-slate-200 px-1.5 py-1 text-left font-bold text-indigo-800">
                    투입자재번호
                  </th>
                  <th className="w-[20%] border-r border-slate-200 px-2 py-1 text-left font-bold text-slate-900">
                    투입자재품명
                  </th>
                  <th className="w-[14%] border-r border-slate-200 px-1.5 py-1 text-left">
                    규격
                  </th>
                  <th className="w-[56px] border-r border-slate-200 px-1.5 py-1 text-right">
                    투입건수
                  </th>
                  <th className="w-[56px] border-r border-slate-200 px-1.5 py-1 text-right">
                    제품수
                  </th>
                  <th className="w-[14%] border-r border-slate-200 px-1.5 py-1 text-left">
                    대표 투입 제품명
                  </th>
                  <th className="w-[82px] border-r border-slate-200 px-1.5 py-1 text-right">
                    총 투입수량
                  </th>
                  <th className="w-[96px] border-r border-slate-200 bg-indigo-50/70 px-1.5 py-1 text-right font-bold text-indigo-900">
                    총 소모원가(원)
                  </th>
                  <th className="w-[96px] border-r border-slate-200 bg-emerald-50/70 px-1.5 py-1 text-right font-bold text-emerald-900">
                    가중평균 단가
                  </th>
                  <th className="w-[84px] border-r border-slate-200 px-1.5 py-1 text-right">
                    표준 등록단가
                  </th>
                  <th className="w-[78px] border-r border-slate-200 px-1.5 py-1 text-right">
                    단가차이(원)
                  </th>
                  <th className="w-[64px] px-1.5 py-1 text-right">차이율(%)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {data?.materialSummaries.map(
                  (m: ErpMatConsumptionSummaryDto) => {
                    const checked = checkedMatNos.has(m.matItemNo);
                    return (
                      <tr
                        key={m.matItemNo}
                        className={`hover:bg-indigo-50/40 ${checked ? "bg-indigo-50/15" : ""
                          }`}
                      >
                        <td className="border-r border-slate-200 px-1 py-0.5 text-center">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleMaterial(m.matItemNo)}
                            className="rounded border-slate-300"
                          />
                        </td>
                        <td className="border-r border-slate-200 px-1 py-0.5 text-center font-mono text-slate-500">
                          {m.rowNo}
                        </td>
                        <td className="border-r border-slate-200 px-1 py-0.5 text-center">
                          <span
                            className={`inline-block rounded px-1 py-0.1 text-[9.5px] font-semibold ${m.assetName.includes("원자재")
                                ? "bg-blue-50 text-blue-700"
                                : m.assetName.includes("부자재")
                                  ? "bg-amber-50 text-amber-800"
                                  : "bg-slate-100 text-slate-700"
                              }`}
                          >
                            {m.assetName}
                          </span>
                        </td>
                        <td
                          className="border-r border-slate-200 px-1.5 py-0.5 font-mono font-bold text-indigo-700 truncate"
                          title={m.matItemNo}
                        >
                          {m.matItemNo}
                        </td>
                        <td
                          className="border-r border-slate-200 px-2 py-0.5 font-semibold text-slate-900 truncate"
                          title={m.matItemName}
                        >
                          {m.matItemName}
                        </td>
                        <td
                          className="border-r border-slate-200 px-1.5 py-0.5 text-slate-600 truncate"
                          title={m.matItemSpec}
                        >
                          {m.matItemSpec}
                        </td>
                        <td className="border-r border-slate-200 px-1.5 py-0.5 text-right font-mono">
                          {fmtNum(m.inputRowCount)}건
                        </td>
                        <td className="border-r border-slate-200 px-1.5 py-0.5 text-right font-mono">
                          {fmtNum(m.usedProductCount)}종
                        </td>
                        <td
                          className="border-r border-slate-200 px-1.5 py-0.5 text-slate-600 truncate"
                          title={m.sampleFGoodName}
                        >
                          {m.sampleFGoodName}
                        </td>
                        <td className="border-r border-slate-200 px-1.5 py-0.5 text-right font-mono font-semibold">
                          {fmtNum(m.totalQty, 2)}
                        </td>
                        <td className="border-r border-slate-200 bg-indigo-50/30 px-1.5 py-0.5 text-right font-mono font-bold text-indigo-900">
                          {fmtNum(m.totalAmt)}
                        </td>
                        <td className="border-r border-slate-200 bg-emerald-50/30 px-1.5 py-0.5 text-right font-mono font-bold text-emerald-800">
                          {fmtNum(m.weightedAvgUnitCost, 1)}
                        </td>
                        <td className="border-r border-slate-200 px-1.5 py-0.5 text-right font-mono">
                          {m.stdRegisteredUnitPriceKrw != null ? (
                            <span className="font-semibold text-slate-800">
                              {fmtNum(m.stdRegisteredUnitPriceKrw, 1)}
                            </span>
                          ) : (
                            <span className="text-[9.5px] text-slate-400">
                              미등록
                            </span>
                          )}
                        </td>
                        <td className="border-r border-slate-200 px-1.5 py-0.5 text-right font-mono">
                          {m.stdUnitPriceDiffKrw != null ? (
                            <span
                              className={
                                m.stdUnitPriceDiffKrw > 0
                                  ? "font-semibold text-rose-600"
                                  : m.stdUnitPriceDiffKrw < 0
                                    ? "font-semibold text-blue-600"
                                    : "text-slate-500"
                              }
                            >
                              {m.stdUnitPriceDiffKrw > 0 ? "+" : ""}
                              {fmtNum(m.stdUnitPriceDiffKrw, 1)}
                            </span>
                          ) : (
                            "-"
                          )}
                        </td>
                        <td className="px-1.5 py-0.5 text-right font-mono">
                          {m.stdUnitPriceDiffPct != null ? (
                            <span
                              className={
                                m.stdUnitPriceDiffPct > 0
                                  ? "font-semibold text-rose-600"
                                  : m.stdUnitPriceDiffPct < 0
                                    ? "font-semibold text-blue-600"
                                    : "text-slate-500"
                              }
                            >
                              {m.stdUnitPriceDiffPct > 0 ? "+" : ""}
                              {fmtNum(m.stdUnitPriceDiffPct, 2)}%
                            </span>
                          ) : (
                            "-"
                          )}
                        </td>
                      </tr>
                    );
                  },
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
