/**
 * 3-Tier ERP 메뉴 체계 (기능 MenuFunction ➔ 프로세스 MenuProcess ➔ 프로그램 Menu)
 * 사용자 사이드바, 권한 그룹 메뉴 설정 모달, 사용자 개별 권한 설정 모달에서
 * 동일한 3-Tier 계층 트리를 생성하고 관리하기 위한 공통 유틸리티입니다.
 */

export type MenuProcessStep = {
  id: string;
  name: string;
  sortOrder: number;
};

export type EnrichedMenuItem = {
  id: string;
  code: string;
  programCode?: string | null;
  name: string;
  type: string;
  category?: string | null;
  parentId: string | null;
  path?: string | null;
  icon?: string | null;
  sortOrder: number;
  functionId?: string | null;
  processId?: string | null;
  programId?: string | null;
  isVisible?: boolean;
  // 3-Tier Enriched Metadata
  resolvedFunctionId?: string;
  resolvedFunctionCode?: string;
  resolvedFunctionName?: string;
  resolvedFunctionSort?: number;
  resolvedAppType?: string;
  resolvedProcesses?: MenuProcessStep[];
  processBreadcrumb?: string;
};

export type ThreeTierTreeNode = {
  id: string;
  code: string;
  programCode?: string | null;
  name: string;
  type: "FUNCTION" | "PROCESS" | "PROGRAM";
  appType?: string;
  path?: string | null;
  icon?: string | null;
  sortOrder: number;
  children: ThreeTierTreeNode[];
  leafMenuIds: string[];
  functionName?: string;
  processBreadcrumb?: string;
};

/**
 * 모바일 메뉴 다중 배치 코드(예: MOB_STDCOST_0004, STDCOST_0004__PROC1)를
 * 원천 프로그램 코드(STDCOST_0004)로 정규화합니다.
 */
export function normalizeProgramCode(code?: string | null, programCode?: string | null): string {
  if (programCode && programCode.trim()) return programCode.trim();
  if (!code) return "";
  return code.trim().replace(/^MOB_/, "").replace(/__.*$/, "");
}

const LEGACY_PARENT_NAMES: Record<string, string> = {
  SIDE_SETTLEMENT: "결산관리",
  SIDE_BUDGET: "예산관리",
  SIDE_COST: "원가관리",
  SIDE_RESPONSIBILITY: "책임회계",
  SIDE_FUNDS: "자금관리",
  SIDE_SYSTEM: "시스템관리",
  SIDE_COMMON: "공통관리",
  SIDE_OLAP: "OLAP",
  OLAP: "OLAP",
};

const DOMAIN_FALLBACK_FUNCTIONS: Record<
  string,
  { id: string; code: string; name: string; sortOrder: number; defaultProcessName: string }
> = {
  system: { id: "FN_OPER", code: "FN_OPER", name: "운영관리", sortOrder: 1, defaultProcessName: "시스템관리" },
  common: { id: "FN_BASE", code: "FN_BASE", name: "기본정보", sortOrder: 2, defaultProcessName: "공통관리" },
  hr: { id: "FN_HR", code: "FN_HR", name: "인사관리", sortOrder: 3, defaultProcessName: "인사기본" },
  finance: { id: "FN_ACC", code: "FN_ACC", name: "회계관리", sortOrder: 5, defaultProcessName: "결산관리" },
  sale: { id: "FN_SALE", code: "FN_SALE", name: "영업관리", sortOrder: 6, defaultProcessName: "영업기본" },
  product: { id: "FN_PROD", code: "FN_PROD", name: "생산관리", sortOrder: 8, defaultProcessName: "생산기본" },
  purchase: { id: "FN_PURC", code: "FN_PURC", name: "구매관리", sortOrder: 10, defaultProcessName: "구매기본" },
  cost: { id: "FN_ABC", code: "FN_ABC", name: "활동기준원가", sortOrder: 11, defaultProcessName: "실제원가(재무)" },
  stdcost: { id: "FN_STDCOST", code: "FN_STDCOST", name: "표준원가", sortOrder: 11, defaultProcessName: "표준원가" },
  budget: { id: "FN_EIS", code: "FN_EIS", name: "경영자정보", sortOrder: 12, defaultProcessName: "예산관리" },
  it: { id: "FN_IT", code: "FN_IT", name: "IT관리", sortOrder: 12, defaultProcessName: "IT 통합 현황" },
  lab: { id: "FN_LAB", code: "FN_LAB", name: "실험실", sortOrder: 130, defaultProcessName: "OLAP" },
};

