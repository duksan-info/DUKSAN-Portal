"use client";

import { useState, useTransition } from "react";
import { Plus, X, Loader2, Check } from "lucide-react";
import { createMenu } from "@/app/actions/admin-menus";

export function MenuForm({ menus }: { menus: any[] }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  async function handleCreate(formData: FormData) {
    setMessage(null);
    startTransition(async () => {
      try {
        const result = await createMenu(formData);
        if (result.success) {
          setMessage({ type: "success", text: "메뉴가 생성되었습니다." });
          setTimeout(() => {
            setIsOpen(false);
            setMessage(null);
          }, 1500);
        } else {
          setMessage({ type: "error", text: result.error || "오류가 발생했습니다." });
        }
      } catch (err) {
        setMessage({ type: "error", text: "서버 오류가 발생했습니다." });
      }
    });
  }

  if (!isOpen) {
    return (
      <button 
        onClick={() => setIsOpen(true)}
        className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[var(--brand)] px-4 text-sm font-bold text-white hover:bg-[var(--brand-strong)] transition-colors"
      >
        <Plus className="size-4" />
        새 메뉴 등록
      </button>
    );
  }

  return (
    <div className="absolute right-0 top-0 z-10 bg-[var(--surface)] border border-[var(--line)] rounded-lg p-4 shadow-xl w-[360px]">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-bold text-sm">새 메뉴 등록</h3>
        <button 
          onClick={() => setIsOpen(false)}
          className="text-[var(--muted)] hover:text-white transition-colors"
        >
          <X className="size-4" />
        </button>
      </div>

      <form action={handleCreate} className="space-y-3 text-sm">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[var(--muted)] mb-1">코드 (영문)</label>
            <input name="code" required className="w-full h-9 bg-[var(--surface-soft)] border border-[var(--line)] rounded px-3" placeholder="예: TOP_NEW" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[var(--muted)] mb-1">메뉴명 (표시용)</label>
            <input name="name" required className="w-full h-9 bg-[var(--surface-soft)] border border-[var(--line)] rounded px-3" placeholder="예: 신규화면" />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[var(--muted)] mb-1">타입</label>
          <select name="type" className="w-full h-9 bg-[var(--surface-soft)] border border-[var(--line)] rounded px-3">
            <option value="TOP_MAIN">TOP_MAIN (상단 메인)</option>
            <option value="TOP_SUB">TOP_SUB (상단 서브)</option>
            <option value="SIDE_MAIN">SIDE_MAIN (측면 메인)</option>
            <option value="SIDE_SUB">SIDE_SUB (측면 서브)</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[var(--muted)] mb-1">상위 메뉴 코드 (선택)</label>
          <select name="parentId" className="w-full h-9 bg-[var(--surface-soft)] border border-[var(--line)] rounded px-3">
            <option value="">없음 (최상위)</option>
            {menus.filter(m => m.type.includes('MAIN')).map(m => (
              <option key={m.id} value={m.code}>{m.name} ({m.code})</option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[var(--muted)] mb-1">경로 (선택)</label>
            <input name="path" className="w-full h-9 bg-[var(--surface-soft)] border border-[var(--line)] rounded px-3" placeholder="/..." />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[var(--muted)] mb-1">정렬순서</label>
            <input name="sortOrder" type="number" defaultValue={0} className="w-full h-9 bg-[var(--surface-soft)] border border-[var(--line)] rounded px-3" />
          </div>
        </div>

        {message && (
          <div className={`p-2 rounded text-xs font-semibold flex items-center gap-1.5 ${message.type === "success" ? "bg-teal-500/10 text-teal-400" : "bg-red-500/10 text-red-400"}`}>
            {message.type === "success" && <Check className="size-3" />}
            {message.text}
          </div>
        )}

        <button
          type="submit"
          disabled={isPending || message?.type === "success"}
          className="w-full h-9 mt-2 bg-[var(--brand)] hover:bg-[var(--brand-strong)] disabled:opacity-50 text-white font-bold rounded flex items-center justify-center gap-2"
        >
          {isPending ? <Loader2 className="size-4 animate-spin" /> : "등록하기"}
        </button>
      </form>
    </div>
  );
}
