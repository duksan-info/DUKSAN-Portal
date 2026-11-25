import { Metadata } from "next";
import { requirePageMenuPermission } from "@/lib/rbac-server";
import { OlapTestScreen } from "@/components/erp/screens/lab/olap-test-screen";

export const metadata: Metadata = {
  title: "DuksanBI-OLAP TEST",
};

export default async function OlapTestPage() {
  await requirePageMenuPermission(
    ["OLAP_TEST", "SIDE_SUB_OLAP_TEST", "PGM_OLAP_TEST"],
    { allowedPaths: ["/user-dashboard/lab/olap-test"] }
  );

  return (
    <div className="h-full w-full">
      <OlapTestScreen />
    </div>
  );
}
