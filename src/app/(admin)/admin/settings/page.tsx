import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Save, Settings } from "lucide-react";
import { getSystemSettings, saveSystemSettings } from "@/lib/admin-data";

type SettingsPageProps = {
  searchParams?: Promise<{
    saved?: string;
  }>;
};

async function saveSettings(formData: FormData) {
  "use server";

  await saveSystemSettings({
    serviceName: String(formData.get("serviceName") ?? "YHParkSoft"),
    timeZone: String(formData.get("timeZone") ?? "Asia/Seoul"),
    alertEmail: String(formData.get("alertEmail") ?? "ops@yhparksoft.local"),
    sessionExpiry: formData.get("sessionExpiry") === "on" ? "true" : "false",
    auditLog: formData.get("auditLog") === "on" ? "true" : "false",
    roleLimitedMenu: formData.get("roleLimitedMenu") === "on" ? "true" : "false",
  });

  revalidatePath("/admin/settings");
  redirect("/admin/settings?saved=1");
}

export default async function SettingsPage({ searchParams }: SettingsPageProps) {
  const [params, settings] = await Promise.all([searchParams, getSystemSettings()]);
  const saved = params?.saved === "1";

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-semibold text-[var(--brand)]">Configuration</p>
        <h1 className="mt-1 text-3xl font-bold">시스템 설정</h1>
      </div>

      <form action={saveSettings} className="grid gap-6 xl:grid-cols-[1fr_0.75fr]">
        <section className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-5">
          <div className="mb-6 flex items-center gap-3">
            <div className="grid size-10 place-items-center rounded-lg bg-[var(--surface-soft)] text-[var(--brand)]">
              <Settings className="size-5" aria-hidden />
            </div>
            <div>
              <h2 className="text-lg font-bold">운영 기본값</h2>
              <p className="text-sm text-[var(--muted)]">관리자 콘솔의 기본 운영 정책입니다.</p>
            </div>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <label className="block">
              <span className="text-sm font-semibold">서비스 이름</span>
              <input
                name="serviceName"
                className="mt-2 h-11 w-full rounded-lg border border-[var(--line)] px-3 outline-none focus:border-[var(--brand)] focus:ring-4 focus:ring-[rgba(15,118,110,0.12)]"
                defaultValue={settings.serviceName ?? "YHParkSoft"}
              />
            </label>
            <label className="block">
              <span className="text-sm font-semibold">기본 시간대</span>
              <select
                name="timeZone"
                className="mt-2 h-11 w-full rounded-lg border border-[var(--line)] bg-white px-3 outline-none focus:border-[var(--brand)] focus:ring-4 focus:ring-[rgba(15,118,110,0.12)]"
                defaultValue={settings.timeZone ?? "Asia/Seoul"}
              >
                <option>Asia/Seoul</option>
                <option>UTC</option>
                <option>America/Los_Angeles</option>
              </select>
            </label>
            <label className="block md:col-span-2">
              <span className="text-sm font-semibold">알림 이메일</span>
              <input
                name="alertEmail"
                className="mt-2 h-11 w-full rounded-lg border border-[var(--line)] px-3 outline-none focus:border-[var(--brand)] focus:ring-4 focus:ring-[rgba(15,118,110,0.12)]"
                defaultValue={settings.alertEmail ?? "ops@yhparksoft.local"}
              />
            </label>
          </div>
        </section>

        <section className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-5">
          <h2 className="text-lg font-bold">보안 정책</h2>
          <div className="mt-5 space-y-4">
            {[
              ["sessionExpiry", "관리자 세션 8시간 만료"],
              ["auditLog", "민감 작업 감사 로그 기록"],
              ["roleLimitedMenu", "역할 기반 관리자 메뉴 제한"],
            ].map(([name, label]) => (
              <label key={name} className="flex items-center justify-between gap-4 rounded-lg border border-[var(--line)] p-3">
                <span className="text-sm font-semibold">{label}</span>
                <input
                  name={name}
                  type="checkbox"
                  defaultChecked={settings[name] !== "false"}
                  className="size-4 accent-[var(--brand)]"
                />
              </label>
            ))}
          </div>

          {saved ? (
            <p className="mt-5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-700">
              설정이 저장되었습니다.
            </p>
          ) : null}

          <button className="mt-6 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[var(--brand)] px-4 text-sm font-bold text-white hover:bg-[var(--brand-strong)]">
            <Save className="size-4" aria-hidden />
            저장
          </button>
        </section>
      </form>
    </div>
  );
}
