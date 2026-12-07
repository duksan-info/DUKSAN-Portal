import { Metadata } from "next";
import { requirePageMenuPermission } from "@/lib/rbac-server";
import { IncomeStatementForm } from "./income-statement-form";

export const metadata: Metadata = {
  title: "DUKSAN Portal-손익계산서 입력",
  description: "월별 손익계산서를 입력하고 관리합니다.",
};

export default async function IncomeStatementInputPage() {
  await requirePageMenuPermission(
    ["SIDE_SUB_INCOME_STATEMENT_INPUT", "P_FIN_INC_02"],
    { allowedPaths: ["/user-dashboard/settlement/income-statement-input"] }
  );

  return (
    <div className="max-w-5xl mx-auto py-8 px-4 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col space-y-2">
        <h1 className="text-2xl font-bold tracking-tight text-gray-900">손익계산서 입력</h1>
        <p className="text-gray-500">
          해당 월의 매출, 원가, 비용 등을 입력하여 손익을 등록합니다.
        </p>
      </div>

      <IncomeStatementForm />
    </div>
  );
}
