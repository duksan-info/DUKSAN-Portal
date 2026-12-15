import { config } from "dotenv";
import { getPrisma } from "../src/lib/db";

config({ path: ".env" });
config({ path: ".env.local", override: true });

async function main() {
  const prisma = getPrisma("default");

  // MSSQL 환경: 시스템 기본 설정값 확인 및 업서트
  await Promise.all(
    [
      ["serviceName", "DuksanPortal"],
      ["timeZone", "Asia/Seoul"],
      ["alertEmail", "ops@duksanbi.local"],
      ["sessionExpiry", "true"],
      ["auditLog", "true"],
      ["roleLimitedMenu", "true"],
    ].map(([key, value]) =>
      prisma.systemSetting.upsert({
        where: { key },
        update: { value },
        create: { key, value },
      }),
    ),
  );

  console.log("DuksanPortal seed completed successfully.");
}

main()
  .catch((error) => {
    console.error("Seed error:", error);
    process.exit(1);
  });
