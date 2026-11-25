"use server";

import { verifyMenuPermission } from "@/lib/rbac-server";

export type OlapTestFilter = {
  year?: string;
  dimension?: string;
  metric?: string;
  searchKeyword?: string;
};

/**
 * OLAP 다차원 분석 데이터 조회 (서버 액션 — OLAP_TEST 메뉴 권한 검증 필수)
 */
export async function getOlapTestData(filter?: OlapTestFilter) {
  const perm = await verifyMenuPermission(
    ["OLAP_TEST", "SIDE_SUB_OLAP_TEST", "PGM_OLAP_TEST"],
    { allowedPaths: ["/user-dashboard/lab/olap-test"] }
  );
  if (!perm.ok) {
    return { success: false, error: perm.error };
  }

  // 추후 SQL Server Cube 쿼리 또는 Stored Procedure 연동 가능
  return {
    success: true,
    year: filter?.year || "2026",
    metric: filter?.metric || "SUM",
    dimension: filter?.dimension || "CATEGORY",
  };
}
