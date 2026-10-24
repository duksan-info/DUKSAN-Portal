/**
 * [원가(cost) 모듈 백엔드 액션]
 * 제품별 제조원가명세서, 간접비 배부, 표준원가 산정 Server Actions
 */
export type CostModuleItem = {
  id: string;
  itemCode?: string;
  materialCost?: number;
  laborCost?: number;
  overheadCost?: number;
};
