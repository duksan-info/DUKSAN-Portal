"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Layers,
  X,
  Plus,
  Trash2,
  BookmarkPlus,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  RotateCcw,
  ArrowUp,
  ArrowDown,
  Table2,
  BarChart3,
  ListTree,
  SlidersHorizontal,
} from "lucide-react";
import {
  DEFAULT_SHEET_GROUP_CONFIG,
  buildGroupedTree,
  extractTableSchemaForGrouping,
  formatMetricNumber,
  loadSheetGroupPrefs,
  parseNumericCellValue,
  saveSheetGroupPrefs,
  type ExtractedDomRow,
  type SheetAggOp,
  type SheetGroupConfig,
  type SheetGroupFieldDef,
  type SheetGroupNode,
  type SheetGroupViewMode,
  type SheetMetricFieldDef,
  type SheetSavedViewPreset,
} from "./sheet-grouping";

export const SHEET_GROUP_REQUEST_EVENT = "duksan-sheet-group-request";

export function requestTableGroupConfig(table: HTMLTableElement | null) {
  if (typeof window === "undefined" || !table) return;
  window.dispatchEvent(
    new CustomEvent(SHEET_GROUP_REQUEST_EVENT, { detail: { table } })
  );
}

const AGG_OP_LABELS: Record<SheetAggOp, string> = {
  sum: "합계",
  avg: "평균",
  max: "최대",
  min: "최소",
  count: "건수",
};

/**
 * 화면별 사용자 그룹·소계·집계 설정 및 나만의 프리셋을 localStorage와 자동 동기화하는 훅
 */
export function useSheetGroupPreferences(storageId: string) {
  const [config, setConfigState] = useState<SheetGroupConfig>(DEFAULT_SHEET_GROUP_CONFIG);
  const [savedViews, setSavedViews] = useState<SheetSavedViewPreset[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const prefs = loadSheetGroupPrefs(storageId);
    setConfigState(prefs.activeConfig);
    setSavedViews(prefs.savedViews);
    setHydrated(true);
  }, [storageId]);

  const setConfig = useCallback(
    (next: SheetGroupConfig | ((prev: SheetGroupConfig) => SheetGroupConfig)) => {
      setConfigState((prev) => {
        const resolved = typeof next === "function" ? next(prev) : next;
        saveSheetGroupPrefs(storageId, { activeConfig: resolved, savedViews });
        return resolved;
      });
    },
    [storageId, savedViews]
  );

  const savePreset = useCallback(
    (name: string, targetConfig: SheetGroupConfig) => {
      const cleanName = name.trim();
      if (!cleanName) return;
      const preset: SheetSavedViewPreset = {
        id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        config: {
          ...targetConfig,
          groupByCols: [...targetConfig.groupByCols],
          aggOps: { ...targetConfig.aggOps },
        },
      };
      setSavedViews((prev) => {
        const nextViews = [...prev, preset];
        saveSheetGroupPrefs(storageId, { activeConfig: targetConfig, savedViews: nextViews });
        return nextViews;
      });
    },
    [storageId]
  );

  const deletePreset = useCallback(
    (id: string) => {
      setSavedViews((prev) => {
        const nextViews = prev.filter((v) => v.id !== id);
        saveSheetGroupPrefs(storageId, { activeConfig: config, savedViews: nextViews });
        return nextViews;
      });
    },
    [storageId, config]
  );

  const resetConfig = useCallback(() => {
    const def = { ...DEFAULT_SHEET_GROUP_CONFIG };
    setConfigState(def);
    saveSheetGroupPrefs(storageId, { activeConfig: def, savedViews });
  }, [storageId, savedViews]);

  return {
    config,
    setConfig,
    savedViews,
    savePreset,
    deletePreset,
    resetConfig,
    hydrated,
  };
}

// ============================================================================
// 1. 공용 사용자 화면 설정(소계 · 집계) 모달
// ============================================================================

export type SheetGroupConfigModalProps = {
  open: boolean;
  title?: string;
  groupOptions: Array<{ id: string; label: string }>;
  metricOptions: Array<{ id: string; label: string; unit?: string; defaultOp?: SheetAggOp }>;
  builtinPresets?: SheetSavedViewPreset[];
  savedViews: SheetSavedViewPreset[];
  config: SheetGroupConfig;
  onApply: (next: SheetGroupConfig) => void;
  onSavePreset: (name: string, config: SheetGroupConfig) => void;
  onDeletePreset: (id: string) => void;
  onClose: () => void;
};

