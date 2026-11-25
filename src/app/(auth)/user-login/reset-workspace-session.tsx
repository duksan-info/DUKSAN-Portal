"use client";

import { useEffect } from "react";

/**
 * 새로 로그인할 때만 활성 탭 위치(sessionStorage)를 초기화하여 첫 화면이 Home으로 열리게 하고,
 * 사용자가 열어 두었던 탭 목록(localStorage: erp_tabs)은 관리자 화면처럼 그대로 보존합니다.
 */
export function ResetWorkspaceSession() {
  useEffect(() => {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < sessionStorage.length; i++) {
        const key = sessionStorage.key(i);
        if (key && (key.startsWith("erp_active_tab:") || key.startsWith("erp_workspace_state:"))) {
          keysToRemove.push(key);
        }
      }
      for (const key of keysToRemove) {
        sessionStorage.removeItem(key);
      }
    } catch {}
  }, []);

  return null;
}
