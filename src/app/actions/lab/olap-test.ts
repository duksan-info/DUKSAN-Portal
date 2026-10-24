"use server";

import { getPrisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export type OlapTestFilter = {
  year?: string;
  dimension?: string;
  metric?: string;
  searchKeyword?: string;
};

/**
 * OLAP 다차원 분석 데이터 조회 (서버 액션)
 */
export async function getOlapTestData(filter?: OlapTestFilter) {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return { success: false, error: "인증되지 않은 사용자입니다." };
  }

  // 추후 SQL Server Cube 쿼리 또는 Stored Procedure 연동 가능
  return {
    success: true,
    year: filter?.year || "2026",
    metric: filter?.metric || "SUM",
    dimension: filter?.dimension || "CATEGORY",
  };
}
