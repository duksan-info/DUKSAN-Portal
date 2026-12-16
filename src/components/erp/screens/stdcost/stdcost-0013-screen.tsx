"use client";

import React, { useEffect, useMemo, useState, useTransition } from "react";
import {
  Search,
  RefreshCw,
  Download,
  Ship,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Receipt,
  FileSpreadsheet,
  ArrowRight,
  Layers,
} from "lucide-react";
import {
  getStdCost0013Data,
  applyErpImportCostToStdCostVersion,
  type StdCost0013Response,
  type ErpImpDelvSheetRowDto,
} from "@/app/actions/stdcost/stdcost-0013";

function fmtNum(val: number | null | undefined, digits = 0): string {
  const n = Number(val ?? 0);
  if (!Number.isFinite(n)) return "0";
  return n.toLocaleString("ko-KR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function Stdcost0013Screen() {
  const [data, setData] = useState<StdCost0013Response | null>(null);
  const [hasQueried, setHasQueried] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [isSyncing, setIsSyncing] = useState(false);

  // Search Filters
  const [versionCode, setVersionCode] = useState<string>("");
  const [delvNo, setDelvNo] = useState<string>("202605120004");
  const [delvDateFr, setDelvDateFr] = useState<string>("2026-01-01");
  const [delvDateTo, setDelvDateTo] = useState<string>("2026-12-31");
  const [custName, setCustName] = useState<string>("");
  const [itemKeyword, setItemKeyword] = useState<string>("");
  const [settledOnly, setSettledOnly] = useState<"ALL" | "SETTLED" | "UNSETTLED">("ALL");
  const [selectedPresetSeq, setSelectedPresetSeq] = useState<number>(2710);

  // Checked rows in upper sheet grid
  const [checkedSerls, setCheckedSerls] = useState<Set<number>>(new Set());
  const [banner, setBanner] = useState<{
    type: "success" | "error" | "info";
    text: string;
  } | null>(null);

  // Load metadata & quick presets only on initial mount (no heavy auto-query)
  useEffect(() => {
    startTransition(async () => {
      try {
        const res = await getStdCost0013Data({ metaOnly: true });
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
    delvSeq?: number;
    delvNo?: string;
    custName?: string;
    itemKeyword?: string;
    settledOnly?: "ALL" | "SETTLED" | "UNSETTLED";
  }) => {
    setBanner(null);
    const targetDelvSeq = override?.delvSeq ?? 0;
    const targetDelvNo =
      override?.delvNo !== undefined ? override.delvNo : delvNo;
    const targetCustName =
      override?.custName !== undefined ? override.custName : custName;
    const targetItemKeyword =
      override?.itemKeyword !== undefined ? override.itemKeyword : itemKeyword;
    const targetSettledOnly =
      override?.settledOnly !== undefined ? override.settledOnly : settledOnly;

    startTransition(async () => {
      try {
        const res = await getStdCost0013Data({
          versionCode: versionCode || undefined,
          delvSeq: targetDelvSeq || undefined,
          delvNo: targetDelvNo,
          delvDateFr,
          delvDateTo,
          custName: targetCustName,
          itemKeyword: targetItemKeyword,
          settledOnly: targetSettledOnly,
          metaOnly: false,
        });
        setData(res);
        setHasQueried(true);
        if (res.selectedDelvSeq) {
          setSelectedPresetSeq(res.selectedDelvSeq);
        }
        setCheckedSerls(new Set(res.sheetRows.map((r) => r.delvSerl)));
      } catch (err: any) {
        setBanner({
          type: "error",
          text: err?.message || "ERP 수입원가 조회 중 오류가 발생했습니다.",
        });
      }
    });
  };

  const handleSelectPreset = (seq: number) => {
    setSelectedPresetSeq(seq);
    if (!seq) return;
    const found = data?.quickPresets.find((p) => p.delvSeq === seq);
    if (found) {
      setDelvNo(found.delvNo);
    }
    handleQuery({ delvSeq: seq, delvNo: found?.delvNo ?? "" });
  };

  const handleSelectDelvFromList = (seq: number, no: string) => {
    setSelectedPresetSeq(seq);
    handleQuery({ delvSeq: seq, delvNo: no });
  };

  const toggleAllRows = (checked: boolean) => {
    if (!data?.sheetRows) return;
    if (checked) {
      setCheckedSerls(new Set(data.sheetRows.map((r) => r.delvSerl)));
    } else {
      setCheckedSerls(new Set());
    }
  };

  const toggleRow = (delvSerl: number) => {
    setCheckedSerls((prev) => {
      const next = new Set(prev);
      if (next.has(delvSerl)) next.delete(delvSerl);
      else next.add(delvSerl);
      return next;
    });
  };

  const handleSyncToStdCost = async () => {
    if (!data?.master || !data.sheetRows.length) return;
    const targetVersionCode = versionCode || data.selectedVersionCode || "";
    if (!targetVersionCode) {
      setBanner({ type: "error", text: "반영할 표준원가 버전을 선택해주세요." });
      return;
    }

    const selectedItems = data.sheetRows.filter((r) =>
      checkedSerls.has(r.delvSerl),
    );
    if (!selectedItems.length) {
      setBanner({
        type: "error",
        text: "표준원가에 반영할 수입 품목을 상단 시트에서 1개 이상 선택해주세요.",
      });
      return;
    }

    setIsSyncing(true);
    setBanner(null);
    try {
      const res = await applyErpImportCostToStdCostVersion({
        versionCode: targetVersionCode,
        delvNo: data.master.delvNo,
        delvDate: data.master.delvDate,
        custName: data.master.custName,
        currName: data.master.currName,
        exRate: data.master.exRate,
        slipId: data.costDivHeader?.slipId,
        runRollupAfterSync: true,
        items: selectedItems.map((item) => ({
          itemSeq: item.itemSeq,
          itemNo: item.itemNo,
          itemName: item.itemName,
          spec: item.spec,
          unitName: item.unitName,
          suggestedStdCategory: item.suggestedStdCategory,
          foreignUnitPrice: item.price,
          domPrice: item.domPrice,
          landedUnitCostKrw: item.landedUnitCostKrw,
          importExpenseRatePct: item.importExpenseRatePct,
        })),
      });
      setBanner({ type: "success", text: res.message });
      // Refresh current delivery to update stdRegisteredUnitPriceKrw
      handleQuery({
        delvSeq: data.master.delvSeq,
        delvNo: data.master.delvNo,
      });
    } catch (err: any) {
      setBanner({
        type: "error",
        text: err?.message || "표준원가 반영 중 오류가 발생했습니다.",
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const handleExportCsv = () => {
    if (!data?.master) return;
    const lines: string[] = [];
    lines.push(
      `[수입입고 마스터],사업부문,${data.master.bizUnitName},입고일,${data.master.delvDate},수입입고번호,${data.master.delvNo},Vendor,"${data.master.custName}",통화,${data.master.currName},환율,${data.master.exRate},입고금액(원화),${data.master.totalOkDomAmt}`,
    );
    lines.push("");
    lines.push(
      "No,품명,품번,규격,단위,입고수량,외화단가,외화금액,원화단가(물품대),원화금액(물품대),원화금액(비용계산),부대비용포함단가(원),부대비용가산율(%),표준원가등록단가(원),재고계정,B/L No,수입신고번호,최초입력시간,최초 입력자,최종수정시간,최종수정자",
    );
    for (const r of data.sheetRows) {
      lines.push(
        [
          r.rowNo,
          `"${r.itemName.replace(/"/g, '""')}"`,
          `"${r.itemNo}"`,
          `"${r.spec.replace(/"/g, '""')}"`,
          r.unitName,
          r.qty,
          r.price,
          r.curAmt,
          r.domPrice,
          r.domAmt,
          r.okDomAmt,
          r.landedUnitCostKrw,
          r.importExpenseRatePct,
          r.stdRegisteredUnitPriceKrw ?? "",
          `"${r.accName}"`,
          `"${r.blNo}"`,
          `"${r.permitNo}"`,
          "",
          "",
          "",
          "",
        ].join(","),
      );
    }
    lines.push("");
    lines.push(
      "No,비용그룹,비용항목,비용거래처,총비용금액,금회비용금액,정산항목,전표번호,통화,적요,최초입력시간,최초 입력자,최종수정시간,최종수정자",
    );
    for (const c of data.costDivItems) {
      lines.push(
        [
          c.rowNo,
          `"${c.umExpenseGroupName}"`,
          `"${c.umExpenseItemName}"`,
          `"${c.costCustName.replace(/"/g, '""')}"`,
          c.totDomAmt,
          c.domAmt,
          `"${c.accName}"`,
          `"${c.slipId}"`,
          c.currName,
          `"${c.remark.replace(/"/g, '""')}"`,
          "",
          "",
          "",
          "",
        ].join(","),
      );
    }

    const blob = new Blob(["\uFEFF" + lines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ERP_수입원가정산_${data.master.delvNo}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const expenseTotals = useMemo(() => {
    const items = data?.costDivItems ?? [];
    return {
      totDomAmt: items.reduce((acc, r) => acc + r.totDomAmt, 0),
      domAmt: items.reduce((acc, r) => acc + r.domAmt, 0),
    };
  }, [data?.costDivItems]);

  return (
    <div className="w-full max-w-none h-full flex flex-col overflow-hidden bg-slate-50 p-2.5 gap-1.5 text-[11px] text-slate-800">
      {/* 1. 상단 헤더 & 표준원가 연동 바 */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 shadow-xs">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-md bg-indigo-600 text-white shadow-xs">
            <Ship className="h-3.5 w-3.5" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-[12px] text-slate-900">
                ERP 수입원가 조회 (수입원가계산 미착품대체처리)
              </span>
              <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 border border-indigo-200">
                _SSLImpDelvMasterQuery · SheetQuery · CostDivQuery · CostDivItemQuery
              </span>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-mono text-slate-600">
                ServiceSeq: 4761 / PgmSeq: 5376
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-semibold text-slate-600">
            연동 표준원가 버전:
          </span>
          <select
            value={versionCode}
            onChange={(e) => setVersionCode(e.target.value)}
            className="h-6 rounded border border-slate-300 bg-white px-2 text-[11px] font-medium text-slate-800 focus:border-indigo-500 focus:outline-none"
          >
            {data?.versions.map((v) => (
              <option key={v.versionCode} value={v.versionCode}>
                {v.versionCode} ({v.versionName}) [{v.status}]
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleSyncToStdCost}
            disabled={isPending || isSyncing || !hasQueried || !data?.sheetRows.length}
            className="inline-flex h-6 items-center gap-1 rounded bg-emerald-600 px-2.5 text-[11px] font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
          >
            <Sparkles className="h-3 w-3" />
            {isSyncing
              ? "표준원가 반영 중..."
              : `선택 품목(${checkedSerls.size}건) 표준원가(외화·환율·부대비용률) 반영 & 롤업`}
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!hasQueried || !data?.master}
            className="inline-flex h-6 items-center gap-1 rounded border border-slate-300 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            <Download className="h-3 w-3" />
            수입원가정산서 CSV
          </button>
        </div>
      </div>

      {/* 알림 배너 */}
      {banner && (
        <div
          className={`shrink-0 flex items-center justify-between rounded-md border px-3 py-1 text-[11px] ${
            banner.type === "success"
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

      {/* 2. 조회조건 바 */}
      <div className="shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 shadow-xs flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <label className="font-semibold text-slate-600 whitespace-nowrap">
              정산건 빠른선택
            </label>
            <select
              value={selectedPresetSeq}
              onChange={(e) => handleSelectPreset(Number(e.target.value))}
              className="h-6 max-w-[310px] rounded border border-indigo-300 bg-indigo-50/50 px-1.5 text-[11px] font-medium text-indigo-950 focus:border-indigo-500 focus:outline-none"
            >
              <option value={0}>-- 직접 조건 검색 --</option>
              {data?.quickPresets.map((p) => (
                <option key={p.delvSeq} value={p.delvSeq}>
                  [{p.delvDate}] {p.delvNo} | {p.custName} | {p.firstItemName} (
                  {p.currName} @{fmtNum(p.exRate, 2)})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1">
            <label className="font-semibold text-slate-600 whitespace-nowrap">
              수입입고번호
            </label>
            <input
              type="text"
              value={delvNo}
              onChange={(e) => {
                setDelvNo(e.target.value);
                setSelectedPresetSeq(0);
              }}
              onKeyDown={(e) => e.key === "Enter" && handleQuery({ delvSeq: 0 })}
              placeholder="예: 202605120004 (비우면 기간전체)"
              className="h-6 w-32 rounded border border-slate-300 px-2 font-mono text-[11px] focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1">
            <label className="font-semibold text-slate-600 whitespace-nowrap">
              입고일자
            </label>
            <input
              type="date"
              value={delvDateFr}
              onChange={(e) => setDelvDateFr(e.target.value)}
              className="h-6 rounded border border-slate-300 px-1.5 text-[11px] focus:border-indigo-500 focus:outline-none"
            />
            <span className="text-slate-400">~</span>
            <input
              type="date"
              value={delvDateTo}
              onChange={(e) => setDelvDateTo(e.target.value)}
              className="h-6 rounded border border-slate-300 px-1.5 text-[11px] focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1">
            <label className="font-semibold text-slate-600 whitespace-nowrap">
              Vendor
            </label>
            <input
              type="text"
              value={custName}
              onChange={(e) => setCustName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleQuery({ delvSeq: 0 })}
              placeholder="예: Advancion"
              className="h-6 w-28 rounded border border-slate-300 px-2 text-[11px] focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1">
            <label className="font-semibold text-slate-600 whitespace-nowrap">
              품명/품번
            </label>
            <input
              type="text"
              value={itemKeyword}
              onChange={(e) => setItemKeyword(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleQuery({ delvSeq: 0 })}
              placeholder="예: HEPES / 376172"
              className="h-6 w-32 rounded border border-slate-300 px-2 text-[11px] focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1">
            <label className="font-semibold text-slate-600 whitespace-nowrap">
              정산여부
            </label>
            <select
              value={settledOnly}
              onChange={(e) =>
                setSettledOnly(e.target.value as "ALL" | "SETTLED" | "UNSETTLED")
              }
              className="h-6 rounded border border-slate-300 bg-white px-1.5 text-[11px] focus:border-indigo-500 focus:outline-none"
            >
              <option value="ALL">전체</option>
              <option value="SETTLED">미착대체(원가계산) 완료</option>
              <option value="UNSETTLED">미정산 입고건</option>
            </select>
          </div>

          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setDelvNo("");
                setSelectedPresetSeq(0);
                setSettledOnly("SETTLED");
                handleQuery({
                  delvSeq: 0,
                  delvNo: "",
                  settledOnly: "SETTLED",
                });
              }}
              disabled={isPending}
              className="inline-flex h-6 items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-2 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100 cursor-pointer"
            >
              <Layers className="h-3 w-3" />
              정산완료 목록조회
            </button>

            <button
              type="button"
              onClick={() => handleQuery({ delvSeq: selectedPresetSeq || 0 })}
              disabled={isPending}
              className="inline-flex h-6 items-center gap-1 rounded bg-indigo-600 px-3 text-[11px] font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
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

        {/* 복수 수입입고 검색 결과 빠른 전환 탭 바 */}
        {hasQueried && data && data.delvList.length > 1 && (
          <div className="flex flex-wrap items-center gap-1 border-t border-slate-100 pt-1">
            <span className="shrink-0 font-semibold text-[10px] text-slate-500">
              검색된 수입입고 ({data.delvList.length}건):
            </span>
            {data.delvList.slice(0, 8).map((d) => {
              const active = d.delvSeq === data.selectedDelvSeq;
              return (
                <button
                  key={d.delvSeq}
                  type="button"
                  onClick={() => handleSelectDelvFromList(d.delvSeq, d.delvNo)}
                  className={`shrink-0 inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium border transition-colors cursor-pointer ${
                    active
                      ? "bg-indigo-600 text-white border-indigo-600 font-semibold"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  <span>{d.delvNo}</span>
                  <span className="opacity-80">({d.custName})</span>
                  <span className="font-mono">
                    {d.currName} {fmtNum(d.exRate, 1)}
                  </span>
                  {d.delvCostSeq ? (
                    <span
                      className={`rounded px-1 text-[9px] ${
                        active
                          ? "bg-indigo-500 text-white"
                          : "bg-emerald-100 text-emerald-700"
                      }`}
                    >
                      정산완료
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 조회 전 초기 안내 상태 */}
      {!hasQueried ? (
        <div className="flex-1 flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white p-6 text-center">
          <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
            <Ship className="h-5 w-5" />
          </div>
          <h3 className="text-[13px] font-bold text-slate-800">
            ERP 수입원가계산 미착품대체처리 조회 대기 중
          </h3>
          <p className="mt-1 max-w-xl text-[11px] text-slate-500">
            상단 <strong>[조회]</strong> 버튼을 클릭하면{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-indigo-700">
              202605120004 (Advancion / HEPES BIOLOGICS PLUS)
            </code>{" "}
            또는 선택한 수입입고 건의 마스터·품목시트·미착대체 비용배부 내역을 즉시 조회합니다.
          </p>
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleQuery({ delvSeq: 2710, delvNo: "202605120004" })}
              className="inline-flex h-7 items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 text-[11px] font-semibold text-white shadow-xs hover:bg-indigo-700 cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" />
              기본 수입입고(202605120004 · DelvSeq:2710) 즉시 조회
            </button>
            <button
              type="button"
              onClick={() => {
                setDelvNo("");
                setSelectedPresetSeq(0);
                setSettledOnly("SETTLED");
                handleQuery({ delvSeq: 0, delvNo: "", settledOnly: "SETTLED" });
              }}
              className="inline-flex h-7 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              최근 미착대체 정산완료 건 전체 조회
            </button>
          </div>
        </div>
      ) : !data?.master ? (
        <div className="flex-1 flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-white p-6 text-center text-slate-500">
          조건에 해당하는 ERP 수입입고 자료가 없습니다.
        </div>
      ) : (
        /* 3. 메인 단일 화면 (Master 박스 + 상단 품목 Sheet + 중단 미착대체 정보 + 하단 부대비용 정산 명세) */
        <div className="flex-1 min-h-0 flex flex-col gap-1.5 overflow-hidden">
          {/* 3-A. 수입입고 마스터 정보 박스 (_SSLImpDelvMasterQuery - DataBlock1) */}
          <div className="shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 shadow-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-10 gap-x-3 gap-y-1 items-center">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-semibold text-slate-500 w-12 shrink-0">
                  사업부문
                </span>
                <span className="flex-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-semibold text-slate-800 truncate">
                  {data.master.bizUnitName || "덕산"}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-semibold text-slate-500 w-10 shrink-0">
                  입고일
                </span>
                <span className="flex-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono font-semibold text-slate-800">
                  {data.master.delvDate}
                </span>
              </div>
              <div className="flex items-center gap-1.5 lg:col-span-2">
                <span className="text-[10px] font-semibold text-slate-500 w-11 shrink-0">
                  Vendor
                </span>
                <span className="flex-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-semibold text-indigo-900 truncate">
                  {data.master.custName}
                </span>
              </div>
              <div className="flex items-center gap-1.5 lg:col-span-2">
                <span className="text-[10px] font-semibold text-slate-500 w-16 shrink-0">
                  수입입고번호
                </span>
                <span className="flex-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono font-bold text-slate-900">
                  {data.master.delvNo}{" "}
                  <span className="text-[9px] font-normal text-slate-500">
                    (Seq:{data.master.delvSeq})
                  </span>
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-semibold text-slate-500 w-10 shrink-0">
                  담당자
                </span>
                <span className="flex-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-800 truncate">
                  {data.master.empName || "-"}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-semibold text-slate-500 w-8 shrink-0">
                  부서
                </span>
                <span className="flex-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-800 truncate">
                  {data.master.deptName || "-"}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-semibold text-slate-500 w-12 shrink-0">
                  통화/환율
                </span>
                <span className="flex-1 rounded border border-indigo-200 bg-indigo-50/60 px-2 py-0.5 font-mono font-bold text-indigo-800">
                  {data.master.currName} {fmtNum(data.master.exRate, 2)}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-semibold text-slate-500 w-14 shrink-0">
                  입고금액(원)
                </span>
                <span className="flex-1 rounded border border-emerald-200 bg-emerald-50/70 px-2 py-0.5 text-right font-mono font-bold text-emerald-800">
                  {fmtNum(data.master.totalOkDomAmt)}
                </span>
              </div>
            </div>
          </div>

          {/* 3-B. 상단 시트: 수입입고 품목 및 비용계산 원화금액 (_SSLImpDelvSheetQuery - DataBlock2) */}
          <div className="flex-[4] min-h-[125px] flex flex-col rounded-lg border border-slate-300 bg-white shadow-xs overflow-hidden">
            <div className="shrink-0 flex items-center justify-between border-b border-slate-200 bg-slate-100/80 px-3 py-1">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-3.5 w-3.5 text-indigo-600" />
                <span className="font-bold text-slate-800">
                  수입입고 품목 및 원화금액(비용계산) 명세
                </span>
                <span className="rounded bg-white px-1.5 py-0.2 text-[10px] font-mono text-slate-600 border border-slate-200">
                  _SSLImpDelvSheetQuery ({data.sheetRows.length}건)
                </span>
              </div>
              <div className="flex items-center gap-3 text-[10px]">
                <span className="text-slate-600">
                  외화합계:{" "}
                  <strong className="font-mono text-slate-900">
                    {data.master.currName} {fmtNum(data.summary.totalForeignAmt, 2)}
                  </strong>
                </span>
                <span className="text-slate-600">
                  물품대(원화):{" "}
                  <strong className="font-mono text-slate-900">
                    {fmtNum(data.summary.totalGoodsDomAmt)}원
                  </strong>
                </span>
                <span className="text-indigo-700">
                  비용계산 원화합계:{" "}
                  <strong className="font-mono text-indigo-900">
                    {fmtNum(data.summary.totalLandedOkDomAmt)}원
                  </strong>
                </span>
                <span className="rounded bg-amber-100 px-1.5 py-0.2 font-semibold text-amber-900">
                  부대비용 가산액: +{fmtNum(data.summary.totalExtraExpenseAmt)}원 (+
                  {fmtNum(data.summary.avgExpenseRatePct, 2)}%)
                </span>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
              <table className="w-full table-fixed border-collapse text-[11px]">
                <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 border-b border-slate-300">
                  <tr>
                    <th className="w-[26px] border-r border-slate-200 px-1 py-1 text-center">
                      <input
                        type="checkbox"
                        checked={
                          data.sheetRows.length > 0 &&
                          checkedSerls.size === data.sheetRows.length
                        }
                        onChange={(e) => toggleAllRows(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                    </th>
                    <th className="w-[28px] border-r border-slate-200 px-1 py-1 text-center">
                      No
                    </th>
                    <th className="w-[14%] border-r border-slate-200 px-1.5 py-1 text-left">
                      품명
                    </th>
                    <th className="w-[7%] border-r border-slate-200 px-1.5 py-1 text-left">
                      품번
                    </th>
                    <th className="w-[9%] border-r border-slate-200 px-1.5 py-1 text-left">
                      규격
                    </th>
                    <th className="w-[3.5%] border-r border-slate-200 px-1 py-1 text-center">
                      단위
                    </th>
                    <th className="w-[5.5%] border-r border-slate-200 px-1.5 py-1 text-right">
                      입고수량
                    </th>
                    <th className="w-[6%] border-r border-slate-200 px-1.5 py-1 text-right">
                      외화단가
                    </th>
                    <th className="w-[6.5%] border-r border-slate-200 px-1.5 py-1 text-right">
                      외화금액
                    </th>
                    <th className="w-[6.5%] border-r border-slate-200 px-1.5 py-1 text-right">
                      원화단가
                    </th>
                    <th className="w-[7.5%] border-r border-slate-200 px-1.5 py-1 text-right">
                      원화(물품대)
                    </th>
                    <th className="w-[8%] border-r border-slate-200 bg-indigo-50/70 px-1.5 py-1 text-right font-bold text-indigo-900">
                      원화(비용계산)
                    </th>
                    <th className="w-[7.5%] border-r border-slate-200 bg-emerald-50/70 px-1.5 py-1 text-right font-bold text-emerald-900">
                      부대포함단가
                    </th>
                    <th className="w-[5%] border-r border-slate-200 bg-amber-50/70 px-1 py-1 text-right font-bold text-amber-900">
                      비용률
                    </th>
                    <th className="w-[6.5%] border-r border-slate-200 px-1.5 py-1 text-right">
                      표준등록단가
                    </th>
                    <th className="w-[4.5%] border-r border-slate-200 px-1 py-1 text-center">
                      재고계정
                    </th>
                    <th className="w-[9%] px-1.5 py-1 text-left">
                      B/L · 수입신고번호
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {data.sheetRows.map((row: ErpImpDelvSheetRowDto) => {
                    const checked = checkedSerls.has(row.delvSerl);
                    return (
                      <tr
                        key={row.delvSerl}
                        className={`hover:bg-indigo-50/40 ${
                          checked ? "bg-indigo-50/20" : ""
                        }`}
                      >
                        <td className="border-r border-slate-200 px-1 py-1 text-center">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRow(row.delvSerl)}
                            className="rounded border-slate-300"
                          />
                        </td>
                        <td className="border-r border-slate-200 px-1 py-1 text-center font-mono text-slate-500">
                          {row.rowNo}
                        </td>
                        <td
                          className="border-r border-slate-200 px-1.5 py-1 font-semibold text-slate-900 truncate"
                          title={row.itemName}
                        >
                          {row.itemName}
                        </td>
                        <td
                          className="border-r border-slate-200 px-1.5 py-1 font-mono text-indigo-700 font-semibold truncate"
                          title={row.itemNo}
                        >
                          {row.itemNo}
                        </td>
                        <td
                          className="border-r border-slate-200 px-1.5 py-1 text-slate-600 truncate"
                          title={row.spec}
                        >
                          {row.spec}
                        </td>
                        <td className="border-r border-slate-200 px-1 py-1 text-center">
                          {row.unitName}
                        </td>
                        <td className="border-r border-slate-200 px-1.5 py-1 text-right font-mono font-semibold">
                          {fmtNum(row.qty, 2)}
                        </td>
                        <td className="border-r border-slate-200 px-1.5 py-1 text-right font-mono">
                          {fmtNum(row.price, 2)}
                        </td>
                        <td className="border-r border-slate-200 px-1.5 py-1 text-right font-mono">
                          {fmtNum(row.curAmt, 2)}
                        </td>
                        <td className="border-r border-slate-200 px-1.5 py-1 text-right font-mono text-slate-700">
                          {fmtNum(row.domPrice, 0)}
                        </td>
                        <td className="border-r border-slate-200 px-1.5 py-1 text-right font-mono text-slate-700">
                          {fmtNum(row.domAmt)}
                        </td>
                        <td className="border-r border-slate-200 bg-indigo-50/40 px-1.5 py-1 text-right font-mono font-bold text-indigo-900">
                          {fmtNum(row.okDomAmt)}
                        </td>
                        <td className="border-r border-slate-200 bg-emerald-50/40 px-1.5 py-1 text-right font-mono font-bold text-emerald-800">
                          {fmtNum(row.landedUnitCostKrw)}
                        </td>
                        <td className="border-r border-slate-200 bg-amber-50/40 px-1 py-1 text-right font-mono font-semibold text-amber-800">
                          +{fmtNum(row.importExpenseRatePct, 1)}%
                        </td>
                        <td className="border-r border-slate-200 px-1.5 py-1 text-right font-mono">
                          {row.stdRegisteredUnitPriceKrw != null ? (
                            <span className="font-semibold text-slate-800">
                              {fmtNum(row.stdRegisteredUnitPriceKrw)}
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-400">
                              미등록
                            </span>
                          )}
                        </td>
                        <td className="border-r border-slate-200 px-1 py-1 text-center">
                          <span className="rounded bg-slate-100 px-1 py-0.5 text-[10px] font-medium text-slate-700">
                            {row.accName}
                          </span>
                        </td>
                        <td
                          className="px-1.5 py-1 font-mono text-[10px] text-slate-600 truncate"
                          title={`B/L: ${row.blNo || "-"} / 신고번호: ${row.permitNo || "-"}`}
                        >
                          {row.blNo || row.permitNo || "-"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* 3-C. 중단 미착대체 전표 및 비용총액 요약 바 (_SSLImpDelvCostDivQuery - DataBlock3) */}
          <div className="shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 shadow-xs flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5">
                <Receipt className="h-3.5 w-3.5 text-indigo-600" />
                <span className="text-[10px] font-semibold text-slate-500">
                  미착대체전표번호
                </span>
                <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono font-bold text-slate-900">
                  {data.costDivHeader?.slipId || "미정산 (대체전표 없음)"}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-semibold text-slate-500">
                  미착대체일
                </span>
                <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono font-semibold text-slate-800">
                  {data.costDivHeader?.delvCostDate || "-"}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-semibold text-slate-500">
                  비용총액(원화)
                </span>
                <span className="rounded border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-mono font-bold text-slate-900">
                  {fmtNum(data.costDivHeader?.totCostAmt ?? expenseTotals.totDomAmt)}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-semibold text-slate-500">
                  금회비용총액(원화)
                </span>
                <span className="rounded border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 font-mono font-bold text-indigo-900">
                  {fmtNum(
                    data.costDivHeader?.curTimeCostAmt ??
                      data.summary.totalLandedOkDomAmt,
                  )}
                </span>
              </div>

              {data.costDivHeader?.remark && (
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-semibold text-slate-500">
                    비고
                  </span>
                  <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-700">
                    {data.costDivHeader.remark}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 text-[10px]">
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-700">
                물품대 금회비용:{" "}
                <strong className="font-mono">
                  {fmtNum(
                    data.costDivHeader?.goodsDomAmt ?? data.summary.totalGoodsDomAmt,
                  )}
                  원
                </strong>
              </span>
              <ArrowRight className="h-3 w-3 text-slate-400" />
              <span className="rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-amber-900">
                통관·입항·보관·운송료:{" "}
                <strong className="font-mono">
                  +{fmtNum(
                    data.costDivHeader?.extraExpenseDomAmt ??
                      data.summary.totalExtraExpenseAmt,
                  )}
                  원 (가산율{" "}
                  {fmtNum(
                    data.costDivHeader?.extraExpenseRatePct ??
                      data.summary.avgExpenseRatePct,
                    2,
                  )}
                  %)
                </strong>
              </span>
            </div>
          </div>

          {/* 3-D. 하단 시트: 수입 부대비용 항목별 정산 내역 (_SSLImpDelvCostDivItemQuery - DataBlock4) */}
          <div className="flex-[6] min-h-[160px] flex flex-col rounded-lg border border-slate-300 bg-white shadow-xs overflow-hidden">
            <div className="shrink-0 flex items-center justify-between border-b border-slate-200 bg-slate-100/80 px-3 py-1">
              <div className="flex items-center gap-2">
                <Receipt className="h-3.5 w-3.5 text-indigo-600" />
                <span className="font-bold text-slate-800">
                  수입 부대비용 및 미착품 정산 항목 명세
                </span>
                <span className="rounded bg-white px-1.5 py-0.2 text-[10px] font-mono text-slate-600 border border-slate-200">
                  _SSLImpDelvCostDivQuery / _SSLImpDelvCostDivItemQuery (
                  {data.costDivItems.length}건)
                </span>
              </div>
              <span className="text-[10px] text-slate-500">
                총비용금액 대비 금회 입고수량 안분 정산금액(금회비용금액)이 품목별 원화금액(비용계산)으로 배부됩니다.
              </span>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
              <table className="w-full table-fixed border-collapse text-[11px]">
                <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 border-b border-slate-300">
                  <tr>
                    <th className="w-[32px] border-r border-slate-200 px-1 py-1 text-center">
                      No
                    </th>
                    <th className="w-[10%] border-r border-slate-200 px-2 py-1 text-left">
                      비용그룹
                    </th>
                    <th className="w-[8%] border-r border-slate-200 px-2 py-1 text-left">
                      비용항목
                    </th>
                    <th className="w-[14%] border-r border-slate-200 px-2 py-1 text-left">
                      비용거래처
                    </th>
                    <th className="w-[10%] border-r border-slate-200 px-2 py-1 text-right">
                      총비용금액
                    </th>
                    <th className="w-[10%] border-r border-slate-200 bg-indigo-50/70 px-2 py-1 text-right font-bold text-indigo-900">
                      금회비용금액
                    </th>
                    <th className="w-[7%] border-r border-slate-200 px-2 py-1 text-center">
                      정산항목
                    </th>
                    <th className="w-[14%] border-r border-slate-200 px-2 py-1 text-left">
                      전표번호
                    </th>
                    <th className="w-[5%] border-r border-slate-200 px-1 py-1 text-center">
                      통화
                    </th>
                    <th className="w-[20%] px-2 py-1 text-left">적요</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {data.costDivItems.length === 0 ? (
                    <tr>
                      <td
                        colSpan={10}
                        className="px-4 py-8 text-center text-slate-400"
                      >
                        해당 수입입고 건에 등록된 미착대체 부대비용 정산 내역이 없습니다.
                      </td>
                    </tr>
                  ) : (
                    <>
                      {data.costDivItems.map((item) => {
                        const isGoods = item.umExpenseItemName.includes("물품대");
                        return (
                          <tr
                            key={`${item.expenseSeq}-${item.expenseSerl}-${item.rowNo}`}
                            className="hover:bg-slate-50"
                          >
                            <td className="border-r border-slate-200 px-1 py-1 text-center font-mono text-slate-500">
                              {item.rowNo}
                            </td>
                            <td className="border-r border-slate-200 px-2 py-1 font-medium text-slate-800 truncate">
                              {item.umExpenseGroupName}
                            </td>
                            <td className="border-r border-slate-200 px-2 py-1 truncate">
                              <span
                                className={`inline-block rounded px-1.5 py-0.2 text-[10px] font-semibold ${
                                  isGoods
                                    ? "bg-blue-50 text-blue-700 border border-blue-200"
                                    : "bg-amber-50 text-amber-800 border border-amber-200"
                                }`}
                              >
                                {item.umExpenseItemName}
                              </span>
                            </td>
                            <td
                              className="border-r border-slate-200 px-2 py-1 font-medium text-slate-800 truncate"
                              title={item.costCustName}
                            >
                              {item.costCustName}
                            </td>
                            <td className="border-r border-slate-200 px-2 py-1 text-right font-mono text-slate-700">
                              {fmtNum(item.totDomAmt)}
                            </td>
                            <td className="border-r border-slate-200 bg-indigo-50/30 px-2 py-1 text-right font-mono font-bold text-indigo-900">
                              {fmtNum(item.domAmt)}
                            </td>
                            <td className="border-r border-slate-200 px-2 py-1 text-center">
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                                {item.accName}
                              </span>
                            </td>
                            <td
                              className="border-r border-slate-200 px-2 py-1 font-mono text-[10px] text-slate-700 truncate"
                              title={item.slipId}
                            >
                              {item.slipId}
                            </td>
                            <td className="border-r border-slate-200 px-1 py-1 text-center font-mono font-semibold text-slate-700">
                              {item.currName}
                            </td>
                            <td
                              className="px-2 py-1 text-slate-600 truncate"
                              title={item.remark}
                            >
                              {item.remark}
                            </td>
                          </tr>
                        );
                      })}
                      {/* 합계 행 */}
                      <tr className="sticky bottom-0 bg-emerald-50/90 font-bold text-slate-900 border-t-2 border-emerald-300">
                        <td
                          colSpan={4}
                          className="border-r border-emerald-200 px-3 py-1 text-center text-emerald-900"
                        >
                          TOTAL (수입원가 정산 비용 합계)
                        </td>
                        <td className="border-r border-emerald-200 px-2 py-1 text-right font-mono text-slate-800">
                          {fmtNum(expenseTotals.totDomAmt)}
                        </td>
                        <td className="border-r border-emerald-200 px-2 py-1 text-right font-mono text-indigo-900">
                          {fmtNum(expenseTotals.domAmt)}
                        </td>
                        <td colSpan={4} className="px-3 py-1 text-[10px] text-emerald-800 truncate">
                          물품대 {fmtNum(data.costDivHeader?.goodsDomAmt)}원 + 부대비용{" "}
                          {fmtNum(data.costDivHeader?.extraExpenseDomAmt)}원 (가산율 +
                          {fmtNum(data.costDivHeader?.extraExpenseRatePct, 2)}%)
                        </td>
                      </tr>
                    </>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
