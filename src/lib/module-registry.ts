/**
 * DUKSAN Portal 모듈(업무 구분) 기반 표준 개발 아키텍처 레지스트리
 * 여러 개발자가 업무 도메인별로 프론트엔드 및 백엔드 코드를 분리 개발할 수 있도록
 * 모듈별 폴더 체계, 권장 파일명, 라우트 URL 규칙을 제공합니다.
 */

export type ModuleKey =
  | "sale"
  | "product"
  | "finance"
  | "purchase"
  | "budget"
  | "cost"
  | "stdcost"
  | "hr"
  | "lab"
  | "system"
  | "common";

export type ModuleMetadata = {
  key: ModuleKey | string;
  name: string;
  label: string;
  badgeClass: string;
  description: string;
  frontendDir: string;
  backendDir: string;
  routePrefix: string;
  examplePrograms: string[];
};

export const MODULE_REGISTRY: Record<ModuleKey, ModuleMetadata> = {
  finance: {
    key: "finance",
    name: "재무",
    label: "재무 (finance)",
    badgeClass: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
    description: "재무상태표, 손익계산서, 회계 결산, 자금 관리 및 세무",
    frontendDir: "src/components/erp/screens/finance",
    backendDir: "src/app/actions/finance",
    routePrefix: "/user-dashboard/finance",
    examplePrograms: ["재무상태표 조회", "손익계산서 입력", "월별 자금현황"],
  },
  sale: {
    key: "sale",
    name: "영업",
    label: "영업 (sale)",
    badgeClass: "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30",
    description: "영업 실적, 수주/매출 현황, 거래처 관리, 납품 및 견적",
    frontendDir: "src/components/erp/screens/sale",
    backendDir: "src/app/actions/sale",
    routePrefix: "/user-dashboard/sale",
    examplePrograms: ["영업 실적 현황", "거래처별 매출 조회", "월별 수주 분석"],
  },
  product: {
    key: "product",
    name: "생산",
    label: "생산 (product)",
    badgeClass: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30",
    description: "생산 계획, 제조 실적, 공정 진척, 설비 가동 및 품질(QC)",
    frontendDir: "src/components/erp/screens/product",
    backendDir: "src/app/actions/product",
    routePrefix: "/user-dashboard/product",
    examplePrograms: ["일일 생산 일지", "공정별 불량률 집계", "설비 가동 현황"],
  },
  purchase: {
    key: "purchase",
    name: "구매",
    label: "구매 (purchase)",
    badgeClass: "bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/30",
    description: "발주 관리, 원부자재 입고, 자재 수불, 단가 변동 및 공급사 관리",
    frontendDir: "src/components/erp/screens/purchase",
    backendDir: "src/app/actions/purchase",
    routePrefix: "/user-dashboard/purchase",
    examplePrograms: ["원자재 발주 현황", "입고 검수 대장", "구매 단가 추이"],
  },
  budget: {
    key: "budget",
    name: "예산",
    label: "예산 (budget)",
    badgeClass: "bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/30",
    description: "부서별 예산 편성, 집행 실적, 예실 대비 분석 및 자금 계획",
    frontendDir: "src/components/erp/screens/budget",
    backendDir: "src/app/actions/budget",
    routePrefix: "/user-dashboard/budget",
    examplePrograms: ["부서별 예실 대비표", "연간 사업예산 집행현황"],
  },
  cost: {
    key: "cost",
    name: "실제원가(재무)",
    label: "실제원가(재무) (cost)",
    badgeClass: "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30",
    description: "실제 제조원가명세서, 제품별 실제원가 분석, 노무비/경비 배부 및 재무 원가 결산",
    frontendDir: "src/components/erp/screens/cost",
    backendDir: "src/app/actions/cost",
    routePrefix: "/user-dashboard/cost",
    examplePrograms: ["제품별 실제원가 분석", "공정별 간접비 배부현황"],
  },
  stdcost: {
    key: "stdcost",
    name: "표준원가",
    label: "표준원가 (stdcost)",
    badgeClass: "bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/30",
    description: "제품별 표준원가 산정, BOM/공정별 표준단가 관리 및 표준 대 실제원가 차이 분석",
    frontendDir: "src/components/erp/screens/stdcost",
    backendDir: "src/app/actions/stdcost",
    routePrefix: "/user-dashboard/stdcost",
    examplePrograms: ["제품별 표준원가 조회", "표준 대 실제원가 차이 분석"],
  },
  hr: {
    key: "hr",
    name: "인사",
    label: "인사 (hr)",
    badgeClass: "bg-pink-500/10 text-pink-600 dark:text-pink-400 border-pink-500/30",
    description: "인사 정보, 근태 현황, 급여 및 조직도 관리",
    frontendDir: "src/components/erp/screens/hr",
    backendDir: "src/app/actions/hr",
    routePrefix: "/user-dashboard/hr",
    examplePrograms: ["사원 정보 대장", "월별 근태 집계", "부서별 인원 현황"],
  },
  lab: {
    key: "lab",
    name: "실험실",
    label: "실험실 (lab)",
    badgeClass: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border-cyan-500/30",
    description: "실험 일지, 시험 성적서, 원료/시약 분석, 품질 검사(LIMS) 및 연구 개발(R&D)",
    frontendDir: "src/components/erp/screens/lab",
    backendDir: "src/app/actions/lab",
    routePrefix: "/user-dashboard/lab",
    examplePrograms: ["시험 성적서 조회", "실험 분석 일지", "시약/원료 검사"],
  },
  system: {
    key: "system",
    name: "시스템",
    label: "시스템 (system)",
    badgeClass: "bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/30",
    description: "메뉴 관리, 프로그램 등록, 사용자 및 권한 그룹, 보안 감사 로그",
    frontendDir: "src/components/erp/screens/system",
    backendDir: "src/app/actions/system",
    routePrefix: "/admin",
    examplePrograms: ["프로그램 관리", "3-Tier 메뉴 관리", "권한 그룹 설정"],
  },
  common: {
    key: "common",
    name: "공통",
    label: "공통 (common)",
    badgeClass: "bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border-zinc-500/30",
    description: "포털 대시보드 홈, 공지사항, 공통 코드, 테마 설정",
    frontendDir: "src/components/erp/screens/common",
    backendDir: "src/app/actions/common",
    routePrefix: "/user-dashboard",
    examplePrograms: ["ERP 메인 홈", "통합 공지사항", "개인 환경설정"],
  },
};

