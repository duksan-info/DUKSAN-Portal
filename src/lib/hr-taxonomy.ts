/**
 * 직무 분류 체계 (L1 ~ L10 확장형) 및 부서·TF 권한 위임/상속 순수 도메인 로직
 * - 서버와 브라우저에서 공용으로 사용하며 DB·React에 직접 의존하지 않습니다.
 */

import { normalizeKey, type WorkCategoryDto } from "./worklog-parse";

export const MAX_JOB_LEVEL = 10;

export const DEFAULT_JOB_LEVEL_NAMES: Record<number, string> = {
  1: "업무",
  2: "단위",
  3: "구분",
  4: "세부 L4",
  5: "세부 L5",
  6: "세부 L6",
  7: "세부 L7",
  8: "세부 L8",
  9: "세부 L9",
  10: "세부 L10",
};

export type JobLevelConfigDto = {
  levelNo: number;
  levelName: string;
};

export type HrJobNodeDto = {
  nodeId: number;
  parentId: number | null;
  levelNo: number;
  nodeCode: string;
  nodeName: string;
  description: string;
  pathIds: string;
  pathNames: string;
  defaultDifficulty: number | null;
  sortOrder: number;
  isActive: boolean;
};

export type HrTfMemberDto = {
  userId: string;
  userName: string;
  deptName: string;
  positionName: string;
  memberRole: string;
};

export type HrTfOrgDto = {
  tfId: number;
  tfCode: string;
  tfName: string;
  description: string;
  leaderUserId: string | null;
  leaderName: string;
  validFrom: string | null;
  validTo: string | null;
  isActive: boolean;
  members: HrTfMemberDto[];
};

export type HrJobGrantTargetType = "DEPT" | "TF" | "USER";
export type HrJobGrantRole = "USE" | "OWNER";

export type HrJobGrantDto = {
  grantId: number;
  nodeId: number;
  nodePathNames: string;
  nodeLevelNo: number;
  targetType: HrJobGrantTargetType;
  targetKey: string;
  targetLabel: string;
  grantRole: HrJobGrantRole;
  includeChildren: boolean;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  isActive: boolean;
  transferredFromGrantId: number | null;
  note: string;
  updatedBy: string;
  updatedAt: string;
};

export function getLevelLabel(
  levelNo: number,
  configs?: readonly JobLevelConfigDto[]
): string {
  const found = configs?.find((c) => c.levelNo === levelNo)?.levelName?.trim();
  if (found) return found;
  return DEFAULT_JOB_LEVEL_NAMES[levelNo] ?? `L${levelNo}`;
}

/**
 * 전체 노드 목록으로부터 각 노드의 루트~말단 경로 배열(이름·ID)과 pathIds/pathNames를 계산합니다.
 */
export function buildNodeChainMap(
  nodes: readonly HrJobNodeDto[]
): Map<number, { ids: number[]; names: string[]; pathIds: string; pathNames: string }> {
  const byId = new Map(nodes.map((n) => [n.nodeId, n]));
  const result = new Map<
    number,
    { ids: number[]; names: string[]; pathIds: string; pathNames: string }
  >();

  for (const node of nodes) {
    const ids: number[] = [];
    const names: string[] = [];
    const visited = new Set<number>();
    let cur: HrJobNodeDto | undefined = node;
    while (cur && !visited.has(cur.nodeId) && ids.length < MAX_JOB_LEVEL + 2) {
      visited.add(cur.nodeId);
      ids.unshift(cur.nodeId);
      names.unshift(cur.nodeName);
      cur = cur.parentId !== null ? byId.get(cur.parentId) : undefined;
    }
    result.set(node.nodeId, {
      ids,
      names,
      pathIds: `/${ids.join("/")}/`,
      pathNames: names.join(" > "),
    });
  }
  return result;
}

/**
 * 특정 기준일(todayIso)에 권한이 유효한지 판별합니다.
 */
export function isGrantEffectiveOn(
  grant: Pick<HrJobGrantDto, "isActive" | "effectiveFrom" | "effectiveTo">,
  todayIso: string
): boolean {
  if (!grant.isActive) return false;
  if (grant.effectiveFrom && grant.effectiveFrom > todayIso) return false;
  if (grant.effectiveTo && grant.effectiveTo < todayIso) return false;
  return true;
}

/**
 * 사용자의 부서·소속 TF·개인 사번 및 HR 관리자 여부를 바탕으로:
 * - usableNodeIds: 업무일지·직무조사에서 실제 선택/사용 가능한 직무 노드 집합
 * - visibleAncestorIds: 상위 드롭다운(L1 -> L2 -> ...) 탐색을 위해 노출되어야 하는 조상 노드 포함 집합
 * - ownerNodeIds: 직무 오너(OWNER)로서 하위 직무 추가·수정 및 권한 부여가 가능한 노드 집합
 */
