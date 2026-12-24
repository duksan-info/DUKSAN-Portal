"use client";

import { useState, useTransition } from "react";
import { addTeamWorkCategory, type WorkBoardDto } from "@/app/actions/it/it-worklog-actions";

/** 부서 업무 구분 추가. 추가하면 업무일지와 처리예정에서 바로 고를 수 있습니다. */
export function WorkCategoryForm({
  board,
  onClose,
  onAdded,
}: {
  board: WorkBoardDto;
  onClose: () => void;
  onAdded: (message: string) => void;
}) {
  const [unitWork, setUnitWork] = useState("");
  const [categoryName, setCategoryName] = useState("");
  const [remark, setRemark] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const groups = [...new Set(board.categories.map((c) => c.group).filter(Boolean))];
  const field = "px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-indigo-500";

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        startTransition(async () => {
          try {
            const res = await addTeamWorkCategory({ unitWork, categoryName, remark });
            if (res.success) onAdded(`'${res.category.group} / ${res.category.name}' 구분을 추가했습니다.`);
            else setError(res.error);
          } catch {
            setError("서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.");
          }
        });
      }}
      className="mx-3 md:mx-4 mt-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 flex flex-wrap items-center gap-2"
    >
      <span className="text-xs font-bold text-slate-800">업무 구분 추가</span>
      <input aria-label="새 분야" list="work-category-groups" autoFocus value={unitWork} onChange={(e) => setUnitWork(e.target.value)} placeholder="분야 (예: 전산기획)" className={`${field} w-44`} />
      <datalist id="work-category-groups">
        {groups.map((g) => (
          <option key={g} value={g} />
        ))}
      </datalist>
      <input aria-label="새 구분" value={categoryName} onChange={(e) => setCategoryName(e.target.value)} placeholder="구분 (예: 그룹웨어)" className={`${field} w-44`} />
      <input aria-label="새 구분 설명" value={remark} onChange={(e) => setRemark(e.target.value)} placeholder="설명 (안 적어도 됩니다)" className={`${field} flex-1 min-w-40`} />
      <button
        type="submit"
        disabled={isPending || !unitWork.trim() || !categoryName.trim()}
        className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
      >
        {isPending ? "추가하는 중" : "추가"}
      </button>
      <button type="button" onClick={onClose} className="px-2 py-1.5 text-xs font-semibold text-slate-600 hover:underline cursor-pointer">
        닫기
      </button>
      {error && (
        <p role="alert" className="w-full text-xs font-semibold text-rose-700">
          {error}
        </p>
      )}
    </form>
  );
}
