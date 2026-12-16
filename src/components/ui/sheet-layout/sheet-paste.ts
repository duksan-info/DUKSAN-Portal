"use client";

import { useEffect, type RefObject } from "react";

export const SHEET_ADD_ROW_EVENT = "duksan-sheet-add-row";

/**
 * Excel / Google Sheets / TSV 클립보드 텍스트를 2차원 셀 배열로 파싱합니다.
 * - 따옴표("...") 내부의 줄바꿈(\n) 및 이스케이프 따옴표("")를 정확히 보존합니다.
 * - 탭(\t)으로 열을 분리하며, 마지막의 빈 줄은 자동 제거합니다.
 */
export function parseExcelClipboardText(rawText: string): string[][] {
  if (!rawText) return [];
  const text = rawText.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"' && cell.length === 0) {
      inQuotes = true;
      continue;
    }

    if (ch === "\t") {
      row.push(cell.trim());
      cell = "";
      continue;
    }

    if (ch === "\n") {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = "";
      continue;
    }

    cell += ch;
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    rows.push(row);
  }

  // 완전히 비어있는 앞/뒤 행 제거
  while (rows.length > 0 && rows[rows.length - 1].every((c) => c === "")) {
    rows.pop();
  }
  while (rows.length > 0 && rows[0].every((c) => c === "")) {
    rows.shift();
  }

  return rows;
}

/**
 * 클립보드 붙여넣기 텍스트가 다중 셀(탭 포함) 또는 다중 행(줄바꿈 포함)인지 판별합니다.
 * 일반 단일 셀 텍스트 붙여넣기는 브라우저 기본 동작에 맡기고, 엑셀 블록 복사일 때만 시트 다중 붙여넣기를 실행합니다.
 */
export function isMultiCellExcelPaste(rawText: string): boolean {
  if (!rawText) return false;
  const trimmed = rawText.replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/\n+$/, "");
  return trimmed.includes("\t") || trimmed.includes("\n");
}

/**
 * 첫 번째 붙여넣기 행이 시트 헤더명(예: "코드", "품명" 등)과 일치하면 헤더 행을 자동 제외합니다.
 */
export function stripMatchingHeaderRow(
  rows: string[][],
  columnLabels: string[]
): { rows: string[][]; skippedHeader: boolean } {
  if (rows.length <= 1 || columnLabels.length === 0) {
    return { rows, skippedHeader: false };
  }
  const normalizedLabels = new Set(
    columnLabels.map((l) => l.replace(/\s+/g, "").toLowerCase()).filter(Boolean)
  );
  const firstRow = rows[0];
  let matched = 0;
  let nonEmpty = 0;
  for (const cell of firstRow) {
    const norm = cell.replace(/\s+/g, "").toLowerCase();
    if (!norm) continue;
    nonEmpty++;
    if (normalizedLabels.has(norm)) matched++;
  }
  if (nonEmpty >= 2 && matched >= Math.ceil(nonEmpty * 0.6)) {
    return { rows: rows.slice(1), skippedHeader: true };
  }
  return { rows, skippedHeader: false };
}

/**
 * 엑셀 숫자 문자열("1,250,000", "₩45,000", "12.5%")을 안전하게 숫자로 변환합니다.
 */
export function parseExcelNumber(value: string, fallback = 0): number {
  const cleaned = String(value ?? "")
    .replace(/[₩$€¥,\s%]/g, "")
    .trim();
  if (!cleaned) return fallback;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * 엑셀 불리언 문자열("Y", "사용", "TRUE", "1", "O", "N", "미사용", "FALSE", "0", "X")을 불리언으로 변환합니다.
 */
export function parseExcelBoolean(value: string, fallback = true): boolean {
  const norm = String(value ?? "").trim().toLowerCase();
  if (!norm) return fallback;
  if (["y", "yes", "true", "1", "o", "사용", "활성", "표시", "노출", "예"].includes(norm)) {
    return true;
  }
  if (["n", "no", "false", "0", "x", "미사용", "비활성", "숨김", "아니오"].includes(norm)) {
    return false;
  }
  return fallback;
}

/**
 * 전역 시트 강화기의 좌상단 톱니바퀴(⚙) 메뉴에서 [행추가] 클릭 시 전달되는
 * CustomEvent를 해당 React 테이블 컴포넌트가 수신할 수 있게 연결하는 훅입니다.
 */
export function useSheetAddRowEvent(
  tableRef: RefObject<HTMLTableElement | null>,
  onAddRow: () => void,
  enabled = true
) {
  useEffect(() => {
    const tbl = tableRef.current;
    if (!tbl || !enabled) return;
    const handler = () => {
      onAddRow();
    };
    tbl.addEventListener(SHEET_ADD_ROW_EVENT, handler);
    return () => {
      tbl.removeEventListener(SHEET_ADD_ROW_EVENT, handler);
    };
  }, [tableRef, onAddRow, enabled]);
}

