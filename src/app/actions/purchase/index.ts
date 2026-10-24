/**
 * [구매(purchase) 모듈 백엔드 액션]
 * 원자재 발주, 입고 검수, 단가 변동 및 공급사 관리 Server Actions
 */
export type PurchaseModuleItem = {
  id: string;
  poNumber?: string;
  vendorName?: string;
  totalAmount?: number;
};
