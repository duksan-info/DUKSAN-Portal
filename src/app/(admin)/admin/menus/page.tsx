import { MenusScreen } from "@/components/admin/screens/menus-screen";

export const metadata = {
  title: "메뉴 트리 구성 | DuksanBI Admin",
  description: "사이드바 및 상단 메뉴 트리 계층 구조 관리",
};

export default function AdminMenusPage() {
  return <MenusScreen />;
}
