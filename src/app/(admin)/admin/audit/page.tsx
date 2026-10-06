import { FileClock } from "lucide-react";
import { getAuditEvents } from "@/lib/admin-data";

export default async function AuditPage() {
  const events = await getAuditEvents();

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-semibold text-[var(--brand)]">Governance</p>
        <h1 className="mt-1 text-3xl font-bold">감사 로그</h1>
      </div>

      <section className="rounded-lg border border-[var(--line)] bg-[var(--surface)]">
        <div className="border-b border-[var(--line)] p-5">
          <h2 className="text-lg font-bold">최근 보안 이벤트</h2>
        </div>
        <div className="divide-y divide-[var(--line)]">
          {events.map((event) => (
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
          ))}
        </div>
      </section>
    </div>
  );
}
