/**
 * [영업(sale) 모듈 백엔드 액션]
 * 매출 현황, 수주 관리, 거래처별 실적 분석 Server Actions
 */
export type SalesModuleItem = {
  id: string;
  orderNo?: string;
  customerName?: string;
  amount?: number;
};
