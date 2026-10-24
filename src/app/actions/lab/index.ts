/**
 * [실험실(lab) 모듈 백엔드 액션]
 * 실험 일지, 시험 성적서 조회, 품질 시험 및 시약 관리 관련 Server Actions
 */
export type LabModuleItem = {
  id: string;
  testNo?: string;
  sampleName?: string;
  testResult?: string;
  testedAt?: string;
};

export * from "./olap-test";
