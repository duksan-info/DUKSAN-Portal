/**
 * [인사(hr) 모듈 백엔드 액션]
 * 사원 정보 대장, 부서 조직도, 근태 집계 Server Actions
 */
export type HrModuleItem = {
  id: string;
  empId?: string;
  empName?: string;
  department?: string;
  position?: string;
};
