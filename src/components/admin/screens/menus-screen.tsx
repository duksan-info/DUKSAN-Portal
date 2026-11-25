"use client";

import { ErpMenuManagementScreen } from "./erp-menu-management-screen";

/**
 * 시스템 메뉴 관리 (3-Tier ERP 메뉴 체계: 메뉴기능등록 ➔ 메뉴프로세스등록 ➔ 메뉴등록)
 */
export function MenusScreen({ refreshKey }: { refreshKey?: number }) {
  return <ErpMenuManagementScreen refreshKey={refreshKey} />;
}