function inferDomainKey(category?: string | null, parentId?: string | null, type?: string): string {
  const cat = (category || "").toLowerCase().trim();
  const pid = (parentId || "").toUpperCase().trim();

  if (pid === "SIDE_SETTLEMENT" || pid === "SIDE_FUNDS" || pid === "SIDE_RESPONSIBILITY" || cat === "finance") {
    return "finance";
  }
  if (pid === "SIDE_BUDGET" || cat === "budget" || (type && type.startsWith("TOP"))) {
    return "budget";
  }
  if (pid === "SIDE_COST" || cat === "cost") {
    return "cost";
  }
  if (pid === "SIDE_STDCOST" || cat === "stdcost") {
    return "stdcost";
  }
  if (pid === "SIDE_SYSTEM" || cat === "system") {
    return "system";
  }
  if (pid === "SIDE_COMMON" || cat === "common") {
    return "common";
  }
  if (pid === "SIDE_OLAP" || pid === "OLAP" || cat === "lab") {
    return "lab";
  }
  if (cat === "sale" || pid === "SIDE_SALE") return "sale";
  if (cat === "product" || pid === "SIDE_PRODUCT") return "product";
  if (cat === "purchase" || pid === "SIDE_PURCHASE") return "purchase";
  if (cat === "hr" || pid === "SIDE_HR") return "hr";
  if (cat === "it" || pid === "SIDE_IT") return "it";

  return "common";
}

/**
 * DB에서 조회한 Menu, MenuFunction, MenuProcess 배열을 결합하여
 * 각 메뉴에 3-Tier(기능 -> 프로세스 경로 -> 프로그램) 메타데이터를 부여합니다.
 */
export function enrichMenusWithThreeTier<
  TMenu extends {
    id: string;
    code: string;
    name: string;
    type: string;
    category?: string | null;
    parentId: string | null;
    path?: string | null;
    icon?: string | null;
    sortOrder: number;
    functionId?: string | null;
    processId?: string | null;
    programId?: string | null;
    isVisible?: boolean;
    program?: { programCode?: string | null; path?: string | null; icon?: string | null } | null;
  },
  TFunc extends {
    functionId: string;
    functionCode: string;
    functionName: string;
    sortOrder: number;
    appType?: string;
  },
  TProc extends {
    processId: string;
    functionId: string;
    parentProcessId?: string | null;
    processName: string;
    processSort: number;
  }
