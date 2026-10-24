import { Metadata } from "next";
import { OlapTestScreen } from "@/components/erp/screens/lab/olap-test-screen";

export const metadata: Metadata = {
  title: "OLAP TEST | DuksanBI",
};

export default function OlapTestPage() {
  return (
    <div className="h-full w-full">
      <OlapTestScreen />
    </div>
  );
}