export function resolveUserJobPermissions(params: {
  nodes: readonly HrJobNodeDto[];
  grants: readonly Pick<
    HrJobGrantDto,
    | "nodeId"
    | "targetType"
    | "targetKey"
    | "grantRole"
    | "includeChildren"
    | "isActive"
    | "effectiveFrom"
    | "effectiveTo"
  >[];
  userId: string;
  deptSeq: number | null;
  tfIds: readonly number[];
  isFullManager: boolean;
  todayIso: string;
}): {
  usableNodeIds: Set<number>;
  visibleTreeNodeIds: Set<number>;
  ownerManageableNodeIds: Set<number>;
  isDelegatedOwner: boolean;
} {
  const { nodes, grants, userId, deptSeq, tfIds, isFullManager, todayIso } = params;
  const chains = buildNodeChainMap(nodes);

  if (isFullManager) {
    const allIds = new Set(nodes.map((n) => n.nodeId));
    return {
      usableNodeIds: allIds,
      visibleTreeNodeIds: allIds,
      ownerManageableNodeIds: allIds,
      isDelegatedOwner: true,
    };
  }

  const uidLower = userId.trim().toLowerCase();
  const deptKey = deptSeq ? String(deptSeq) : "";
  const tfKeySet = new Set(tfIds.map((id) => String(id)));

  const directUseRoots = new Set<number>();
  const directSingleUse = new Set<number>();
  const ownerRoots = new Set<number>();

  for (const g of grants) {
    if (!isGrantEffectiveOn(g, todayIso)) continue;
    const key = g.targetKey.trim();
    const matched =
      (g.targetType === "USER" && key.toLowerCase() === uidLower) ||
      (g.targetType === "DEPT" && deptKey !== "" && key === deptKey) ||
      (g.targetType === "TF" && tfKeySet.has(key));
    if (!matched) continue;

    if (g.grantRole === "OWNER") {
      ownerRoots.add(g.nodeId);
      directUseRoots.add(g.nodeId);
    } else if (g.includeChildren) {
      directUseRoots.add(g.nodeId);
    } else {
      directSingleUse.add(g.nodeId);
    }
  }

  const usableNodeIds = new Set<number>();
  const ownerManageableNodeIds = new Set<number>();

  for (const n of nodes) {
    const chain = chains.get(n.nodeId)?.ids ?? [n.nodeId];
    if (directSingleUse.has(n.nodeId) || chain.some((ancId) => directUseRoots.has(ancId))) {
      usableNodeIds.add(n.nodeId);
    }
    if (chain.some((ancId) => ownerRoots.has(ancId))) {
      ownerManageableNodeIds.add(n.nodeId);
    }
  }

  const visibleTreeNodeIds = new Set<number>(usableNodeIds);
  for (const nodeId of usableNodeIds) {
    for (const ancId of chains.get(nodeId)?.ids ?? []) {
      visibleTreeNodeIds.add(ancId);
    }
  }

  return {
    usableNodeIds,
    visibleTreeNodeIds,
    ownerManageableNodeIds,
    isDelegatedOwner: ownerManageableNodeIds.size > 0,
  };
}

/**
 * 직무 트리 노드를 업무일지(그리드·빠른입력·처리예정·엑셀이관) 호환 WorkCategoryDto 목록으로 변환합니다.
 * - 말단(leaf) 노드뿐 아니라 과거 일지에서 참조된 중간 노드도 코드 조회가 가능하도록 변환하되,
 *   새 입력 선택(isActive)은 권한이 있고 활성화된 말단 직무 노드를 기본으로 노출합니다.
 */
