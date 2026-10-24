/**
 * [생산(product) 모듈 백엔드 액션]
 * 생산 계획, 제조 공정 관리, 설비 가동률, 품질 관리(QC) Server Actions
 */
export type ProductModuleItem = {
  id: string;
  itemCode?: string;
  itemName?: string;
  planQty?: number;
  actualQty?: number;
};