export function SheetGroupConfigModal({
  open,
  title = "사용자 화면 설정 · 소계 / 집계",
  groupOptions,
  metricOptions,
  builtinPresets = [],
  savedViews,
  config,
  onApply,
  onSavePreset,
  onDeletePreset,
  onClose,
}: SheetGroupConfigModalProps) {
  const [draft, setDraft] = useState<SheetGroupConfig>(config);
  const [presetName, setPresetName] = useState("");

  useEffect(() => {
    if (open) {
      setDraft({
        ...config,
        groupByCols: [...config.groupByCols],
        aggOps: { ...config.aggOps },
      });
      setPresetName("");
    }
  }, [open, config]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  const groupLabelMap = new Map(groupOptions.map((g) => [g.id, g.label]));

  const toggleGroupCol = (colId: string) => {
    setDraft((prev) => {
      const exists = prev.groupByCols.includes(colId);
      const nextCols = exists
        ? prev.groupByCols.filter((c) => c !== colId)
        : prev.groupByCols.length >= 3
        ? prev.groupByCols
        : [...prev.groupByCols, colId];
      const nextMode: SheetGroupViewMode =
        nextCols.length === 0
          ? "none"
          : prev.viewMode === "none"
          ? "subtotal"
          : prev.viewMode;
      return { ...prev, groupByCols: nextCols, viewMode: nextMode };
    });
  };

  const moveGroupCol = (idx: number, dir: -1 | 1) => {
    setDraft((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.groupByCols.length) return prev;
      const nextCols = [...prev.groupByCols];
      const [item] = nextCols.splice(idx, 1);
      nextCols.splice(target, 0, item);
      return { ...prev, groupByCols: nextCols };
    });
  };

  const handleApplyClick = () => {
    const normalized: SheetGroupConfig =
      draft.groupByCols.length === 0
        ? { ...draft, viewMode: "none" }
        : {
            ...draft,
            viewMode: draft.viewMode === "none" ? "subtotal" : draft.viewMode,
          };
    onApply(normalized);
    onClose();
  };

  const handleSavePresetClick = () => {
    if (!presetName.trim()) return;
    const normalized: SheetGroupConfig =
      draft.groupByCols.length === 0
        ? { ...draft, viewMode: "none" }
        : {
            ...draft,
            viewMode: draft.viewMode === "none" ? "subtotal" : draft.viewMode,
          };
    onSavePreset(presetName.trim(), normalized);
    setPresetName("");
  };

  return createPortal(
    <div
      data-ds-sheet-portal="true"
      className="fixed inset-0 z-[10010] bg-slate-900/45 backdrop-blur-[1px] flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-[660px] max-h-[88vh] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden text-xs text-slate-800"
      >
        {/* Header */}
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="size-7 rounded-lg bg-[#009966]/10 text-[#009966] flex items-center justify-center">
              <Layers className="size-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">{title}</h3>
              <p className="text-[11px] text-slate-500">
                그룹 기준(최대 3단계)·소계/집계 방식·정렬을 설정하고 나만의 화면으로 저장할 수 있습니다.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* 1) 빠른 프리셋 & 저장된 사용자 화면 */}
          {(builtinPresets.length > 0 || savedViews.length > 0) && (
            <div className="space-y-2">
              <div className="text-[11px] font-bold text-slate-600 flex items-center justify-between">
                <span>빠른 화면 프리셋 (클릭 즉시 미리 반영)</span>
                {savedViews.length > 0 && (
                  <span className="text-[10px] font-normal text-indigo-600">
                    사용자 저장 화면 {savedViews.length}개
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {builtinPresets.map((p) => {
                  const isMatch =
                    draft.viewMode === p.config.viewMode &&
                    draft.groupByCols.join(",") === p.config.groupByCols.join(",");
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...p.config,
                          groupByCols: [...p.config.groupByCols],
                          aggOps: { ...p.config.aggOps },
                        })
                      }
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition cursor-pointer ${
                        isMatch
                          ? "bg-[#009966] text-white border-[#009966] shadow-xs"
                          : "bg-white text-slate-700 border-slate-200 hover:border-[#009966] hover:text-[#009966]"
                      }`}
                    >
                      {p.name}
                    </button>
                  );
                })}

                {savedViews.map((v) => {
                  const isMatch =
                    draft.viewMode === v.config.viewMode &&
                    draft.groupByCols.join(",") === v.config.groupByCols.join(",");
                  return (
                    <div
                      key={v.id}
                      className={`inline-flex items-center rounded-lg border overflow-hidden text-[11px] font-semibold ${
                        isMatch
                          ? "bg-indigo-600 text-white border-indigo-600"
                          : "bg-indigo-50/70 text-indigo-800 border-indigo-200"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...v.config,
                            groupByCols: [...v.config.groupByCols],
                            aggOps: { ...v.config.aggOps },
                          })
                        }
                        className="px-2.5 py-1 hover:opacity-90 cursor-pointer"
                      >
                        ★ {v.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeletePreset(v.id)}
                        className="px-1.5 py-1 border-l border-current/20 hover:bg-rose-600 hover:text-white cursor-pointer"
                        title="저장된 화면 삭제"
                      >
                        <Trash2 className="size-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 2) 보기 방식 */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-slate-600">1. 화면 보기 방식</div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  {
                    id: "none",
                    label: "기본 상세 목록",
                    desc: "그룹 없이 원본 전체 행 표시",
                    icon: Table2,
                  },
                  {
                    id: "subtotal",
                    label: "상세 + 그룹 소계",
                    desc: "그룹별 상세 내역과 소계·총합계",
                    icon: ListTree,
                  },
                  {
                    id: "summary",
                    label: "그룹 집계 요약",
                    desc: "그룹별 건수·공수·수량 집계표",
                    icon: BarChart3,
                  },
                ] as const
              ).map((m) => {
                const Icon = m.icon;
                const active = draft.viewMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        viewMode: m.id,
                        groupByCols:
                          m.id === "none"
                            ? []
                            : prev.groupByCols.length > 0
                            ? prev.groupByCols
                            : groupOptions[0]
                            ? [groupOptions[0].id]
                            : [],
                      }))
                    }
                    className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                      active
                        ? "bg-emerald-50/80 border-[#009966] ring-1 ring-[#009966]"
                        : "bg-white border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold text-slate-900">
                      <Icon className={`size-3.5 ${active ? "text-[#009966]" : "text-slate-400"}`} />
                      <span>{m.label}</span>
                    </div>
                    <div className="mt-0.5 text-[10.5px] text-slate-500">{m.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3) 그룹 기준 컬럼 (다단계 계층 지원) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-600">
                2. 그룹(소계/집계) 기준 컬럼 선택 (최대 3단계)
              </span>
              {draft.groupByCols.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, groupByCols: [], viewMode: "none" }))}
                  className="text-[10.5px] font-semibold text-rose-600 hover:underline cursor-pointer"
                >
                  선택 해제
                </button>
              )}
            </div>

            {/* 선택된 계층 순서 */}
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 min-h-[42px] flex flex-wrap items-center gap-1.5">
              {draft.groupByCols.length === 0 ? (
                <span className="text-[11px] text-slate-400">
                  아래 컬럼을 클릭해 1차·2차 그룹 기준을 추가하세요. (예: 부서 → 워크센터)
                </span>
              ) : (
                draft.groupByCols.map((cid, idx) => (
                  <div
                    key={cid}
                    className="inline-flex items-center gap-1 pl-2 pr-1 py-1 rounded-lg bg-[#009966] text-white text-[11px] font-bold shadow-2xs"
                  >
                    <span className="text-[10px] opacity-80">{idx + 1}차</span>
                    <span>{groupLabelMap.get(cid) ?? cid}</span>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveGroupCol(idx, -1)}
                      className="p-0.5 rounded hover:bg-white/20 disabled:opacity-30 cursor-pointer"
                      title="앞으로"
                    >
                      <ArrowUp className="size-3 -rotate-90" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === draft.groupByCols.length - 1}
                      onClick={() => moveGroupCol(idx, 1)}
                      className="p-0.5 rounded hover:bg-white/20 disabled:opacity-30 cursor-pointer"
                      title="뒤로"
                    >
                      <ArrowDown className="size-3 -rotate-90" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleGroupCol(cid)}
                      className="p-0.5 rounded hover:bg-rose-500 cursor-pointer"
                      title="제거"
                    >
                      <X className="size-3" />
                    </button>
                  </div>
                ))
              )}
            </div>

            {/* 선택 가능 컬럼 칩 */}
            <div className="flex flex-wrap gap-1.5">
              {groupOptions.map((opt) => {
                const selectedIdx = draft.groupByCols.indexOf(opt.id);
                const selected = selectedIdx >= 0;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleGroupCol(opt.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition cursor-pointer ${
                      selected
                        ? "bg-emerald-50 border-[#009966] text-[#009966]"
                        : "bg-white border-slate-200 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/40"
                    }`}
                  >
                    {selected ? (
                      <span className="size-4 rounded-full bg-[#009966] text-white text-[9.5px] inline-flex items-center justify-center font-bold">
                        {selectedIdx + 1}
                      </span>
                    ) : (
                      <Plus className="size-3 text-slate-400" />
                    )}
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4) 집계 지표 계산 방식 & 표시 옵션 */}
          {metricOptions.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-bold text-slate-600">
                3. 숫자 항목별 소계/집계 방식
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {metricOptions.map((m) => {
                  const curOp = draft.aggOps[m.id] ?? m.defaultOp ?? "sum";
                  return (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50/60"
                    >
                      <span className="truncate font-semibold text-slate-700 text-[11px]" title={m.label}>
                        {m.label}
                      </span>
                      <select
                        value={curOp}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            aggOps: { ...prev.aggOps, [m.id]: e.target.value as SheetAggOp },
                          }))
                        }
                        className="h-6 px-1.5 rounded border border-slate-300 bg-white text-[10.5px] font-bold text-indigo-700 cursor-pointer"
                      >
                        {(Object.keys(AGG_OP_LABELS) as SheetAggOp[]).map((op) => (
                          <option key={op} value={op}>
                            {AGG_OP_LABELS[op]}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 5) 정렬 및 총합계/비중 표시 옵션 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-slate-100">
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-600">그룹 정렬 기준</label>
              <div className="flex items-center gap-1.5">
                <select
                  value={draft.sortBy ?? "__label__"}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      sortBy: e.target.value === "__label__" ? null : e.target.value,
                    }))
                  }
                  className="flex-1 h-7 px-2 rounded-lg border border-slate-300 bg-white text-[11px] font-semibold"
                >
                  <option value="__label__">그룹명 순 (가나다)</option>
                  <option value="__count__">실적 건수 순</option>
                  {metricOptions.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} 순
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      sortDir: prev.sortDir === "desc" ? "asc" : "desc",
                    }))
                  }
                  className="h-7 px-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-bold cursor-pointer shrink-0"
                >
                  {draft.sortDir === "desc" ? "내림차순 ▼" : "오름차순 ▲"}
                </button>
              </div>
            </div>

            <div className="flex flex-col justify-end gap-1.5">
              <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={draft.showGrandTotal}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, showGrandTotal: e.target.checked }))
                  }
                  className="size-3.5 accent-[#009966] cursor-pointer"
                />
                <span>하단 총합계(TOTAL) 행 표시</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={draft.showSharePercent}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, showSharePercent: e.target.checked }))
                  }
                  className="size-3.5 accent-[#009966] cursor-pointer"
                />
                <span>전체 대비 그룹 비중(%) 표시</span>
              </label>
            </div>
          </div>

          {/* 6) 나만의 화면 설정 저장 */}
          <div className="p-2.5 rounded-xl bg-indigo-50/60 border border-indigo-200/80 flex flex-wrap items-center gap-2">
            <BookmarkPlus className="size-4 text-indigo-600 shrink-0" />
            <input
              type="text"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleSavePresetClick();
                }
              }}
              placeholder="현재 설정을 나만의 프리셋으로 저장 (예: 부서·워크센터 주간 공수)"
              className="flex-1 min-w-[200px] h-7 px-2.5 rounded-lg border border-indigo-200 bg-white text-[11px] focus:outline-none focus:border-indigo-500"
            />
            <button
              type="button"
              disabled={!presetName.trim()}
              onClick={handleSavePresetClick}
              className="h-7 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-[11px] font-bold cursor-pointer"
            >
              설정 저장
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              onApply({ ...DEFAULT_SHEET_GROUP_CONFIG });
              onClose();
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-600 font-semibold cursor-pointer"
          >
            <RotateCcw className="size-3.5" /> 기본 상세로 복귀
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer"
            >
              취소
            </button>
            <button
              type="button"
              onClick={handleApplyClick}
              className="inline-flex items-center gap-1 px-4 py-1.5 rounded-lg bg-[#009966] hover:bg-[#008055] text-white font-bold shadow-xs cursor-pointer"
            >
              <Check className="size-3.5" /> 화면에 적용
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

// ============================================================================
// 2. 전역 시트용 범용 소계 / 집계 오버레이 뷰 (모든 조회 테이블에서 즉시 동작)
// ============================================================================

export function SheetUniversalGroupOverlay({
  table,
  storageKey,
  config,
  onChangeConfig,
  onOpenConfig,
  onClose,
}: {
  table: HTMLTableElement;
  storageKey: string;
  config: SheetGroupConfig;
  onChangeConfig: (next: SheetGroupConfig) => void;
  onOpenConfig: () => void;
  onClose: () => void;
}) {
  const [dockRect, setDockRect] = useState<DOMRect | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [version, setVersion] = useState(0);

  // 원본 테이블의 스크롤 컨테이너 위치 추적
  useEffect(() => {
    const findHost = (tbl: HTMLTableElement): HTMLElement => {
      let cur = tbl.parentElement;
      for (let d = 0; d < 3 && cur && cur !== document.body; d++) {
        const st = window.getComputedStyle(cur);
        if (st.overflowY === "auto" || st.overflowY === "scroll" || st.overflow === "auto") {
          return cur;
        }
        cur = cur.parentElement;
      }
      return tbl.parentElement ?? tbl;
    };

    const updateRect = () => {
      if (!table.isConnected || table.offsetParent === null) {
        onClose();
        return;
      }
      const host = findHost(table);
      const r = host.getBoundingClientRect();
      if (r.width < 120 || r.height < 60) return;
      setDockRect(r);
    };

    updateRect();
    window.addEventListener("resize", updateRect);
    window.addEventListener("scroll", updateRect, true);

    const obs = new MutationObserver(() => setVersion((v) => v + 1));
    obs.observe(table, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-ds-row-filtered"] });

    return () => {
      window.removeEventListener("resize", updateRect);
      window.removeEventListener("scroll", updateRect, true);
      obs.disconnect();
    };
  }, [table, onClose]);

  const schema = useMemo(() => {
    void version;
    return extractTableSchemaForGrouping(table);
  }, [table, version]);

  const groupFields: SheetGroupFieldDef<ExtractedDomRow>[] = useMemo(
    () =>
      schema.columns.map((c) => ({
        id: c.id,
        label: c.label,
        getValue: (r) => r.cells[c.id] ?? "",
      })),
    [schema.columns]
  );

  const metricFields: SheetMetricFieldDef<ExtractedDomRow>[] = useMemo(
    () =>
      schema.columns
        .filter((c) => c.isNumeric)
        .map((c) => ({
          id: c.id,
          label: c.label,
          digits: 2,
          getValue: (r) => parseNumericCellValue(r.cells[c.id] ?? "") ?? 0,
        })),
    [schema.columns]
  );

  const grouped = useMemo(
    () => buildGroupedTree(schema.rows, groupFields, metricFields, config),
    [schema.rows, groupFields, metricFields, config]
  );

  const toggleNode = (key: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleCollapseAll = () => {
    const allKeys: string[] = [];
    const walk = (nodes: SheetGroupNode<ExtractedDomRow>[]) => {
      for (const n of nodes) {
        allKeys.push(n.key);
        walk(n.children);
      }
    };
    walk(grouped.nodes);
    setCollapsed(new Set(allKeys));
  };

  const handleExportCsv = () => {
    const esc = (v: string | number) =>
      `"${String(v ?? "").replace(/\r?\n/g, " ").replace(/"/g, '""')}"`;
    const lines: string[] = [];
    if (config.viewMode === "summary") {
      const headers = [
        ...config.groupByCols.map((id) => schema.columns.find((c) => c.id === id)?.label ?? id),
        "건수",
        ...(config.showSharePercent ? ["비중(%)"] : []),
        ...metricFields.map((m) => m.label),
      ];
      lines.push(headers.map(esc).join(","));
      const emit = (nodes: SheetGroupNode<ExtractedDomRow>[]) => {
        for (const n of nodes) {
          if (n.children.length === 0) {
            lines.push(
              [
                ...n.pathLabels,
                n.rowCount,
                ...(config.showSharePercent ? [`${n.sharePercent.toFixed(1)}%`] : []),
                ...metricFields.map((m) => Number((n.metrics[m.id]?.value ?? 0).toFixed(3))),
              ]
                .map(esc)
                .join(",")
            );
          } else {
            emit(n.children);
          }
        }
      };
      emit(grouped.nodes);
    } else {
      const headers = ["구분", ...schema.columns.map((c) => c.label)];
      lines.push(headers.map(esc).join(","));
      const emit = (nodes: SheetGroupNode<ExtractedDomRow>[]) => {
        for (const n of nodes) {
          if (n.children.length > 0) {
            emit(n.children);
          } else {
            for (const row of n.items) {
              lines.push(
                [n.pathLabels.join(" > "), ...schema.columns.map((c) => row.cells[c.id] ?? "")]
                  .map(esc)
                  .join(",")
              );
            }
          }
          lines.push(
            [
              `[소계] ${n.pathLabels.join(" > ")} (${n.rowCount}건)`,
              ...schema.columns.map((c) =>
                c.isNumeric ? Number((n.metrics[c.id]?.value ?? 0).toFixed(3)) : ""
              ),
            ]
              .map(esc)
              .join(",")
          );
        }
      };
      emit(grouped.nodes);
    }
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `DUKSAN_Group_${storageKey.replace(/[^a-zA-Z0-9_-]/g, "_").slice(-24)}_${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!dockRect || typeof document === "undefined") return null;

  const groupLabelList = config.groupByCols.map(
    (id) => schema.columns.find((c) => c.id === id)?.label ?? id
  );

  const renderSubtotalRows = (nodes: SheetGroupNode<ExtractedDomRow>[]): React.ReactNode[] => {
    const out: React.ReactNode[] = [];
    for (const node of nodes) {
      const isCollapsed = collapsed.has(node.key);
      const indentPx = node.depth * 16;

      // Group header row
      out.push(
        <tr
          key={`hdr-${node.key}`}
          onClick={() => toggleNode(node.key)}
          className={`cursor-pointer border-b border-slate-200 ${
            node.depth === 0 ? "bg-indigo-50/85 hover:bg-indigo-100/70" : "bg-slate-100/80 hover:bg-slate-200/60"
          }`}
        >
          <td
            colSpan={schema.columns.length + 1}
            className="py-1.5 px-2.5 font-bold text-slate-900"
            style={{ paddingLeft: `${10 + indentPx}px` }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5">
                {isCollapsed ? (
                  <ChevronRight className="size-3.5 text-indigo-600" />
                ) : (
                  <ChevronDown className="size-3.5 text-indigo-600" />
                )}
                <span className="text-[10px] px-1.5 py-0.2 rounded bg-white border border-indigo-200 text-indigo-700 font-semibold">
                  {node.fieldLabel}
                </span>
                <span className="text-slate-900">{node.label}</span>
                <span className="text-[10.5px] font-mono text-slate-500">({node.rowCount}건)</span>
                {config.showSharePercent && (
                  <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-800">
                    {node.sharePercent.toFixed(1)}%
                  </span>
                )}
              </span>
              <span className="inline-flex flex-wrap items-center gap-2 text-[10.5px] font-mono text-slate-700">
                {metricFields.slice(0, 4).map((mf) => (
                  <span key={mf.id} className="px-1.5 py-0.2 rounded bg-white/80 border border-slate-200">
                    {mf.label}:{" "}
                    <strong className="text-indigo-800">
                      {formatMetricNumber(node.metrics[mf.id]?.value ?? 0, mf.digits ?? 2)}
                    </strong>
                  </span>
                ))}
              </span>
            </div>
          </td>
        </tr>
      );

      if (!isCollapsed) {
        if (node.children.length > 0) {
          out.push(...renderSubtotalRows(node.children));
        } else {
          node.items.forEach((row, idx) => {
            out.push(
              <tr key={`row-${node.key}-${row.rowIndex}`} className="hover:bg-slate-50 border-b border-slate-100">
                <td className="px-2 py-1 text-center font-mono text-[10.5px] text-slate-400 bg-slate-50/70 border-r border-slate-200">
                  {idx + 1}
                </td>
                {schema.columns.map((c) => (
                  <td
                    key={c.id}
                    className={`px-2 py-1 border-r border-slate-100 truncate max-w-[220px] ${
                      c.isNumeric ? "text-right font-mono text-slate-800" : "text-slate-700"
                    }`}
                    title={row.cells[c.id] ?? ""}
                  >
                    {row.cells[c.id] || "-"}
                  </td>
                ))}
              </tr>
            );
          });
        }
      }

      // Subtotal footer row for this group
      out.push(
        <tr
          key={`sub-${node.key}`}
          className={`border-b border-slate-300 font-bold ${
            node.depth === 0 ? "bg-amber-50/85 text-amber-950" : "bg-slate-100/90 text-slate-800"
          }`}
        >
          <td className="px-2 py-1 text-center font-mono text-[10px] border-r border-slate-200">
            소계
          </td>
          {schema.columns.map((c, cIdx) => {
            if (cIdx === 0) {
              return (
                <td
                  key={c.id}
                  className="px-2 py-1 border-r border-slate-200 whitespace-nowrap"
                  style={{ paddingLeft: `${8 + indentPx}px` }}
                >
                  [{node.label}] 소계 ({node.rowCount}건
                  {config.showSharePercent ? ` · ${node.sharePercent.toFixed(1)}%` : ""})
                </td>
              );
            }
            if (c.isNumeric) {
              return (
                <td key={c.id} className="px-2 py-1 text-right font-mono border-r border-slate-200">
                  {formatMetricNumber(node.metrics[c.id]?.value ?? 0, 2)}
                </td>
              );
            }
            return <td key={c.id} className="px-2 py-1 border-r border-slate-200" />;
          })}
        </tr>
      );
    }
    return out;
  };

  const renderSummaryRows = (nodes: SheetGroupNode<ExtractedDomRow>[]): React.ReactNode[] => {
    const out: React.ReactNode[] = [];
    for (const node of nodes) {
      const hasChildren = node.children.length > 0;
      const isCollapsed = collapsed.has(node.key);
      out.push(
        <tr
          key={`sum-${node.key}`}
          onClick={() => hasChildren && toggleNode(node.key)}
          className={`border-b border-slate-200 ${
            hasChildren
              ? "bg-indigo-50/60 font-bold cursor-pointer hover:bg-indigo-100/60"
              : "bg-white hover:bg-slate-50"
          }`}
        >
          <td
            className="px-2.5 py-1.5 border-r border-slate-200 font-semibold text-slate-900 whitespace-nowrap"
            style={{ paddingLeft: `${10 + node.depth * 18}px` }}
          >
            <span className="inline-flex items-center gap-1.5">
              {hasChildren &&
                (isCollapsed ? (
                  <ChevronRight className="size-3.5 text-indigo-600" />
                ) : (
                  <ChevronDown className="size-3.5 text-indigo-600" />
                ))}
              <span>{node.label}</span>
            </span>
          </td>
          <td className="px-2 py-1.5 text-right font-mono text-slate-700 border-r border-slate-200">
            {node.rowCount.toLocaleString()}건
          </td>
          {config.showSharePercent && (
            <td className="px-2 py-1.5 border-r border-slate-200 w-28">
              <div className="flex items-center gap-1.5">
                <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full bg-[#009966] rounded-full"
                    style={{ width: `${Math.min(100, Math.max(2, node.sharePercent))}%` }}
                  />
                </div>
                <span className="font-mono text-[10.5px] text-slate-700 w-10 text-right">
                  {node.sharePercent.toFixed(1)}%
                </span>
              </div>
            </td>
          )}
          {metricFields.map((mf) => (
            <td
              key={mf.id}
              className="px-2.5 py-1.5 text-right font-mono font-semibold text-slate-900 border-r border-slate-100"
            >
              {formatMetricNumber(node.metrics[mf.id]?.value ?? 0, mf.digits ?? 2)}
            </td>
          ))}
        </tr>
      );
      if (hasChildren && !isCollapsed) {
        out.push(...renderSummaryRows(node.children));
      }
    }
    return out;
  };

  return createPortal(
    <div
      data-ds-sheet-portal="true"
      style={{
        position: "fixed",
        top: `${Math.max(8, dockRect.top)}px`,
        left: `${Math.max(8, dockRect.left)}px`,
        width: `${Math.min(window.innerWidth - 16, dockRect.width)}px`,
        height: `${Math.max(220, Math.min(window.innerHeight - 16, dockRect.height))}px`,
        zIndex: 9985,
      }}
      className="bg-white rounded-xl border-2 border-[#009966] shadow-2xl flex flex-col overflow-hidden text-xs"
    >
      {/* Top Bar */}
      <div className="px-3 py-1.5 bg-emerald-50 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#009966] text-white font-bold text-[11px]">
            <Layers className="size-3" />
            {config.viewMode === "summary" ? "그룹 집계 요약" : "상세 + 그룹 소계"}
          </span>
          <span className="font-bold text-emerald-950 text-[11.5px]">
            기준: {groupLabelList.join(" → ")}
          </span>
          <span className="text-[11px] text-emerald-700 font-mono">
            (그룹 {grouped.nodes.length}개 · 전체 {grouped.grandTotal.rowCount.toLocaleString()}건)
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="inline-flex rounded-md border border-emerald-300 bg-white p-0.5 text-[10.5px] font-bold">
            <button
              type="button"
              onClick={() => onChangeConfig({ ...config, viewMode: "subtotal" })}
              className={`px-2 py-0.5 rounded cursor-pointer ${
                config.viewMode === "subtotal"
                  ? "bg-[#009966] text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              상세+소계
            </button>
            <button
              type="button"
              onClick={() => onChangeConfig({ ...config, viewMode: "summary" })}
              className={`px-2 py-0.5 rounded cursor-pointer ${
                config.viewMode === "summary"
                  ? "bg-[#009966] text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              집계요약
            </button>
          </div>
          <button
            type="button"
            onClick={() => setCollapsed(new Set())}
            className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[10.5px] font-semibold cursor-pointer"
          >
            모두펼침
          </button>
          <button
            type="button"
            onClick={handleCollapseAll}
            className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[10.5px] font-semibold cursor-pointer"
          >
            모두접기
          </button>
          <button
            type="button"
            onClick={onOpenConfig}
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[10.5px] font-bold cursor-pointer"
          >
            <SlidersHorizontal className="size-3" /> 설정변경
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-emerald-300 bg-white hover:bg-emerald-100 text-emerald-800 text-[10.5px] font-bold cursor-pointer"
          >
            <Download className="size-3" /> CSV
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 text-white text-[10.5px] font-bold cursor-pointer"
          >
            <X className="size-3" /> 기본 보기
          </button>
        </div>
      </div>

      {/* Table Body */}
      <div className="flex-1 min-h-0 overflow-auto">
        {config.viewMode === "summary" ? (
          <table data-sheet-disable="true" className="w-full border-collapse text-left text-[11.5px]">
            <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-300 text-slate-700 font-bold">
              <tr>
                <th className="px-2.5 py-2 border-r border-slate-200">
                  그룹 ({groupLabelList.join(" → ")})
                </th>
                <th className="px-2 py-2 text-right border-r border-slate-200 w-20">건수</th>
                {config.showSharePercent && (
                  <th className="px-2 py-2 text-center border-r border-slate-200 w-28">비중</th>
                )}
                {metricFields.map((mf) => (
                  <th key={mf.id} className="px-2.5 py-2 text-right border-r border-slate-200 whitespace-nowrap">
                    {mf.label} ({AGG_OP_LABELS[config.aggOps[mf.id] ?? mf.defaultOp ?? "sum"]})
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>{renderSummaryRows(grouped.nodes)}</tbody>
            {config.showGrandTotal && (
              <tfoot className="sticky bottom-0 z-10 bg-slate-900 text-white font-extrabold">
                <tr>
                  <td className="px-2.5 py-2 border-r border-slate-700">총합계 (TOTAL)</td>
                  <td className="px-2 py-2 text-right font-mono border-r border-slate-700">
                    {grouped.grandTotal.rowCount.toLocaleString()}건
                  </td>
                  {config.showSharePercent && (
                    <td className="px-2 py-2 text-right font-mono border-r border-slate-700">
                      100.0%
                    </td>
                  )}
                  {metricFields.map((mf) => (
                    <td key={mf.id} className="px-2.5 py-2 text-right font-mono border-r border-slate-700">
                      {formatMetricNumber(grouped.grandTotal.metrics[mf.id]?.value ?? 0, mf.digits ?? 2)}
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        ) : (
          <table data-sheet-disable="true" className="w-full border-collapse text-left text-[11px]">
            <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-300 text-slate-700 font-bold">
              <tr>
                <th className="w-10 px-2 py-1.5 text-center border-r border-slate-200">순번</th>
                {schema.columns.map((c) => (
                  <th
                    key={c.id}
                    className={`px-2 py-1.5 border-r border-slate-200 whitespace-nowrap ${
                      c.isNumeric ? "text-right" : ""
                    }`}
                  >
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>{renderSubtotalRows(grouped.nodes)}</tbody>
            {config.showGrandTotal && (
              <tfoot className="sticky bottom-0 z-10 bg-slate-900 text-white font-extrabold">
                <tr>
                  <td className="px-2 py-2 text-center border-r border-slate-700">계</td>
                  {schema.columns.map((c, cIdx) => (
                    <td
                      key={c.id}
                      className={`px-2 py-2 border-r border-slate-700 whitespace-nowrap ${
                        c.isNumeric ? "text-right font-mono" : ""
                      }`}
                    >
                      {cIdx === 0
                        ? `총합계 (TOTAL · ${grouped.grandTotal.rowCount.toLocaleString()}건)`
                        : c.isNumeric
                        ? formatMetricNumber(grouped.grandTotal.metrics[c.id]?.value ?? 0, 2)
                        : ""}
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        )}
      </div>
    </div>,
    document.body
  );
}

