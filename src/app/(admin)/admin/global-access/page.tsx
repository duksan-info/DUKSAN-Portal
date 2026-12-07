import type { Metadata } from "next";
import { GlobalAccessScreen } from "@/components/admin/screens/global-access-screen";

export const metadata: Metadata = {
  title: "DUKSAN Portal-글로벌 포털 접근 권한",
};

export default function AdminGlobalAccessPage() {
  return <GlobalAccessScreen />;
}
