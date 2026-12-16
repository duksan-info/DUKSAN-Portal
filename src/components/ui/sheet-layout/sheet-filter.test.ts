import { describe, expect, it } from "vitest";
import {
  EMPTY_VALUE_TOKEN,
  collectUniqueValues,
  compareSheetValues,
  countActiveFilters,
  describeColumnRule,
  getNextSortState,
  matchesColumnRule,
  parseNumericLike,
} from "./sheet-filter";
import { matchesSearchText } from "./sheet-search-bar";

describe("sheet-filter & sort engine", () => {
  it("matches text operators accurately", () => {
    expect(matchesColumnRule("덕산약품공업", { operator: "contains", query: "약품", selectedValues: null })).toBe(true);
    expect(matchesColumnRule("덕산약품공업", { operator: "not_contains", query: "약품", selectedValues: null })).toBe(false);
    expect(matchesColumnRule("FIN", { operator: "equals", query: "fin", selectedValues: null })).toBe(true);
    expect(matchesColumnRule("192.168.101.24", { operator: "starts_with", query: "192.168.101", selectedValues: null })).toBe(true);
    expect(matchesColumnRule("-", { operator: "empty", query: "", selectedValues: null })).toBe(true);
    expect(matchesColumnRule("", { operator: "not_empty", query: "", selectedValues: null })).toBe(false);
  });

  it("matches numeric comparisons with commas and currency symbols", () => {
    expect(parseNumericLike("₩1,250,000원")).toBe(1250000);
    expect(matchesColumnRule("1,250,000원", { operator: "gte", query: "1000000", selectedValues: null })).toBe(true);
    expect(matchesColumnRule("850,000", { operator: "gte", query: "1,000,000", selectedValues: null })).toBe(false);
    expect(matchesColumnRule("12.5%", { operator: "lte", query: "15", selectedValues: null })).toBe(true);
  });

  it("collects unique values with counts and filters by selectedValues", () => {
    const uniques = collectUniqueValues(["확인완료", "미확인", "확인완료", "-", ""]);
    expect(uniques).toEqual([
      { token: "미확인", label: "미확인", count: 1 },
      { token: "확인완료", label: "확인완료", count: 2 },
      { token: EMPTY_VALUE_TOKEN, label: "(비어 있음)", count: 2 },
    ]);

    const rule = { operator: "contains" as const, query: "", selectedValues: ["확인완료", EMPTY_VALUE_TOKEN] };
    expect(matchesColumnRule("확인완료", rule)).toBe(true);
    expect(matchesColumnRule("-", rule)).toBe(true);
    expect(matchesColumnRule("미확인", rule)).toBe(false);
    expect(describeColumnRule(rule)).toBe("2개 선택");
  });

  it("counts active filters including quickSearch and column rules", () => {
    expect(
      countActiveFilters({
        quickSearch: "안산",
        columns: {
          status: { operator: "equals", query: "사용중", selectedValues: null },
          unused: { operator: "contains", query: "", selectedValues: null },
        },
      })
    ).toBe(2);
  });

  it("sorts IPv4, numbers/currency, dates, Korean/natural IDs, and keeps empty values last", () => {
    const ips = ["192.168.101.100", "192.168.101.2", "", "192.168.101.10"];
    expect([...ips].sort((a, b) => compareSheetValues(a, b, "asc"))).toEqual([
      "192.168.101.2",
      "192.168.101.10",
      "192.168.101.100",
      "",
    ]);
    expect([...ips].sort((a, b) => compareSheetValues(a, b, "desc"))).toEqual([
      "192.168.101.100",
      "192.168.101.10",
      "192.168.101.2",
      "",
    ]);

    const amounts = ["253,775", "1,023", "-", "28,536,285"];
    expect([...amounts].sort((a, b) => compareSheetValues(a, b, "asc"))).toEqual([
      "1,023",
      "253,775",
      "28,536,285",
      "-",
    ]);

    const dates = ["2026-12-16 09:00:00", "2026-05-12 14:30:00", "2026-12-16 15:10:00"];
    expect([...dates].sort((a, b) => compareSheetValues(a, b, "desc"))).toEqual([
      "2026-12-16 15:10:00",
      "2026-12-16 09:00:00",
      "2026-05-12 14:30:00",
    ]);

    const docs = ["DOC-10", "DOC-2", "DOC-1"];
    expect([...docs].sort((a, b) => compareSheetValues(a, b, "asc"))).toEqual([
      "DOC-1",
      "DOC-2",
      "DOC-10",
    ]);
  });

  it("cycles sort state asc -> desc -> null", () => {
    const s1 = getNextSortState(null, "colA");
    expect(s1).toEqual({ colId: "colA", direction: "asc" });
    const s2 = getNextSortState(s1, "colA");
    expect(s2).toEqual({ colId: "colA", direction: "desc" });
    const s3 = getNextSortState(s2, "colA");
    expect(s3).toBeNull();
    const s4 = getNextSortState(s1, "colB");
    expect(s4).toEqual({ colId: "colB", direction: "asc" });
  });

  it("matches sheet search text with exactMatch and caseSensitive options", () => {
    expect(matchesSearchText("Advancion(구:Angus)", "angus", { caseSensitive: false, exactMatch: false })).toBe(true);
    expect(matchesSearchText("Advancion(구:Angus)", "angus", { caseSensitive: true, exactMatch: false })).toBe(false);
    expect(matchesSearchText("101", "10", { caseSensitive: false, exactMatch: true })).toBe(false);
    expect(matchesSearchText("10", "10", { caseSensitive: false, exactMatch: true })).toBe(true);
    expect(matchesSearchText("-", "-", { caseSensitive: false, exactMatch: false })).toBe(false);
  });
});