>(params: {
  menus: TMenu[];
  functions: TFunc[];
  processes: TProc[];
}): EnrichedMenuItem[] {
  const { menus, functions, processes } = params;

  const funcMap = new Map<string, TFunc>();
  for (const f of functions) {
    funcMap.set(f.functionId, f);
  }

  const procMap = new Map<string, TProc>();
  const rootProcsByFuncId = new Map<string, TProc[]>();
  for (const p of processes) {
    procMap.set(p.processId, p);
    if (!p.parentProcessId) {
      if (!rootProcsByFuncId.has(p.functionId)) {
        rootProcsByFuncId.set(p.functionId, []);
      }
      rootProcsByFuncId.get(p.functionId)!.push(p);
    }
  }

  const findMatchingFunction = (domain: string): TFunc | undefined => {
    return functions.find((f) => {
      const code = f.functionCode.toUpperCase();
      const name = f.functionName;
      switch (domain) {
        case "finance":
          return code === "FN_ACC" || code === "FN_FINANCE" || name.includes("회계") || name.includes("재무");
        case "sale":
          return code === "FN_SALE" || name.includes("영업");
        case "product":
          return code === "FN_PROD" || name.includes("생산");
        case "purchase":
          return code === "FN_PURC" || name.includes("구매");
        case "cost":
          return code === "FN_ABC" || code === "FN_COST" || name.includes("실제원가") || name.includes("원가");
        case "stdcost":
          return code === "FN_STDCOST" || name.includes("표준원가") || code === "FN_ABC";
        case "budget":
          return code === "FN_EIS" || code === "FN_BUDGET" || name.includes("경영자") || name.includes("예산");
        case "hr":
          return code === "FN_HR" || name.includes("인사");
        case "it":
          return code === "FN_IT" || name.includes("IT관리") || name.includes("전산");
        case "lab":
          return code === "FN_LAB" || name.includes("실험") || name.includes("OLAP");
        case "system":
          return code === "FN_OPER" || code === "FN_SYSTEM" || name.includes("운영") || name.includes("시스템");
        case "common":
          return code === "FN_BASE" || code === "FN_COMMON" || name.includes("기본정보") || name.includes("공통");
        default:
          return code.toLowerCase() === `fn_${domain}`;
      }
    });
  };

  return menus.map((m) => {
    const baseItem: EnrichedMenuItem = {
      id: m.id,
      code: m.code,
      programCode: normalizeProgramCode(m.code, m.program?.programCode),
      name: m.name,
      type: m.type,
      category: m.category ?? null,
      parentId: m.parentId,
      path: m.path || m.program?.path || null,
      icon: m.icon || m.program?.icon || null,
      sortOrder: m.sortOrder,
      functionId: m.functionId ?? null,
      processId: m.processId ?? null,
      programId: m.programId ?? null,
      isVisible: m.isVisible ?? true,
    };

    // 상위 대메뉴(MAIN) 레거시 폴더 레코드는 리프 프로그램이 아니므로 그대로 반환
    if (m.type.includes("MAIN")) {
      return baseItem;
    }

    // 1. 프로세스 체인 역추적 (하위 프로세스 -> 상위 프로세스)
    const processSteps: MenuProcessStep[] = [];
    let procFunctionId: string | null = null;

    if (m.processId && procMap.has(m.processId)) {
      const visited = new Set<string>();
      let curr: TProc | undefined = procMap.get(m.processId);
      while (curr && !visited.has(curr.processId)) {
        visited.add(curr.processId);
        processSteps.unshift({
          id: curr.processId,
          name: curr.processName,
          sortOrder: curr.processSort,
        });
        procFunctionId = curr.functionId;
        curr = curr.parentProcessId ? procMap.get(curr.parentProcessId) : undefined;
      }
    }

    // 2. 메뉴기능(MenuFunction) 결정
    const domain = inferDomainKey(m.category, m.parentId, m.type);
    const directFunc =
      (m.functionId ? funcMap.get(m.functionId) : undefined) ||
      (procFunctionId ? funcMap.get(procFunctionId) : undefined) ||
      findMatchingFunction(domain);

    const fallbackFunc = DOMAIN_FALLBACK_FUNCTIONS[domain] || DOMAIN_FALLBACK_FUNCTIONS.common;

    const resolvedFunctionId = directFunc?.functionId || fallbackFunc.id;
    const resolvedFunctionCode = directFunc?.functionCode || fallbackFunc.code;
    const resolvedFunctionName = directFunc?.functionName || fallbackFunc.name;
    const resolvedFunctionSort = directFunc?.sortOrder ?? fallbackFunc.sortOrder;
    const resolvedAppType = directFunc?.appType || "Web";

    // 3. 프로세스가 지정되지 않은 메뉴에 대한 기본 프로세스 단계 보완
    if (processSteps.length === 0) {
      const legacyProcName =
        (m.parentId && LEGACY_PARENT_NAMES[m.parentId]) ||
        fallbackFunc.defaultProcessName ||
        "기본 프로세스";

      const funcRootProcs = rootProcsByFuncId.get(resolvedFunctionId) || [];
      const matchingProc = funcRootProcs.find((p) => p.processName === legacyProcName);

      if (matchingProc) {
        processSteps.push({
          id: matchingProc.processId,
          name: matchingProc.processName,
          sortOrder: matchingProc.processSort,
        });
      } else {
        processSteps.push({
          id: `PROC_AUTO_${resolvedFunctionId}_${m.parentId || domain}`,
          name: legacyProcName,
          sortOrder: 900,
        });
      }
    }

    const processBreadcrumb = [
      resolvedFunctionName,
      ...processSteps.map((s) => s.name),
    ].join(" > ");

    return {
      ...baseItem,
      resolvedFunctionId,
      resolvedFunctionCode,
      resolvedFunctionName,
      resolvedFunctionSort,
      resolvedAppType,
      resolvedProcesses: processSteps,
      processBreadcrumb,
    };
  });
}

