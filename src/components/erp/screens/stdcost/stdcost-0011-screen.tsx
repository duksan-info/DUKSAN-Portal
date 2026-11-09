"use client";

import React, { useState, useEffect, useTransition, useCallback } from "react";
import {
  Search,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ArrowUpRight,
  FolderTree,
  Package,
  CircleDot,
  ChevronDown,
  ChevronRight,
  Layers,
} from "lucide-react";
import {
  getStdCost0011Data,
  getStdCost0011BomTree,
  applyErpBomToStdCostVersion,
  type StdCost0011PageData,
  type ErpBomParentItemRow,
  type ErpBomTreeNodeRow,
} from "@/app/actions/stdcost/stdcost-0011";

function fmtInt(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "-";
  return Math.round(Number(n)).toLocaleString("ko-KR");
}

function fmtQty(n: number | null | undefined, digits = 4): string {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "-";
  return Number(n).toLocaleString("ko-KR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function Stdcost0011Screen() {
  const [data, setData] = useState<StdCost0011PageData | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [isTreeLoading, setIsTreeLoading] = useState(false);

  // 조회조건 (ERP _SPDBOMListQuery 파라미터와 1:1 매핑)
  const [versionCode, setVersionCode] = useState<string>("2026-H1-STD");
  const [itemNameTree, setItemNameTree] = useState<string>("");
  const [itemClassKeyword, setItemClassKeyword] = useState<string>("");
  const [itemNoTree, setItemNoTree] = useState<string>("1004");
  const [assetSeq, setAssetSeq] = useState<string>("ALL");
  const [itemSpecTree, setItemSpecTree] = useState<string>("");
  const [smStatus, setSmStatus] = useState<string>("2001001");

  // 좌측 그리드 선택 품목 및 체크박스
  const [selectedParent, setSelectedParent] =
    useState<ErpBomParentItemRow | null>(null);
  const [checkedKeys, setCheckedKeys] = useState<Set<string>>(new Set());

  // 우측 BOM 트리 상태 (_SPDBOMTreeQuery)
  const [treeNodes, setTreeNodes] = useState<ErpBomTreeNodeRow[]>([]);
  const [treeSummary, setTreeSummary] = useState<{
    childNodeCount: number;
    estTotalMatCostKrw: number;
  }>({ childNodeCount: 0, estTotalMatCostKrw: 0 });
  const [isTreeExpanded, setIsTreeExpanded] = useState<boolean>(true);

  const [toast, setToast] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const showToast = (type: "success" | "error", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4500);
  };

  // 좌측 모품목 클릭 시 우측 BOM 트리 조회 (_SPDBOMTreeQuery)
  const loadBomTree = useCallback(async (parent: ErpBomParentItemRow) => {
    setSelectedParent(parent);
    setIsTreeLoading(true);
    try {
      const res = await getStdCost0011BomTree({
        itemSeqTree: parent.itemSeqTree,
        itemBomRevTree: parent.itemBomRevTree || "00",
        itemSpecTree: parent.itemSpecTree,
        unit: parent.unit,
      });
      setTreeNodes(res.nodes);
      setTreeSummary(res.summary);
      setIsTreeExpanded(true);
    } catch (err) {
      showToast(
        "error",
        err instanceof Error
          ? err.message
          : "ERP BOM 트리 조회 중 오류가 발생했습니다."
      );
    } finally {
      setIsTreeLoading(false);
    }
  }, []);

  // 초기 진입 시 메타 정보만 로드 (자동 조회 방지)
  useEffect(() => {
    let mounted = true;
    getStdCost0011Data({ metaOnly: true })
      .then((res) => {
        if (!mounted) return;
        setData(res);
        if (res.selectedVersionCode) setVersionCode(res.selectedVersionCode);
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

  const handleSearch = () => {
    startTransition(async () => {
      try {
        const res = await getStdCost0011Data({
          versionCode,
          itemNameTree,
          itemNoTree,
          itemSpecTree,
          itemClassKeyword,
          assetSeq,
          smStatus,
          metaOnly: false,
        });
        setData(res);
        setHasSearched(true);
        setCheckedKeys(new Set());

        if (res.rows.length > 0) {
          await loadBomTree(res.rows[0]);
        } else {
          setSelectedParent(null);
          setTreeNodes([]);
          setTreeSummary({ childNodeCount: 0, estTotalMatCostKrw: 0 });
        }
      } catch (err) {
        showToast(
          "error",
          err instanceof Error
            ? err.message
            : "ERP BOM 목록 조회 중 오류가 발생했습니다."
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

  // 체크한 모품목들 또는 현재 선택된 모품목의 BOM을 표준원가(STDCOST_0001/0002/0003)에 일괄 반영
  const handleApplyBomToStdCost = (onlySelectedParent = false) => {
    const targets = onlySelectedParent
      ? selectedParent
        ? [selectedParent]
        : []
      : rows.filter((r) => checkedKeys.has(r.rowKey));

    if (!targets.length) {
      showToast(
        "error",
        "표준원가 BOM으로 반영할 모품목을 선택하거나 체크해 주세요."
      );
      return;
    }

    startTransition(async () => {
      try {
        const res = await applyErpBomToStdCostVersion({
          versionCode,
          parents: targets.map((t) => ({
            itemSeqTree: t.itemSeqTree,
            itemNoTree: t.itemNoTree,
            itemNameTree: t.itemNameTree,
            itemSpecTree: t.itemSpecTree,
            unit: t.unit,
            itemBomRevTree: t.itemBomRevTree,
          })),
        });
        showToast(
          "success",
          `[${versionCode}] 버전에 모품목 ${res.syncedParentCount}건(BOM 라인 ${res.syncedBomLineCount}건, 품목단가 ${res.syncedItemCount}건) 반영 및 원가적상을 완료했습니다.`
        );
        handleSearch();
      } catch (err) {
        showToast(
          "error",
          err instanceof Error
            ? err.message
            : "표준원가 BOM 반영 중 오류가 발생했습니다."
        );
      }
    });
  };

  const visibleTreeNodes = isTreeExpanded
    ? treeNodes
    : treeNodes.filter((n) => n.level <= 1);

  return (
    <div className="w-full max-w-none h-full flex flex-col overflow-hidden p-2.5 gap-1.5 text-[11px] bg-slate-50/40 text-slate-800">
      {/* 토스트 알림 */}
      {toast && (
        <div
          className={`fixed top-3 right-4 z-50 flex items-center gap-2 px-3.5 py-2 rounded-lg shadow-lg border text-xs font-medium ${
            toast.type === "success"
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

      {/* 1. 상단 툴바 */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-3 py-1.5 shadow-2xs">
        <div className="flex items-center gap-2">
          <span className="px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-700 font-mono font-bold text-[10px]">
            STDCOST_0011
          </span>
          <h1 className="text-xs font-bold text-slate-900">
            ERP BOM 조회 (모품목별 정전개 트리 및 소요원가 연동)
          </h1>
          <span className="hidden xl:inline-flex items-center gap-1 text-[10px] text-slate-500 font-mono bg-slate-100 px-1.5 py-0.5 rounded">
            SP: _SPDBOMListQuery / _SPDBOMTreeQuery (@ServiceSeq=1874, @PgmSeq=3281)
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 text-[11px]">
            <span className="text-slate-500 font-medium">연동 표준원가 버전:</span>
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
            onClick={() => handleApplyBomToStdCost(false)}
            disabled={isPending || checkedKeys.size === 0}
            className="inline-flex items-center gap-1 h-6 px-2.5 rounded bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white font-semibold text-[11px] transition-colors cursor-pointer"
          >
            <ArrowUpRight className="w-3.5 h-3.5" />
            <span>체크 품목 표준BOM·원가적상 일괄반영 ({checkedKeys.size}건)</span>
          </button>

          <button
            type="button"
            onClick={handleSearch}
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

      {/* 2. 메인 좌·우 분할 영역 (ERP BOM조회 화면과 동일한 레이아웃) */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-2 overflow-hidden">
        {/* 좌측 영역: 조회조건 + 모품목 리스트 */}
        <div className="w-full lg:w-[44%] h-full flex flex-col gap-1.5 min-h-0 overflow-hidden">
          {/* 좌측 상단: 조회조건 박스 */}
          <div className="shrink-0 bg-white border border-slate-200 rounded-lg p-2.5 shadow-2xs">
            <div className="flex items-center justify-between mb-1.5 pb-1 border-b border-slate-100">
              <span className="font-bold text-indigo-900 flex items-center gap-1 text-[11px]">
                <CircleDot className="w-3 h-3 text-indigo-600" />
                조회조건
              </span>
              <span className="text-[10px] text-slate-500">
                조회 모품목:{" "}
                <strong className="font-mono text-slate-900">
                  {fmtInt(data?.totals.totalParentCount ?? 0)}
                </strong>
                건 (표준BOM 등록:{" "}
                <strong className="font-mono text-indigo-700">
                  {fmtInt(data?.totals.registeredStdBomParentCount ?? 0)}
                </strong>
                건)
              </span>
            </div>

            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
              <div className="flex items-center gap-1.5">
                <label className="w-16 shrink-0 text-right text-slate-600 font-semibold">
                  제품명
                </label>
                <input
                  type="text"
                  value={itemNameTree}
                  onChange={(e) => setItemNameTree(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                  placeholder="예: Boric acid"
                  className="h-6 flex-1 min-w-0 rounded border border-slate-300 px-2 text-[11px] placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <label className="w-20 shrink-0 text-right text-slate-600 font-semibold">
                  품목소분류
                </label>
                <input
                  type="text"
                  value={itemClassKeyword}
                  onChange={(e) => setItemClassKeyword(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                  placeholder="예: 일반시약, 고순도"
                  className="h-6 flex-1 min-w-0 rounded border border-slate-300 bg-sky-50/40 px-2 text-[11px] placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <label className="w-16 shrink-0 text-right text-slate-600 font-semibold">
                  제품번호
                </label>
                <input
                  type="text"
                  value={itemNoTree}
                  onChange={(e) => setItemNoTree(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                  placeholder="예: 1004 (비우면 전체)"
                  className="h-6 flex-1 min-w-0 rounded border border-slate-300 px-2 font-mono text-[11px] placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <label className="w-20 shrink-0 text-right text-slate-600 font-semibold">
                  품목자산분류
                </label>
                <select
                  value={assetSeq}
                  onChange={(e) => setAssetSeq(e.target.value)}
                  className="h-6 flex-1 min-w-0 rounded border border-slate-300 bg-white px-1.5 text-[11px] text-slate-800"
                >
                  <option value="ALL">전체</option>
                  {(data?.assetOptions ?? []).map((a) => (
                    <option key={a.assetSeq} value={String(a.assetSeq)}>
                      {a.assetName}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <label className="w-16 shrink-0 text-right text-slate-600 font-semibold">
                  규격
                </label>
                <input
                  type="text"
                  value={itemSpecTree}
                  onChange={(e) => setItemSpecTree(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                  placeholder="예: 1 kg, 500 g"
                  className="h-6 flex-1 min-w-0 rounded border border-slate-300 px-2 text-[11px] placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <label className="w-20 shrink-0 text-right text-slate-600 font-semibold">
                  품목상태
                </label>
                <select
                  value={smStatus}
                  onChange={(e) => setSmStatus(e.target.value)}
                  className="h-6 flex-1 min-w-0 rounded border border-slate-300 bg-white px-1.5 text-[11px] text-slate-800"
                >
                  <option value="2001001">사용 (2001001)</option>
                  <option value="ALL">전체</option>
                </select>
              </div>
            </div>
          </div>

          {/* 좌측 하단: BOM 등록 모품목 리스트 그리드 */}
          <div className="flex-1 min-h-0 bg-white border border-slate-200 rounded-lg shadow-2xs flex flex-col overflow-hidden">
            <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
              <table className="w-full table-fixed border-collapse text-[11px]">
                <thead className="sticky top-0 z-20 bg-slate-100 text-slate-700 border-b border-slate-300">
                  <tr className="divide-x divide-slate-200">
                    <th className="w-[26px] px-1 py-1.5 text-center">
                      <input
                        type="checkbox"
                        checked={
                          rows.length > 0 && checkedKeys.size === rows.length
                        }
                        onChange={(e) => toggleAll(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                    </th>
                    <th className="w-[28px] px-1 py-1.5 text-center font-semibold">
                      No
                    </th>
                    <th className="w-[24%] px-1.5 py-1.5 text-left font-semibold">
                      제품명
                    </th>
                    <th className="w-[12%] px-1.5 py-1.5 text-left font-semibold">
                      제품번호
                    </th>
                    <th className="w-[20%] px-1.5 py-1.5 text-left font-semibold">
                      규격
                    </th>
                    <th className="w-[7%] px-1 py-1.5 text-center font-semibold">
                      단위
                    </th>
                    <th className="w-[11%] px-1.5 py-1.5 text-center font-semibold bg-sky-100/70 text-sky-950">
                      자산분류
                    </th>
                    <th className="w-[8%] px-1 py-1.5 text-right font-semibold">
                      자품목
                    </th>
                    <th className="w-[9%] px-1 py-1.5 text-center font-semibold">
                      표준BOM
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {!hasSearched ? (
                    <tr>
                      <td
                        colSpan={9}
                        className="py-12 text-center text-slate-500"
                      >
                        좌측 상단에서 조회조건(예: 제품번호{" "}
                        <code className="font-mono font-bold text-indigo-700">
                          1004
                        </code>
                        )을 확인한 후{" "}
                        <strong className="text-indigo-600">[조회]</strong> 버튼을 클릭하세요.
                      </td>
                    </tr>
                  ) : rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={9}
                        className="py-12 text-center text-slate-400"
                      >
                        조건에 해당하는 ERP BOM 모품목이 없습니다.
                      </td>
                    </tr>
                  ) : (
                    rows.map((r, idx) => {
                      const isSelected =
                        selectedParent?.itemSeqTree === r.itemSeqTree;
                      const isChecked = checkedKeys.has(r.rowKey);
                      return (
                        <tr
                          key={r.rowKey}
                          onClick={() => loadBomTree(r)}
                          className={`divide-x divide-slate-200/80 cursor-pointer transition-colors ${
                            isSelected
                              ? "bg-indigo-100/85 hover:bg-indigo-100 font-semibold"
                              : idx % 2 === 0
                              ? "bg-white hover:bg-slate-50"
                              : "bg-slate-50/40 hover:bg-slate-100/60"
                          }`}
                        >
                          <td
                            className="px-1.5 py-1 text-center"
                            onClick={(e) => toggleRow(r.rowKey, e)}
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => {}}
                              className="rounded border-slate-300"
                            />
                          </td>
                          <td className="px-1.5 py-1 text-center font-mono text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="px-2 py-1 text-slate-900 truncate max-w-[160px]">
                            {r.itemNameTree}
                          </td>
                          <td className="px-2 py-1 font-mono font-semibold text-indigo-700 whitespace-nowrap">
                            {r.itemNoTree}
                          </td>
                          <td className="px-2 py-1 text-slate-600 truncate max-w-[140px]">
                            {r.itemSpecTree || "-"}
                          </td>
                          <td className="px-1.5 py-1 text-center font-mono text-slate-600">
                            {r.unit}
                          </td>
                          <td className="px-2 py-1 text-center whitespace-nowrap bg-sky-50/50 text-sky-900 font-medium">
                            {r.assetName}
                          </td>
                          <td className="px-1.5 py-1 text-right font-mono text-slate-700">
                            {r.childCount}
                          </td>
                          <td className="px-1.5 py-1 text-center whitespace-nowrap">
                            {r.isRegisteredInStdBom ? (
                              <span className="px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                등록됨
                              </span>
                            ) : (
                              <span className="text-slate-400 text-[10px]">
                                미등록
                              </span>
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
        </div>

        {/* 우측 영역: 선택품목 정보 + BOM 정전개 트리 + 자품목 원가 상세 테이블 */}
        <div className="w-full lg:w-[56%] h-full flex flex-col gap-1.5 min-h-0 overflow-hidden">
          {/* 우측 상단: 선택품목 상세 박스 (ERP 화면의 선택품목 영역과 동일) */}
          <div className="shrink-0 bg-white border border-slate-200 rounded-lg p-2.5 shadow-2xs">
            <div className="flex items-center justify-between mb-1.5 pb-1 border-b border-slate-100">
              <span className="font-bold text-indigo-900 flex items-center gap-1 text-[11px]">
                <CircleDot className="w-3 h-3 text-indigo-600" />
                선택품목
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setIsTreeExpanded((prev) => !prev)}
                  disabled={!selectedParent}
                  className="h-5 px-2.5 rounded border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-[10px] cursor-pointer disabled:opacity-40"
                >
                  {isTreeExpanded ? "트리축소" : "트리확대"}
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyBomToStdCost(true)}
                  disabled={!selectedParent || isPending}
                  className="inline-flex items-center gap-1 h-5 px-2.5 rounded bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-[10px] cursor-pointer disabled:opacity-40"
                >
                  <ArrowUpRight className="w-3 h-3" />
                  현재 선택품목 표준원가 BOM 반영
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-1.5">
              <div className="flex items-center gap-1.5">
                <label className="w-16 shrink-0 text-right text-slate-600 font-semibold">
                  제품명
                </label>
                <input
                  type="text"
                  readOnly
                  value={selectedParent?.itemNameTree ?? ""}
                  className="h-6 flex-1 min-w-0 rounded border border-slate-200 bg-slate-100 px-2 font-semibold text-slate-800"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <label className="w-14 shrink-0 text-right text-slate-600 font-semibold">
                  BOM차수
                </label>
                <select
                  value={selectedParent?.itemBomRevTree ?? "00"}
                  disabled
                  className="h-6 w-20 rounded border border-slate-300 bg-white px-1.5 font-mono text-slate-800"
                >
                  <option value="00">00</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <label className="w-14 shrink-0 text-right text-slate-600 font-semibold">
                  품목상태
                </label>
                <input
                  type="text"
                  readOnly
                  value={selectedParent?.smStatusName ?? ""}
                  className="h-6 w-20 rounded border border-slate-200 bg-slate-100 px-2 text-slate-700"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <label className="w-16 shrink-0 text-right text-slate-600 font-semibold">
                  제품번호
                </label>
                <input
                  type="text"
                  readOnly
                  value={selectedParent?.itemNoTree ?? ""}
                  className="h-6 flex-1 min-w-0 rounded border border-slate-200 bg-slate-100 px-2 font-mono font-bold text-indigo-700"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <label className="w-14 shrink-0 text-right text-slate-600 font-semibold">
                  단위
                </label>
                <input
                  type="text"
                  readOnly
                  value={selectedParent?.unit ?? ""}
                  className="h-6 w-20 rounded border border-slate-200 bg-slate-100 px-2 font-mono text-slate-800"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <label className="w-14 shrink-0 text-right text-slate-600 font-semibold">
                  자산분류
                </label>
                <input
                  type="text"
                  readOnly
                  value={selectedParent?.assetName ?? ""}
                  className="h-6 w-20 rounded border border-slate-200 bg-slate-100 px-2 text-slate-800"
                />
              </div>

              <div className="flex items-center gap-1.5 col-span-2">
                <label className="w-16 shrink-0 text-right text-slate-600 font-semibold">
                  규격
                </label>
                <input
                  type="text"
                  readOnly
                  value={selectedParent?.itemSpecTree ?? ""}
                  className="h-6 flex-1 min-w-0 rounded border border-slate-200 bg-slate-100 px-2 text-slate-700"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <label className="w-14 shrink-0 text-right text-slate-600 font-semibold">
                  예상재료비
                </label>
                <span className="h-6 flex-1 inline-flex items-center justify-end rounded border border-amber-200 bg-amber-50 px-2 font-mono font-bold text-amber-900">
                  ₩{fmtInt(treeSummary.estTotalMatCostKrw)}
                </span>
              </div>
            </div>
          </div>

          {/* 우측 중단: ERP BOM 트리 뷰 (_SPDBOMTreeQuery 결과 그대로 시각화) */}
          <div className="flex-[46] min-h-0 bg-white border border-slate-200 rounded-lg shadow-2xs flex flex-col overflow-hidden">
            <div className="shrink-0 flex items-center justify-between px-3 py-1 bg-slate-100/80 border-b border-slate-200">
              <div className="flex items-center gap-1.5">
                <FolderTree className="w-3.5 h-3.5 text-indigo-600" />
                <span className="font-bold text-slate-800">
                  BOM 정전개 트리 (_SPDBOMTreeQuery)
                </span>
              </div>
              {isTreeLoading && (
                <span className="inline-flex items-center gap-1 text-[10px] text-indigo-600 font-medium">
                  <RefreshCw className="w-3 h-3 animate-spin" />
                  BOM 트리 전개중...
                </span>
              )}
            </div>

            <div className="flex-1 min-h-0 overflow-auto p-3 font-sans">
              {!selectedParent ? (
                <div className="h-full flex items-center justify-center text-slate-400">
                  좌측 모품목 목록에서 품목을 클릭하면 BOM 정전개 트리가 표시됩니다.
                </div>
              ) : visibleTreeNodes.length === 0 ? (
                <div className="h-full flex items-center justify-center text-slate-400">
                  등록된 하위 BOM 트리 노드가 없습니다.
                </div>
              ) : (
                <div className="space-y-1">
                  {visibleTreeNodes.map((node) => {
                    const indentPx = Math.max(0, (node.level - 1) * 24);
                    const isRoot = node.level === 1;
                    return (
                      <div
                        key={`${node.seq}-${node.itemSeqTree}`}
                        style={{ paddingLeft: `${indentPx}px` }}
                        className="flex items-center justify-between gap-2 py-1 px-2 rounded hover:bg-slate-100/80 transition-colors"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          {isRoot ? (
                            <button
                              type="button"
                              onClick={() =>
                                setIsTreeExpanded((prev) => !prev)
                              }
                              className="text-slate-500 hover:text-slate-800 cursor-pointer"
                            >
                              {isTreeExpanded ? (
                                <ChevronDown className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5" />
                              )}
                            </button>
                          ) : (
                            <span className="w-3.5 h-3.5 inline-flex items-center justify-center text-slate-300">
                              └
                            </span>
                          )}

                          {isRoot ? (
                            <span className="inline-flex items-center justify-center w-4 h-4 rounded bg-amber-100 text-amber-700 border border-amber-300 shrink-0">
                              <Package className="w-3 h-3" />
                            </span>
                          ) : (
                            <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-300 shrink-0">
                              <CircleDot className="w-3 h-3" />
                            </span>
                          )}

                          <span
                            className={`truncate ${
                              isRoot
                                ? "font-bold text-slate-900"
                                : "font-medium text-slate-800"
                            }`}
                          >
                            {node.nodeName}
                          </span>
                        </div>

                        <div className="shrink-0 flex items-center gap-2 text-[10px]">
                          {!isRoot && (
                            <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-mono font-semibold">
                              소요량: {fmtQty(node.netQty, 4)} {node.unitName}
                            </span>
                          )}
                          {node.erpUnitPriceKrw > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-mono">
                              단가: ₩{fmtInt(node.erpUnitPriceKrw)} (
                              {node.erpPriceSource})
                            </span>
                          )}
                          {!isRoot && node.estMaterialCostKrw > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200 font-mono font-bold">
                              소요원가: ₩{fmtInt(node.estMaterialCostKrw)}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* 우측 하단: BOM 자품목 소요량 및 ERP 기준단가·소요원가 명세 테이블 */}
          <div className="flex-[54] min-h-0 bg-white border border-slate-200 rounded-lg shadow-2xs flex flex-col overflow-hidden">
            <div className="shrink-0 flex items-center justify-between px-3 py-1 bg-slate-100/80 border-b border-slate-200">
              <div className="flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-emerald-600" />
                <span className="font-bold text-slate-800">
                  BOM 구성품목별 소요량 및 ERP 단가·소요원가 명세
                </span>
              </div>
              <span className="text-[10px] text-slate-500">
                자품목 수: <strong>{treeSummary.childNodeCount}</strong>개 | 예상 재료비 합계:{" "}
                <strong className="font-mono text-amber-800">
                  ₩{fmtInt(treeSummary.estTotalMatCostKrw)}
                </strong>
              </span>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
              <table className="w-full table-fixed border-collapse text-[11px]">
                <thead className="sticky top-0 z-20 bg-slate-100 text-slate-700 border-b border-slate-300">
                  <tr className="divide-x divide-slate-200">
                    <th className="w-[38px] px-1 py-1 text-center font-semibold">
                      레벨
                    </th>
                    <th className="w-[10%] px-1.5 py-1 text-left font-semibold">
                      품목번호
                    </th>
                    <th className="w-[18%] px-1.5 py-1 text-left font-semibold">
                      품목명
                    </th>
                    <th className="w-[14%] px-1.5 py-1 text-left font-semibold">
                      규격
                    </th>
                    <th className="w-[7%] px-1 py-1 text-center font-semibold">
                      분류
                    </th>
                    <th className="w-[5.5%] px-1 py-1 text-center font-semibold">
                      단위
                    </th>
                    <th className="w-[9%] px-1.5 py-1 text-right font-semibold">
                      정미소요량
                    </th>
                    <th className="w-[6.5%] px-1 py-1 text-right font-semibold">
                      Loss(%)
                    </th>
                    <th className="w-[9.5%] px-1.5 py-1 text-right font-semibold bg-emerald-50 text-emerald-900">
                      ERP단가
                    </th>
                    <th className="w-[8%] px-1 py-1 text-center font-semibold">
                      단가출처
                    </th>
                    <th className="w-[10%] px-1.5 py-1 text-right font-bold bg-amber-100/70 text-amber-950">
                      예상소요원가
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {treeNodes.length === 0 ? (
                    <tr>
                      <td
                        colSpan={11}
                        className="py-8 text-center text-slate-400"
                      >
                        표시할 BOM 구성품목 내역이 없습니다.
                      </td>
                    </tr>
                  ) : (
                    treeNodes.map((n) => {
                      const isRoot = n.level === 1;
                      return (
                        <tr
                          key={`tbl-${n.seq}-${n.itemSeqTree}`}
                          className={`divide-x divide-slate-200/80 ${
                            isRoot
                              ? "bg-amber-50/60 font-semibold"
                              : "bg-white hover:bg-slate-50"
                          }`}
                        >
                          <td className="px-2 py-1 text-center font-mono">
                            <span
                              className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                                isRoot
                                  ? "bg-indigo-100 text-indigo-800"
                                  : "bg-slate-100 text-slate-700"
                              }`}
                            >
                              Lv.{n.level}
                            </span>
                          </td>
                          <td className="px-2 py-1 font-mono font-semibold text-indigo-700 whitespace-nowrap">
                            {n.itemNo}
                          </td>
                          <td className="px-2 py-1 text-slate-900 truncate max-w-[160px]">
                            {n.itemName}
                          </td>
                          <td className="px-2 py-1 text-slate-600 truncate max-w-[140px]">
                            {n.spec || "-"}
                          </td>
                          <td className="px-1.5 py-1 text-center whitespace-nowrap text-slate-700">
                            {n.assetName}
                          </td>
                          <td className="px-1.5 py-1 text-center font-mono text-slate-600">
                            {n.unitName}
                          </td>
                          <td className="px-2 py-1 text-right font-mono text-slate-900">
                            {fmtQty(n.netQty, 4)}
                          </td>
                          <td className="px-1.5 py-1 text-right font-mono text-slate-600">
                            {(n.inLossRate + n.outLossRate).toFixed(1)}%
                          </td>
                          <td className="px-2 py-1 text-right font-mono font-semibold text-emerald-800 bg-emerald-50/40">
                            {n.erpUnitPriceKrw > 0
                              ? `₩${fmtInt(n.erpUnitPriceKrw)}`
                              : "-"}
                          </td>
                          <td className="px-2 py-1 text-center text-[10px] text-slate-500 whitespace-nowrap">
                            {n.erpPriceSource}
                          </td>
                          <td className="px-2 py-1 text-right font-mono font-bold bg-amber-50/60 text-amber-950">
                            {isRoot ? (
                              <span className="text-[10px] text-slate-500 font-normal">
                                모품목(실제단가:{" "}
                                {n.erpUnitPriceKrw > 0
                                  ? `₩${fmtInt(n.erpUnitPriceKrw)}`
                                  : "-"}
                                )
                              </span>
                            ) : n.estMaterialCostKrw > 0 ? (
                              `₩${fmtInt(n.estMaterialCostKrw)}`
                            ) : (
                              "-"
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
        </div>
      </div>
    </div>
  );
}

