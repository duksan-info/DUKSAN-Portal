import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const toneClassNames = {
  brand: "bg-teal-50 text-teal-700",
  blue: "bg-blue-50 text-blue-700",
  amber: "bg-amber-50 text-amber-700",
  accent: "bg-rose-50 text-rose-700",
};

export function MetricCard({
  title,
  value,
  change,
  icon: Icon,
  tone,
}: {
  title: string;
  value: string;
  change: string;
  icon: LucideIcon;
  tone: keyof typeof toneClassNames;
}) {
  return (
    <div className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-[var(--muted)]">{title}</p>
          <p className="mt-3 text-3xl font-bold">{value}</p>
        </div>
        <div className={cn("grid size-10 place-items-center rounded-lg", toneClassNames[tone])}>
          <Icon className="size-5" aria-hidden />
        </div>
      </div>
      <p className="mt-5 text-sm font-bold text-[var(--brand)]">{change}</p>
    </div>
  );
}
