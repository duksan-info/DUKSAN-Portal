import { Metadata } from "next";
import { SystemCodesScreen } from "@/components/admin/screens/system-codes-screen";

export const metadata: Metadata = {
  title: "DuksanBI-시스템 정의 코드",
};

export default function UserSystemCodesPage() {
  return (
    <div className="h-full w-full p-2.5 overflow-y-auto bg-gray-50">
      <SystemCodesScreen />
    </div>
  );
}

