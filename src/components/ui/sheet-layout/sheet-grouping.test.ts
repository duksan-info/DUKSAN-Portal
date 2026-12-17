import { describe, it, expect } from "vitest";
import {
  buildGroupedTree,
  parseNumericCellValue,
  type SheetGroupFieldDef,
  type SheetMetricFieldDef,
  type SheetGroupConfig,
} from "./sheet-grouping";

type SampleWorkRow = {
  dept: string;
  wc: string;
  okQty: number;
  workHour: number;
  procHour: number;
};

const SAMPLE_ROWS: SampleWorkRow[] = [
  { dept: "안산생산", wc: "1공장 A동", okQty: 100, workHour: 10, procHour: 20 },
  { dept: "안산생산", wc: "1공장 A동", okQty: 200, workHour: 5, procHour: 15 },
  { dept: "안산생산", wc: "2공장 D동", okQty: 50, workHour: 8, procHour: 25 },
  { dept: "진천생산", wc: "진천 1라인", okQty: 400, workHour: 20, procHour: 40 },
];

const GROUP_FIELDS: SheetGroupFieldDef<SampleWorkRow>[] = [
  { id: "dept", label: "부서", getValue: (r) => r.dept },
  { id: "wc", label: "워크센터", getValue: (r) => r.wc },
];

const METRIC_FIELDS: SheetMetricFieldDef<SampleWorkRow>[] = [
  { id: "okQty", label: "양품수량", getValue: (r) => r.okQty },
  { id: "workHour", label: "작업시간", getValue: (r) => r.workHour },
  { id: "procHour", label: "투입공수", isPrimaryShare: true, getValue: (r) => r.procHour },
];

describe("sheet-grouping engine", () => {
  it("computes single-level department subtotals, grand totals, and share percentages", () => {
    const config: SheetGroupConfig = {
      viewMode: "summary",
      groupByCols: ["dept"],
      aggOps: {},
      showGrandTotal: true,
      showSharePercent: true,
      sortBy: "procHour",
      sortDir: "desc",
    };

    const res = buildGroupedTree(SAMPLE_ROWS, GROUP_FIELDS, METRIC_FIELDS, config);
    expect(res.grandTotal.rowCount).toBe(4);
    expect(res.grandTotal.metrics.procHour.sum).toBe(100);
    expect(res.grandTotal.metrics.workHour.sum).toBe(43);

    expect(res.nodes).toHaveLength(2);
    expect(res.nodes[0].label).toBe("안산생산");
    expect(res.nodes[0].rowCount).toBe(3);
    expect(res.nodes[0].metrics.procHour.sum).toBe(60);
    expect(res.nodes[0].sharePercent).toBeCloseTo(60, 5);

    expect(res.nodes[1].label).toBe("진천생산");
    expect(res.nodes[1].metrics.procHour.sum).toBe(40);
    expect(res.nodes[1].sharePercent).toBeCloseTo(40, 5);
  });

  it("computes 2-level hierarchy (부서 -> 워크센터) with custom avg/max aggregation ops", () => {
    const config: SheetGroupConfig = {
      viewMode: "subtotal",
      groupByCols: ["dept", "wc"],
      aggOps: { workHour: "avg", procHour: "sum" },
      showGrandTotal: true,
      showSharePercent: true,
      sortBy: "procHour",
      sortDir: "desc",
    };

    const res = buildGroupedTree(SAMPLE_ROWS, GROUP_FIELDS, METRIC_FIELDS, config);
    const ansan = res.nodes[0];
    expect(ansan.label).toBe("안산생산");
    expect(ansan.children).toHaveLength(2);
    expect(ansan.children[0].label).toBe("1공장 A동");
    expect(ansan.children[0].metrics.procHour.value).toBe(35);
    expect(ansan.children[0].metrics.workHour.value).toBeCloseTo(7.5, 5);
    expect(ansan.children[0].pathLabels).toEqual(["안산생산", "1공장 A동"]);
  });

  it("parses ERP numeric cell values while rejecting dates, times, and item/order codes", () => {
    expect(parseNumericCellValue("524.67 MH")).toBe(524.67);
    expect(parseNumericCellValue("256.17 hr")).toBe(256.17);
    expect(parseNumericCellValue("₩1,250,000")).toBe(1250000);
    expect(parseNumericCellValue("4명")).toBe(4);
    expect(parseNumericCellValue("54,452")).toBe(54452);

    expect(parseNumericCellValue("2026-11-02")).toBeNull();
    expect(parseNumericCellValue("08:30~17:00")).toBeNull();
    expect(parseNumericCellValue("M261102-034")).toBeNull();
    expect(parseNumericCellValue("Q82118")).toBeNull();
    expect(parseNumericCellValue("-")).toBeNull();
  });
});

