import { describe, expect, it } from "vitest";
import {
  buildNodeChainMap,
  buildWorkCategoriesFromJobNodes,
  getLevelLabel,
  MAX_JOB_LEVEL,
  parseTaxonomyPasteRows,
  resolveUserJobPermissions,
  type HrJobNodeDto,
} from "./hr-taxonomy";

function makeNode(
  nodeId: number,
  parentId: number | null,
  levelNo: number,
  nodeCode: string,
  nodeName: string,
  description = "",
  isActive = true
): HrJobNodeDto {
  return {
    nodeId,
    parentId,
    levelNo,
    nodeCode,
    nodeName,
    description,
    pathIds: "/",
    pathNames: nodeName,
    defaultDifficulty: null,
    sortOrder: nodeId,
    isActive,
  };
}

describe("hr-taxonomy (L1 ~ L10 직무 분류 체계 및 부서·TF 권한 위임/이관)", () => {
  it("L1부터 L10까지 10단계 깊은 계층 경로(pathIds / pathNames)를 정확히 생성한다", () => {
    const nodes: HrJobNodeDto[] = [];
    for (let lv = 1; lv <= MAX_JOB_LEVEL; lv++) {
      nodes.push(makeNode(lv, lv === 1 ? null : lv - 1, lv, `CODE_L${lv}`, `직무L${lv}`));
    }
    const chains = buildNodeChainMap(nodes);
    const leaf = chains.get(10)!;
    expect(leaf.ids).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(leaf.pathIds).toBe("/1/2/3/4/5/6/7/8/9/10/");
    expect(leaf.pathNames).toBe(
      "직무L1 > 직무L2 > 직무L3 > 직무L4 > 직무L5 > 직무L6 > 직무L7 > 직무L8 > 직무L9 > 직무L10"
    );
    expect(getLevelLabel(1)).toBe("업무");
    expect(getLevelLabel(2)).toBe("단위");
    expect(getLevelLabel(3)).toBe("구분");
  });

  it("부서(DEPT)·TF·직무오너(OWNER) 권한 상속 및 이관(effectiveTo 종료)을 정확히 판별한다", () => {
    const nodes: HrJobNodeDto[] = [
      makeNode(1, null, 1, "JOB_IT", "IT"),
      makeNode(2, 1, 2, "JOB_IT_SW", "소프트웨어개발"),
      makeNode(3, 2, 3, "WL011", "KSYSTEM", "ERP 개발"),
      makeNode(10, null, 1, "JOB_COST", "실제원가"),
      makeNode(11, 10, 2, "JOB_COST_CLOSE", "원가결산"),
      makeNode(12, 11, 3, "JOB_COST_ACT", "월별실제원가"),
      makeNode(20, null, 1, "JOB_SALES", "영업"),
      makeNode(21, 20, 2, "JOB_SALES_DOM", "국내영업"),
    ];

    const grants = [
      // 부서 100에 IT 부여했다가 어제 다른 TF로 이관되어 종료됨
      {
        nodeId: 1,
        targetType: "DEPT" as const,
        targetKey: "100",
        grantRole: "USE" as const,
        includeChildren: true,
        isActive: false,
        effectiveFrom: "2026-01-01",
        effectiveTo: "2026-12-27",
      },
      // 신설 TF(5)에 실제원가 사용 권한 부여
      {
        nodeId: 10,
        targetType: "TF" as const,
        targetKey: "5",
        grantRole: "USE" as const,
        includeChildren: true,
        isActive: true,
        effectiveFrom: "2026-12-28",
        effectiveTo: null,
      },
      // 사번 u_cost 에게 실제원가 직무 오너(OWNER) 위임
      {
        nodeId: 10,
        targetType: "USER" as const,
        targetKey: "u_cost",
        grantRole: "OWNER" as const,
        includeChildren: true,
        isActive: true,
        effectiveFrom: "2026-12-01",
        effectiveTo: null,
      },
    ];

    // 1) TF 5 소속 일반 사원: 이관 종료된 IT(1,2,3)와 권한 없는 영업(20,21)은 불가, TF 권한인 실제원가(10,11,12)만 사용 가능
    const tfMemberPerm = resolveUserJobPermissions({
      nodes,
      grants,
      userId: "u_member",
      deptSeq: 100,
      tfIds: [5],
      isFullManager: false,
      todayIso: "2026-12-28",
    });
    expect([...tfMemberPerm.usableNodeIds].sort((a, b) => a - b)).toEqual([10, 11, 12]);
    expect(tfMemberPerm.isDelegatedOwner).toBe(false);

    // 2) 실제원가 직무 오너(u_cost): 실제원가(10,11,12) 하위 편집·권한부여 가능, 영업(20,21)은 편집 불가
    const ownerPerm = resolveUserJobPermissions({
      nodes,
      grants,
      userId: "u_cost",
      deptSeq: 200,
      tfIds: [],
      isFullManager: false,
      todayIso: "2026-12-28",
    });
    expect(ownerPerm.isDelegatedOwner).toBe(true);
    expect([...ownerPerm.ownerManageableNodeIds].sort((a, b) => a - b)).toEqual([10, 11, 12]);
    expect(ownerPerm.ownerManageableNodeIds.has(20)).toBe(false);
  });

  it("L4 이상 가변 깊이와 이관된 과거 일지 참조 코드(referencedCodes)를 WorkCategoryDto로 정확히 변환한다", () => {
    const nodes: HrJobNodeDto[] = [
      makeNode(1, null, 1, "JOB_IT", "IT"),
      makeNode(2, 1, 2, "JOB_IT_SW", "소프트웨어개발"),
      makeNode(3, 2, 3, "WL011", "KSYSTEM", "ERP 개발"),
      makeNode(4, 3, 4, "JOB_KSYS_QUOTE", "견적모듈", "견적입력_DUKSAN 화면"),
      makeNode(50, null, 1, "JOB_OLD", "구원가"),
      makeNode(51, 50, 2, "JOB_OLD_U", "구결산"),
      makeNode(52, 51, 3, "OLD_001", "과거항목", "타 부서로 이관된 직무"),
    ];

    const categories = buildWorkCategoriesFromJobNodes({
      nodes,
      usableNodeIds: new Set([1, 2, 3, 4]),
      referencedCodes: new Set(["OLD_001"]),
    });

    const activeLeaf = categories.find((c) => c.code === "JOB_KSYS_QUOTE")!;
    expect(activeLeaf.l1Name).toBe("IT");
    expect(activeLeaf.group).toBe("소프트웨어개발");
    expect(activeLeaf.name).toBe("KSYSTEM › 견적모듈");
    expect(activeLeaf.levels).toEqual(["IT", "소프트웨어개발", "KSYSTEM", "견적모듈"]);
    expect(activeLeaf.isActive).toBe(true);

    // 권한이 이관되어 현재 usableNodeIds 에 없더라도 과거 일지에 쓰인 코드는 조회용(isActive=false)으로 보존됨
    const historical = categories.find((c) => c.code === "OLD_001")!;
    expect(historical.l1Name).toBe("구원가");
    expect(historical.isActive).toBe(false);
  });

  it("엑셀 일괄 붙여넣기에서 헤더 제외 및 병합 셀(빈 상위 레벨 상속)을 L5 깊이까지 해석한다", () => {
    const tsv = [
      "업무(L1)\t단위(L2)\t구분(L3)\t세부(L4)\t직무 설명",
      "IT\t소프트웨어개발\tKSYSTEM\t견적입력\t견적입력_DUKSAN 화면 유지보수",
      "\t\t\t수주입력\t수주입력_DUKSAN 화면 유지보수",
      "실제원가\t원가결산\t월마감\t\t월별 제조원가 결산",
    ].join("\n");

    const rows = parseTaxonomyPasteRows(tsv, 4);
    expect(rows).toEqual([
      {
        levels: ["IT", "소프트웨어개발", "KSYSTEM", "견적입력"],
        description: "견적입력_DUKSAN 화면 유지보수",
      },
      {
        levels: ["IT", "소프트웨어개발", "KSYSTEM", "수주입력"],
        description: "수주입력_DUKSAN 화면 유지보수",
      },
      {
        levels: ["실제원가", "원가결산", "월마감"],
        description: "월별 제조원가 결산",
      },
    ]);
  });
});
