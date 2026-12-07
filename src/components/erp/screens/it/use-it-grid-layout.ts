"use client";

import {
  useSheetLayout,
  SHEET_ROW_HEIGHT_PRESETS,
  type SheetColumnDef,
  type SheetLayoutApi,
} from "@/components/ui/sheet-layout";

export type ItGridColumnDef = SheetColumnDef;
export type ItGridLayoutApi = SheetLayoutApi;
export const ROW_HEIGHT_PRESETS = SHEET_ROW_HEIGHT_PRESETS;

export function useItGridLayout(
  storageKey: string,
  columns: ItGridColumnDef[],
  defaultRowHeight = 36
) {
  return useSheetLayout(storageKey, columns, defaultRowHeight, "duksanbi_it_grid_v1:");
}
