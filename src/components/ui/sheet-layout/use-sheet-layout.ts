"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SHEET_AUDIT_COL_ID_SET } from "./audit-columns";

export type SheetColumnDef = {
  id: string;
  label: string;
  defaultWidth: number;
  minWidth?: number;
  defaultVisible?: boolean;
  align?: "left" | "center" | "right";
  required?: boolean;
};

type PersistedSheetLayout = {
  order: string[];
  widths: Record<string, number>;
  hidden: string[];
  rowHeight: number;
};

const DEFAULT_STORAGE_PREFIX = "duksanbi_sheet_grid_v1:";

export const SHEET_ROW_HEIGHT_PRESETS = [
  { label: "좁게", value: 28 },
  { label: "보통", value: 36 },
  { label: "넓게", value: 48 },
  { label: "여유", value: 64 },
] as const;

export function useSheetLayout(
  storageKey: string,
  columns: SheetColumnDef[],
  defaultRowHeight = 36,
  storagePrefix = DEFAULT_STORAGE_PREFIX
) {
  const defaultOrder = useMemo(() => columns.map((c) => c.id), [columns]);
  const defaultWidths = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of columns) map[c.id] = c.defaultWidth;
    return map;
  }, [columns]);
  const defaultHidden = useMemo(
    () => columns.filter((c) => c.defaultVisible === false).map((c) => c.id),
    [columns]
  );

  const [order, setOrder] = useState<string[]>(defaultOrder);
  const [widths, setWidths] = useState<Record<string, number>>(defaultWidths);
  const [hidden, setHidden] = useState<string[]>(defaultHidden);
  const [rowHeight, setRowHeightState] = useState<number>(defaultRowHeight);
  const [hydratedKey, setHydratedKey] = useState<string>("");

  // Drag-and-drop state
  const [draggingColId, setDraggingColId] = useState<string | null>(null);
  const [dragOverColId, setDragOverColId] = useState<string | null>(null);

  const colMap = useMemo(() => {
    const m = new Map<string, SheetColumnDef>();
    for (const c of columns) m.set(c.id, c);
    return m;
  }, [columns]);

  const fullKey = `${storagePrefix}${storageKey}`;

  // Load saved layout when storageKey or column definitions change
  useEffect(() => {
    const validIds = new Set(defaultOrder);
    let nextOrder = [...defaultOrder];
    let nextWidths = { ...defaultWidths };
    let nextHidden = [...defaultHidden];
    let nextRowHeight = defaultRowHeight;

    try {
      const raw = localStorage.getItem(fullKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedSheetLayout>;
        const knownSavedIds = new Set<string>();
        if (Array.isArray(parsed.order)) {
          const kept = parsed.order.filter((id) => validIds.has(id));
          kept.forEach((id) => knownSavedIds.add(id));
          const missing = defaultOrder.filter((id) => !kept.includes(id));
          nextOrder = [...kept, ...missing];
        }
        if (parsed.widths && typeof parsed.widths === "object") {
          for (const [k, v] of Object.entries(parsed.widths)) {
            if (validIds.has(k) && typeof v === "number" && Number.isFinite(v)) {
              const minW = colMap.get(k)?.minWidth ?? 48;
              nextWidths[k] = Math.max(minW, Math.min(1200, Math.round(v)));
            }
          }
        }
        if (Array.isArray(parsed.hidden)) {
          const filtered = parsed.hidden.filter((id) => validIds.has(id));
          // 기존에 저장된 레이아웃에 없던 신규 defaultVisible:false 컬럼(예: 4개 감사 컬럼)은 기본 숨김 유지
          const newlyAddedDefaultHidden = defaultHidden.filter(
            (id) => knownSavedIds.size > 0 && !knownSavedIds.has(id) && !filtered.includes(id)
          );
          const mergedHidden = [...filtered, ...newlyAddedDefaultHidden];
          if (mergedHidden.length < defaultOrder.length) {
            nextHidden = mergedHidden;
          }
        }
        if (typeof parsed.rowHeight === "number" && parsed.rowHeight >= 22 && parsed.rowHeight <= 120) {
          nextRowHeight = Math.round(parsed.rowHeight);
        }
      }
    } catch {}

    setOrder(nextOrder);
    setWidths(nextWidths);
    setHidden(nextHidden);
    setRowHeightState(nextRowHeight);
    setHydratedKey(fullKey);
  }, [fullKey, defaultOrder, defaultWidths, defaultHidden, defaultRowHeight, colMap]);

  // Persist to localStorage whenever layout changes after hydration
  useEffect(() => {
    if (hydratedKey !== fullKey) return;
    try {
      const payload: PersistedSheetLayout = { order, widths, hidden, rowHeight };
      localStorage.setItem(fullKey, JSON.stringify(payload));
    } catch {}
  }, [hydratedKey, fullKey, order, widths, hidden, rowHeight]);

  const hiddenSet = useMemo(() => new Set(hidden), [hidden]);

  const allOrderedColumns = useMemo(() => {
    const result: SheetColumnDef[] = [];
    for (const id of order) {
      const col = colMap.get(id);
      if (col) result.push(col);
    }
    for (const c of columns) {
      if (!order.includes(c.id)) result.push(c);
    }
    return result;
  }, [order, colMap, columns]);

  const visibleColumns = useMemo(
    () => allOrderedColumns.filter((c) => !hiddenSet.has(c.id)),
    [allOrderedColumns, hiddenSet]
  );

  const setRowHeight = useCallback((val: number) => {
    setRowHeightState(Math.max(22, Math.min(120, Math.round(val))));
  }, []);

  const toggleColumnVisible = useCallback(
    (colId: string) => {
      setHidden((prev) => {
        if (prev.includes(colId)) {
          return prev.filter((id) => id !== colId);
        }
        if (prev.length >= columns.length - 1) return prev;
        return [...prev, colId];
      });
    },
    [columns.length]
  );

  const showAllColumns = useCallback(() => {
    setHidden([]);
  }, []);

  const auditColIds = useMemo(
    () => columns.filter((c) => SHEET_AUDIT_COL_ID_SET.has(c.id)).map((c) => c.id),
    [columns]
  );

  const hasAuditColumns = auditColIds.length > 0;

  const allAuditColumnsVisible = useMemo(
    () => hasAuditColumns && auditColIds.every((id) => !hiddenSet.has(id)),
    [hasAuditColumns, auditColIds, hiddenSet]
  );

  const toggleAuditColumns = useCallback(() => {
    if (auditColIds.length === 0) return;
    setHidden((prev) => {
      const allVisibleNow = auditColIds.every((id) => !prev.includes(id));
      if (allVisibleNow) {
        const next = Array.from(new Set([...prev, ...auditColIds]));
        return next.length < columns.length ? next : prev;
      }
      return prev.filter((id) => !SHEET_AUDIT_COL_ID_SET.has(id));
    });
  }, [auditColIds, columns.length]);

  const moveColumn = useCallback((fromId: string, toId: string) => {
    if (!fromId || !toId || fromId === toId) return;
    setOrder((prev) => {
      const fromIdx = prev.indexOf(fromId);
      const toIdx = prev.indexOf(toId);
      if (fromIdx === -1 || toIdx === -1) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  }, []);

  const stepColumn = useCallback((colId: string, dir: -1 | 1) => {
    setOrder((prev) => {
      const idx = prev.indexOf(colId);
      const target = idx + dir;
      if (idx === -1 || target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  }, []);

  const resetColumnWidth = useCallback(
    (colId: string) => {
      const def = colMap.get(colId);
      if (!def) return;
      setWidths((prev) => ({ ...prev, [colId]: def.defaultWidth }));
    },
    [colMap]
  );

  const resetLayout = useCallback(() => {
    setOrder(defaultOrder);
    setWidths(defaultWidths);
    setHidden(defaultHidden);
    setRowHeightState(defaultRowHeight);
    try {
      localStorage.removeItem(fullKey);
    } catch {}
  }, [defaultOrder, defaultWidths, defaultHidden, defaultRowHeight, fullKey]);

  const widthsRef = useRef(widths);
  widthsRef.current = widths;

  const startColumnResize = useCallback(
    (colId: string, e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const startX = e.clientX;
      const startW = widthsRef.current[colId] ?? colMap.get(colId)?.defaultWidth ?? 120;
      const minW = colMap.get(colId)?.minWidth ?? 48;

      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";

      const onMove = (ev: MouseEvent) => {
        const delta = ev.clientX - startX;
        const nextW = Math.max(minW, Math.min(1200, Math.round(startW + delta)));
        setWidths((prev) => (prev[colId] === nextW ? prev : { ...prev, [colId]: nextW }));
      };

      const onUp = () => {
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
      };

      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    },
    [colMap]
  );

  const rowHeightRef = useRef(rowHeight);
  rowHeightRef.current = rowHeight;

  const startRowResize = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const startY = e.clientY;
    const startH = rowHeightRef.current;

    document.body.style.cursor = "row-resize";
    document.body.style.userSelect = "none";

    const onMove = (ev: MouseEvent) => {
      const delta = ev.clientY - startY;
      const nextH = Math.max(22, Math.min(120, Math.round(startH + delta)));
      setRowHeightState(nextH);
    };

    const onUp = () => {
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }, []);

  const isCustomized = useMemo(() => {
    if (rowHeight !== defaultRowHeight) return true;
    if (hidden.length !== defaultHidden.length || hidden.some((id) => !defaultHidden.includes(id))) {
      return true;
    }
    if (order.length !== defaultOrder.length || order.some((id, idx) => id !== defaultOrder[idx])) {
      return true;
    }
    for (const c of columns) {
      if ((widths[c.id] ?? c.defaultWidth) !== c.defaultWidth) return true;
    }
    return false;
  }, [rowHeight, defaultRowHeight, hidden, defaultHidden, order, defaultOrder, columns, widths]);

  const totalVisibleWidth = useMemo(
    () =>
      visibleColumns.reduce(
        (sum, c) => sum + (widths[c.id] ?? c.defaultWidth),
        0
      ),
    [visibleColumns, widths]
  );

  return {
    allOrderedColumns,
    visibleColumns,
    widths,
    hiddenSet,
    rowHeight,
    setRowHeight,
    toggleColumnVisible,
    showAllColumns,
    hasAuditColumns,
    allAuditColumnsVisible,
    toggleAuditColumns,
    moveColumn,
    stepColumn,
    resetColumnWidth,
    resetLayout,
    startColumnResize,
    startRowResize,
    draggingColId,
    setDraggingColId,
    dragOverColId,
    setDragOverColId,
    isCustomized,
    totalVisibleWidth,
  };
}

export type SheetLayoutApi = ReturnType<typeof useSheetLayout>;
