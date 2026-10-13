import { describe, it, expect } from "vitest";

// DuksanBI Accounting Calculation Engine Formulas
export function calculateGrossProfit(revenue: number, cogs: number): number {
  return revenue - cogs;
}

export function calculateOperatingIncome(
  grossProfit: number,
  operatingExpenses: number
): number {
  return grossProfit - operatingExpenses;
}

export function calculateNetIncome(
  operatingIncome: number,
  nonOperatingIncome: number,
  nonOperatingExpenses: number
): number {
  return operatingIncome + nonOperatingIncome - nonOperatingExpenses;
}

export function calculateMargin(profit: number, revenue: number): string {
  if (!revenue || revenue === 0) return "0.0";
  return ((profit / revenue) * 100).toFixed(1);
}

export function calculateYoY(current: number, previous: number): number {
  if (!previous || previous === 0) return 0;
  return Number((((current - previous) / Math.abs(previous)) * 100).toFixed(1));
}

export function checkBalanceSheetEquilibrium(
  totalAssets: number,
  totalLiabilities: number,
  totalEquity: number
): boolean {
  return totalAssets === totalLiabilities + totalEquity;
}

describe("Accounting Calculation Engine (손익계산서 & 재무상태표 검증)", () => {
  it("매출총이익(Gross Profit) = 매출액(Revenue) - 매출원가(COGS) 공식이 정확해야 한다", () => {
    const revenue = 1_000_000_000; // 10억
    const cogs = 650_000_000;      // 6.5억
    const grossProfit = calculateGrossProfit(revenue, cogs);
    expect(grossProfit).toBe(350_000_000); // 3.5억
  });

  it("영업이익(Operating Income) = 매출총이익 - 판매비와관리비(Operating Expenses) 공식이 정확해야 한다", () => {
    const grossProfit = 350_000_000;
    const operatingExpenses = 150_000_000; // 1.5억
    const operatingIncome = calculateOperatingIncome(grossProfit, operatingExpenses);
    expect(operatingIncome).toBe(200_000_000); // 2억
  });

  it("당기순이익(Net Income) = 영업이익 + 영업외수익 - 영업외비용 공식이 정확해야 한다", () => {
    const operatingIncome = 200_000_000;
    const nonOperatingIncome = 20_000_000;
    const nonOperatingExpenses = 30_000_000;
    const netIncome = calculateNetIncome(operatingIncome, nonOperatingIncome, nonOperatingExpenses);
    expect(netIncome).toBe(190_000_000); // 1.9억
  });

  it("영업이익률 및 마진율 계산이 소수점 첫째자리까지 정확해야 한다", () => {
    const revenue = 1_000_000_000;
    const operatingIncome = 185_000_000;
    const margin = calculateMargin(operatingIncome, revenue);
    expect(margin).toBe("18.5");

    // 매출 0일 때 divide by zero 방어
    expect(calculateMargin(100, 0)).toBe("0.0");
  });

  it("전년 동기 대비 증감율(YoY) 계산이 정확해야 한다", () => {
    const previous = 100_000_000;
    const current = 125_000_000;
    expect(calculateYoY(current, previous)).toBe(25.0);

    // 전년 대비 감소 케이스
    expect(calculateYoY(80_000_000, 100_000_000)).toBe(-20.0);
  });

  it("재무상태표 대차평형 원칙(자산총계 = 부채총계 + 자본총계)이 일치해야 한다", () => {
    const currentAssets = 400_000_000;
    const nonCurrentAssets = 600_000_000;
    const totalAssets = currentAssets + nonCurrentAssets; // 10억

    const currentLiabilities = 200_000_000;
    const nonCurrentLiabilities = 150_000_000;
    const totalLiabilities = currentLiabilities + nonCurrentLiabilities; // 3.5억

    const capitalStock = 300_000_000;
    const retainedEarnings = 350_000_000;
    const totalEquity = capitalStock + retainedEarnings; // 6.5억

    expect(checkBalanceSheetEquilibrium(totalAssets, totalLiabilities, totalEquity)).toBe(true);
    expect(totalAssets).toBe(totalLiabilities + totalEquity);
  });
});
