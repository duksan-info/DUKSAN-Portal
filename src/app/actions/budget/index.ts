/**
 * [예산(budget) 모듈 백엔드 액션]
 * 부서별 예산 편성, 집행 실적, 예실 대비 분석 Server Actions
 */
export type BudgetModuleItem = {
  id: string;
  deptCode?: string;
  deptName?: string;
  budgetAmount?: number;
  spentAmount?: number;
};