/**
 * EnrichedMenuItem 배열로부터 3-Tier 트리(기능 -> 프로세스(다단계) -> 프로그램)를 생성합니다.
 * 각 FUNCTION 및 PROCESS 노드는 하위의 모든 리프 프로그램 ID 목록(leafMenuIds)을 포함합니다.
 */
export function buildThreeTierTreeFromMenus(allMenus: EnrichedMenuItem[]): ThreeTierTreeNode[] {
  // 실제 권한 부여 대상인 활성 프로그램(화면)만 필터링
  const programMenus = allMenus.filter(
    (m) => !m.type.includes("MAIN") && m.isVisible !== false
  );

  type InternalProcNode = {
    id: string;
    code: string;
    name: string;
    sortOrder: number;
    subProcesses: Map<string, InternalProcNode>;
    programs: EnrichedMenuItem[];
  };

  type InternalFuncNode = {
    id: string;
    code: string;
    name: string;
    sortOrder: number;
    appType: string;
    processes: Map<string, InternalProcNode>;
    directPrograms: EnrichedMenuItem[];
  };

  const funcMap = new Map<string, InternalFuncNode>();

  for (const m of programMenus) {
    const domain = inferDomainKey(m.category, m.parentId, m.type);
    const fallback = DOMAIN_FALLBACK_FUNCTIONS[domain] || DOMAIN_FALLBACK_FUNCTIONS.common;

    const fnId = m.resolvedFunctionId || m.functionId || fallback.id;
    const fnCode = m.resolvedFunctionCode || fnId;
    const fnName = m.resolvedFunctionName || fallback.name;
    const fnSort = m.resolvedFunctionSort ?? fallback.sortOrder;
    const fnAppType = m.resolvedAppType || "Web";

    if (!funcMap.has(fnId)) {
      funcMap.set(fnId, {
        id: fnId,
        code: fnCode,
        name: fnName,
        sortOrder: fnSort,
        appType: fnAppType,
        processes: new Map(),
        directPrograms: [],
      });
    }

    const fnNode = funcMap.get(fnId)!;
    const steps: MenuProcessStep[] =
      m.resolvedProcesses && m.resolvedProcesses.length > 0
        ? m.resolvedProcesses
        : [
          {
            id: m.processId || `PROC_AUTO_${fnId}_${m.parentId || domain}`,
            name:
              (m.parentId && LEGACY_PARENT_NAMES[m.parentId]) ||
              fallback.defaultProcessName ||
              "기본 프로세스",
            sortOrder: 900,
          },
        ];

    let currentProcMap = fnNode.processes;
    let targetProcNode: InternalProcNode | null = null;

    for (const step of steps) {
      if (!currentProcMap.has(step.id)) {
        currentProcMap.set(step.id, {
          id: step.id,
          code: step.id,
          name: step.name,
          sortOrder: step.sortOrder,
          subProcesses: new Map(),
          programs: [],
        });
      }
      targetProcNode = currentProcMap.get(step.id)!;
      currentProcMap = targetProcNode.subProcesses;
    }

    if (targetProcNode) {
      targetProcNode.programs.push(m);
    } else {
      fnNode.directPrograms.push(m);
    }
  }

  const convertProcNode = (
    proc: InternalProcNode,
    fnName: string,
    fnAppType: string,
    parentTrail: string[]
  ): ThreeTierTreeNode | null => {
    const currentTrail = [...parentTrail, proc.name];
    const breadcrumb = [fnName, ...currentTrail].join(" > ");

    const childProcNodes: ThreeTierTreeNode[] = [];
    const sortedSubProcs = Array.from(proc.subProcesses.values()).sort(
      (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)
    );

    for (const sp of sortedSubProcs) {
      const converted = convertProcNode(sp, fnName, fnAppType, currentTrail);
      if (converted) {
        childProcNodes.push(converted);
      }
    }

    const sortedPrograms = [...proc.programs].sort(
      (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)
    );

    const programNodes: ThreeTierTreeNode[] = sortedPrograms.map((m) => ({
      id: m.id,
      code: m.code,
      programCode: m.programCode ?? normalizeProgramCode(m.code),
      name: m.name,
      type: "PROGRAM",
      appType: fnAppType,
      path: m.path ?? null,
      icon: m.icon ?? "FileText",
      sortOrder: m.sortOrder,
      children: [],
      leafMenuIds: [m.id],
      functionName: fnName,
      processBreadcrumb: breadcrumb,
    }));

    const children = [...childProcNodes, ...programNodes];
    const leafMenuIds = children.flatMap((c) => c.leafMenuIds);

    if (leafMenuIds.length === 0) {
      return null;
    }

    return {
      id: proc.id,
      code: proc.code,
      name: proc.name,
      type: "PROCESS",
      appType: fnAppType,
      sortOrder: proc.sortOrder,
      children,
      leafMenuIds,
      functionName: fnName,
      processBreadcrumb: breadcrumb,
    };
  };

  const sortedFuncs = Array.from(funcMap.values()).sort(
    (a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code)
  );

  const result: ThreeTierTreeNode[] = [];

  for (const fn of sortedFuncs) {
    const procNodes: ThreeTierTreeNode[] = [];
    const sortedRootProcs = Array.from(fn.processes.values()).sort(
      (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)
    );

    for (const rp of sortedRootProcs) {
      const converted = convertProcNode(rp, fn.name, fn.appType, []);
      if (converted) {
        procNodes.push(converted);
      }
    }

    const directProgramNodes: ThreeTierTreeNode[] = [...fn.directPrograms]
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
      .map((m) => ({
        id: m.id,
        code: m.code,
        programCode: m.programCode ?? normalizeProgramCode(m.code),
        name: m.name,
        type: "PROGRAM",
        appType: fn.appType,
        path: m.path ?? null,
        icon: m.icon ?? "FileText",
        sortOrder: m.sortOrder,
        children: [],
        leafMenuIds: [m.id],
        functionName: fn.name,
        processBreadcrumb: fn.name,
      }));

    const children = [...procNodes, ...directProgramNodes];
    const leafMenuIds = children.flatMap((c) => c.leafMenuIds);

    if (leafMenuIds.length === 0) {
      continue;
    }

    result.push({
      id: fn.id,
      code: fn.code,
      name: fn.name,
      type: "FUNCTION",
      appType: fn.appType,
      sortOrder: fn.sortOrder,
      children,
      leafMenuIds,
      functionName: fn.name,
      processBreadcrumb: fn.name,
    });
  }

  return result;
}

