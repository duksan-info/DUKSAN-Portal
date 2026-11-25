import { redirect } from "next/navigation";

/**
 * 시스템 정의 코드(SYS_CODE_001)는 관리자 콘솔(:3001) 전용이므로
 * 사용자 포털(:3000)에서 직접 URL로 접근 시 차단하고 대시보드 홈으로 리다이렉트합니다.
 */
export default function UserSystemCodesPage() {
  redirect("/user-dashboard?error=admin_only");
}
