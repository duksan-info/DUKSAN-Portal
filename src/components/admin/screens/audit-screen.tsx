"use client";

import { useEffect, useState, useTransition } from "react";
import { FileClock, RefreshCw } from "lucide-react";
import { fetchAuditData } from "@/app/actions/admin-screens";

export function AuditScreen({ refreshKey }: { refreshKey?: number }) {
  const [events, setEvents] = useState<Array<{ id: string; action: string; actor: string; target: string; time: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();

  const loadData = () => {
    startTransition(async () => {
      try {
        const res = await fetchAuditData();
        setEvents(res);
      } catch (e) {
        console.error("감사 로그 로드 오류:", e);
      } finally {
        setLoading(false);
      }
    });
  };

  useEffect(() => {
    loadData();
  }, [refreshKey]);

  if (loading && events.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-[var(--muted)] space-y-3">
        <div className="size-8 rounded-full border-2 border-[var(--brand)] border-t-transparent animate-spin" />
        <p className="text-sm font-medium">감사 로그를 불러오는 중입니다...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-semibold text-[var(--brand)]">Governance</p>
          <h1 className="mt-1 text-3xl font-bold">보안 및 감사 로그</h1>
        </div>
        <button
          onClick={loadData}
          disabled={isPending}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-soft)] transition-colors cursor-pointer"
          title="감사 로그 새로고침"
        >
          <RefreshCw className={`size-3.5 ${isPending ? "animate-spin text-[var(--brand)]" : ""}`} />
          새로고침
        </button>
      </div>

      <section className="rounded-lg border border-[var(--line)] bg-[var(--surface)]">
        <div className="border-b border-[var(--line)] p-5">
          <h2 className="text-lg font-bold">최근 보안 이벤트</h2>
        </div>
        <div className="divide-y divide-[var(--line)]">
          {events.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--muted)]">기록된 감사 이벤트가 없습니다.</div>
          ) : (
            events.map((event) => (
              <div key={event.id} className="grid gap-4 p-5 md:grid-cols-[auto_1fr_auto] md:items-center">
                <div className="grid size-10 place-items-center rounded-lg bg-[var(--surface-soft)] text-[var(--brand)]">
                  <FileClock className="size-5" aria-hidden />
                </div>
                <div>
                  <p className="font-bold">{event.action}</p>
                  <p className="mt-1 text-sm leading-6 text-[var(--muted)]">{event.actor} · {event.target}</p>
                </div>
                <p className="text-sm font-semibold text-[var(--muted)]">{event.time}</p>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
