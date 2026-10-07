import { Construction } from "lucide-react";

export function ComingSoon({ menuCode }: { menuCode: string }) {
  return (
    <div className="h-[70vh] flex flex-col items-center justify-center">
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-12 flex flex-col items-center text-center shadow-lg max-w-lg w-full">
        <div className="size-20 bg-[var(--brand)]/10 text-[var(--brand)] rounded-full flex items-center justify-center mb-6">
          <Construction className="size-10" />
        </div>
        <h2 className="text-2xl font-bold text-[var(--foreground)] mb-2">
          준비 중인 화면입니다
        </h2>
        <p className="text-[var(--muted)] mb-6">
          해당 메뉴 ({menuCode})는 현재 데이터를 연동하여 화면을 개발하고 있습니다. 
          조금만 기다려주세요!
        </p>
        <button className="px-6 py-2 rounded-lg bg-[var(--surface-soft)] hover:bg-[var(--line)] text-[var(--foreground)] border border-[var(--line)] transition-colors">
          돌아가기
        </button>
      </div>
    </div>
  );
}
