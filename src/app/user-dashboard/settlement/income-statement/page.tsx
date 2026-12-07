import { Metadata } from "next";
import { requirePageMenuPermission } from "@/lib/rbac-server";
import { IncomeStatementViewer } from "./income-statement-viewer";

export const metadata: Metadata = {
  title: "DUKSAN Portal-손익계산서 조회",
  description: "월별 손익계산서 데이터를 연도별로 조회합니다.",
};

export default async function IncomeStatementPage() {
  await requirePageMenuPermission(
    ["SIDE_SUB_INCOME_STATEMENT", "P_FIN_INC_01"],
    { allowedPaths: ["/user-dashboard/settlement/income-statement"] }
  );

  return (
    <div className="max-w-7xl mx-auto py-8 px-4 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col space-y-2">
        <h1 className="text-2xl font-bold tracking-tight text-gray-900">손익계산서 조회</h1>
        <p className="text-gray-500">
          연도별 매출 및 이익 추이를 표와 차트로 한눈에 파악하세요.
        </p>
      </div>

      <IncomeStatementViewer />
    </div>
  );
}
