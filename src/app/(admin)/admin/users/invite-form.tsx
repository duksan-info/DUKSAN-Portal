"use client";

import { useState, useTransition } from "react";
import { MailPlus, X, Loader2, Check } from "lucide-react";
import { inviteUser } from "@/app/actions/admin-users";

export function InviteUserForm() {
  const [isOpen, setIsOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  async function handleInvite(formData: FormData) {
    setMessage(null);
    startTransition(async () => {
      try {
        const result = await inviteUser(formData);
        if (result.success) {
          setMessage({ type: "success", text: "초대되었습니다." });
          setTimeout(() => {
            setIsOpen(false);
            setMessage(null);
          }, 2000);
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
        <MailPlus className="size-4" aria-hidden />
        초대
      </button>
    );
  }

  return (
    <div className="relative z-10 bg-[var(--surface)] border border-[var(--line)] rounded-lg p-4 shadow-lg min-w-[320px]">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-bold text-sm">사용자 초대</h3>
        <button 
          onClick={() => setIsOpen(false)}
          className="text-[var(--muted)] hover:text-white transition-colors"
        >
          <X className="size-4" />
        </button>
      </div>

      <form action={handleInvite} className="space-y-3 text-sm">
        <div>
          <label htmlFor="email" className="block text-xs font-semibold text-[var(--muted)] mb-1">
            이메일
          </label>
          <input
            type="email"
            id="email"
            name="email"
            required
            autoFocus
            disabled={isPending || message?.type === "success"}
            placeholder="user@example.com"
            className="w-full h-9 bg-[var(--surface-soft)] border border-[var(--line)] rounded px-3 focus:outline-none focus:border-[var(--brand)]"
          />
        </div>

        <div>
          <label htmlFor="role" className="block text-xs font-semibold text-[var(--muted)] mb-1">
            역할
          </label>
          <select
            id="role"
            name="role"
            disabled={isPending || message?.type === "success"}
            className="w-full h-9 bg-[var(--surface-soft)] border border-[var(--line)] rounded px-3 focus:outline-none focus:border-[var(--brand)]"
          >
            <option value="USER">일반 사용자 (USER)</option>
            <option value="VIEWER">뷰어 (VIEWER)</option>
            <option value="OPERATOR">운영자 (OPERATOR)</option>
            <option value="ADMIN">최고 관리자 (ADMIN)</option>
          </select>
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
          className="w-full h-9 bg-[var(--brand)] hover:bg-[var(--brand-strong)] disabled:opacity-50 text-white font-bold rounded flex items-center justify-center gap-2 transition-colors"
        >
          {isPending ? <Loader2 className="size-4 animate-spin" /> : "초대 발송"}
        </button>
      </form>
    </div>
  );
}
