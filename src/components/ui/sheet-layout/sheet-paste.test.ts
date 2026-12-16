import { describe, it, expect } from "vitest";
import {
  parseExcelClipboardText,
  isMultiCellExcelPaste,
  stripMatchingHeaderRow,
  parseExcelNumber,
  parseExcelBoolean,
} from "./sheet-paste";

describe("sheet-paste Excel multi-row clipboard helpers", () => {
  it("parses multi-row tab-separated Excel blocks and strips trailing empty lines", () => {
    const raw = "A001\t품목1\t1,500\r\nA002\t품목2\t2,300\r\n\r\n";
    expect(parseExcelClipboardText(raw)).toEqual([
      ["A001", "품목1", "1,500"],
      ["A002", "품목2", "2,300"],
    ]);
  });

  it("preserves embedded newlines and escaped quotes inside quoted Excel cells", () => {
    const raw = 'ID-1\t"첫째줄\n둘째줄"\t"인용 ""테스트"""\nID-2\t일반셀\t값';
    expect(parseExcelClipboardText(raw)).toEqual([
      ["ID-1", "첫째줄\n둘째줄", '인용 "테스트"'],
      ["ID-2", "일반셀", "값"],
    ]);
  });

  it("distinguishes single-cell text paste from multi-cell/multi-row Excel blocks", () => {
    expect(isMultiCellExcelPaste("단일값")).toBe(false);
    expect(isMultiCellExcelPaste("단일값\r\n")).toBe(false);
    expect(isMultiCellExcelPaste("셀1\t셀2")).toBe(true);
    expect(isMultiCellExcelPaste("행1\r\n행2")).toBe(true);
  });

  it("auto-strips header row when pasted first row matches sheet column labels", () => {
    const rows = [
      ["품목코드", "품목명", "단위"],
      ["M001", "아세톤", "KG"],
      ["M002", "에탄올", "KG"],
    ];
    const res = stripMatchingHeaderRow(rows, ["품목코드", "품목명", "단위"]);
    expect(res.skippedHeader).toBe(true);
    expect(res.rows).toEqual([
      ["M001", "아세톤", "KG"],
      ["M002", "에탄올", "KG"],
    ]);

    const noHeader = stripMatchingHeaderRow(
      [
        ["M001", "아세톤", "KG"],
        ["M002", "에탄올", "KG"],
      ],
      ["품목코드", "품목명", "단위"]
    );
    expect(noHeader.skippedHeader).toBe(false);
    expect(noHeader.rows).toHaveLength(2);
  });

  it("parses formatted Excel numbers and booleans safely", () => {
    expect(parseExcelNumber("₩1,250,000")).toBe(1250000);
    expect(parseExcelNumber("12.5%")).toBe(12.5);
    expect(parseExcelNumber("invalid", 99)).toBe(99);

    expect(parseExcelBoolean("사용")).toBe(true);
    expect(parseExcelBoolean("Y")).toBe(true);
    expect(parseExcelBoolean("미사용")).toBe(false);
    expect(parseExcelBoolean("N")).toBe(false);
    expect(parseExcelBoolean("", true)).toBe(true);
  });
});