/**
 * 모듈 정보 조회 (기타 커스텀 모듈 지원)
 */
export function getModuleInfo(moduleCode?: string | null): ModuleMetadata {
  const normalized = (moduleCode || "common").toLowerCase().trim();
  if (normalized in MODULE_REGISTRY) {
    return MODULE_REGISTRY[normalized as ModuleKey];
  }
  return {
    key: normalized,
    name: normalized,
    label: `${normalized} (custom)`,
    badgeClass: "bg-gray-500/10 text-gray-600 dark:text-gray-400 border-gray-500/30",
    description: "사용자 정의 커스텀 모듈",
    frontendDir: `src/components/erp/screens/${normalized}`,
    backendDir: `src/app/actions/${normalized}`,
    routePrefix: `/user-dashboard/${normalized}`,
    examplePrograms: [],
  };
}

/**
 * 프로그램 코드 및 모듈을 기반으로 표준 슬러그(slug) 생성
 * 예: SIDE_SUB_BALANCE_SHEET -> balance-sheet
 * 예: PRG_SALES_001 -> sales-001
 */
export function generateProgramSlug(programCode: string, programName?: string): string {
  if (!programCode) return "new-screen";

  // 접두어 제거 (PRG_, SIDE_SUB_, TOP_SUB_, P_ 등)
  let clean = programCode
    .replace(/^(PRG_|SIDE_SUB_|TOP_SUB_|P_|SIDE_|TOP_)/i, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  if (!clean && programName) {
    clean = "screen-" + Math.floor(Math.random() * 1000);
  }

  return clean || "screen";
}

/**
 * 개발자를 위한 프론트엔드/백엔드/URL 표준 경로 자동 추천
 */
export function suggestModulePaths(params: {
  category: string;
  programCode: string;
  programName?: string;
}) {
  const mod = getModuleInfo(params.category);
  const slug = generateProgramSlug(params.programCode, params.programName);

  // PascalCase 컴포넌트명 생성 (예: balance-sheet -> BalanceSheetScreen)
  const pascalName =
    slug
      .split("-")
      .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
      .join("") + "Screen";

  return {
    moduleKey: mod.key,
    moduleName: mod.name,
    slug,
    // 권장 Next.js 페이지 URL
    recommendedUrl: `${mod.routePrefix}/${slug}`,
    // 프론트엔드 UI 컴포넌트 위치
    frontendFile: `${mod.frontendDir}/${slug}-screen.tsx`,
    frontendComponent: pascalName,
    // 백엔드 Server Action 위치
    backendFile: `${mod.backendDir}/${slug}.ts`,
    // Next.js App Router Page 위치 (직접 라우팅 페이지 개발 시)
    appRoutePageFile: `src/app/user-dashboard/${mod.key}/${slug}/page.tsx`,
  };
}