export function buildWorkCategoriesFromJobNodes(params: {
  nodes: readonly HrJobNodeDto[];
  usableNodeIds: ReadonlySet<number>;
  referencedCodes?: ReadonlySet<string>;
}): WorkCategoryDto[] {
  const { nodes, usableNodeIds, referencedCodes } = params;
  const chains = buildNodeChainMap(nodes);
  const byId = new Map(nodes.map((n) => [n.nodeId, n]));

  // 활성 자식을 가진 부모 판별 (말단 노드가 실제 선택 단위)
  const hasActiveChild = new Set<number>();
  for (const n of nodes) {
    if (n.isActive && n.parentId !== null) {
      hasActiveChild.add(n.parentId);
    }
  }

  // 정렬: 루트부터 레벨별 sortOrder -> nodeName 순으로 트리 깊이 우선 정렬
  const childrenMap = new Map<number | null, HrJobNodeDto[]>();
  for (const n of nodes) {
    const list = childrenMap.get(n.parentId) ?? [];
    list.push(n);
    childrenMap.set(n.parentId, list);
  }
  for (const list of childrenMap.values()) {
    list.sort(
      (a, b) =>
        a.sortOrder - b.sortOrder ||
        a.nodeName.localeCompare(b.nodeName, "ko") ||
        a.nodeId - b.nodeId
    );
  }

  const ordered: HrJobNodeDto[] = [];
  const walk = (parentId: number | null) => {
    for (const child of childrenMap.get(parentId) ?? []) {
      ordered.push(child);
      walk(child.nodeId);
    }
  };
  walk(null);

  const result: WorkCategoryDto[] = [];
  for (const n of ordered) {
    const isLeaf = !hasActiveChild.has(n.nodeId);
    const isReferenced = Boolean(referencedCodes?.has(n.nodeCode));
    if (!isLeaf && !isReferenced) continue;

    const chain = chains.get(n.nodeId);
    const ids = chain?.ids ?? [n.nodeId];
    const names = chain?.names ?? [n.nodeName];
    const allAncestorsActive = ids.every((id) => byId.get(id)?.isActive !== false);
    const permitted = usableNodeIds.has(n.nodeId);

    if (!permitted && !isReferenced) continue;

    const l1Name = names[0] ?? n.nodeName;
    const l2Name = names[1] ?? l1Name;
    // L3 이상이면 L3~Ln을 ' › '로 이어 표현하여 L10까지 깊어져도 손실 없이 표시
    const leafLabel =
      names.length >= 3
        ? names.slice(2).join(" › ")
        : names.length === 2
          ? names[1]
          : names[0];

    // 기존 group 필드는 L1이 여러 개일 때 'L1 · L2' 또는 L2를 담아 기존 optgroup/검색 호환성까지 확보
    result.push({
      code: n.nodeCode,
      nodeId: n.nodeId,
      l1Name,
      group: l2Name,
      name: leafLabel,
      levels: names,
      remark: n.description || "",
      isActive: allAncestorsActive && isLeaf && permitted,
    });
  }

  return result;
}

export type ParsedTaxonomyPasteRow = {
  levels: string[];
  description: string;
};

/**
 * 엑셀에서 복사한 다단계 직무 표(탭 구분)를 파싱합니다.
 * - 형식: L1(업무) \t L2(단위) \t L3(구분) [\t L4..L10] \t 설명
 * - 마지막 열이 '설명'/'직무설명' 헤더이거나, 고정 열 수 기준 마지막 열을 설명으로 해석합니다.
 */
export function parseTaxonomyPasteRows(
  rawText: string,
  levelColumnCount = 3
): ParsedTaxonomyPasteRow[] {
  const depth = Math.min(Math.max(1, Math.trunc(levelColumnCount)), MAX_JOB_LEVEL);
  const lines = String(rawText ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.split("\t").map((cell) => cell.trim()))
    .filter((cells) => cells.some((c) => c !== ""));

  if (lines.length === 0) return [];

  // 첫 줄 헤더 자동 감지
  const firstJoin = normalizeKey(lines[0].join("|"));
  const isHeader =
    (firstJoin.includes("업무") || firstJoin.includes("직무") || firstJoin.includes("l1")) &&
    (firstJoin.includes("단위") || firstJoin.includes("구분") || firstJoin.includes("설명") || firstJoin.includes("l2"));

  const body = isHeader ? lines.slice(1) : lines;
  const parsed: ParsedTaxonomyPasteRow[] = [];
  let prevLevels: string[] = [];

  for (const cells of body) {
    const rawLevels = cells.slice(0, depth);
    // 엑셀 병합 셀처럼 앞 레벨이 비어 있고 하위 레벨만 적힌 경우 바로 윗줄의 상위 레벨을 이어받습니다.
    const levels: string[] = [];
    let stopped = false;
    for (let i = 0; i < depth; i++) {
      const val = (rawLevels[i] ?? "").trim();
      if (val) {
        if (stopped) break;
        levels.push(val);
      } else if (i < prevLevels.length && rawLevels.slice(i + 1).some((x) => x.trim() !== "")) {
        levels.push(prevLevels[i]);
      } else {
        stopped = true;
      }
    }
    if (levels.length === 0) continue;
    prevLevels = levels;
    const description = cells.slice(depth).join(" ").trim();
    parsed.push({ levels, description });
  }

  return parsed;
}
