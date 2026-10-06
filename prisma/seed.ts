import { config } from "dotenv";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { hashPassword } from "../src/lib/password";

config({ path: ".env" });
config({ path: ".env.local", override: true });

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is not set.");
}

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

async function main() {
  const adminEmail = (process.env.ADMIN_EMAIL ?? "admin@duksanbi.local").toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD ?? "admin1234";

  await prisma.user.upsert({
    where: { email: adminEmail },
    update: {
      name: "Admin User",
      passwordHash: hashPassword(adminPassword),
      role: "ADMIN",
      status: "ACTIVE",
    },
    create: {
      email: adminEmail,
      name: "Admin User",
      passwordHash: hashPassword(adminPassword),
      role: "ADMIN",
      status: "ACTIVE",
    },
  });

  await prisma.user.upsert({
    where: { email: "ops@duksanbi.local" },
    update: {
      name: "Operations Lead",
      role: "OPERATOR",
      status: "ACTIVE",
      passwordHash: hashPassword("operator1234"),
    },
    create: {
      email: "ops@duksanbi.local",
      name: "Operations Lead",
      role: "OPERATOR",
      status: "ACTIVE",
      passwordHash: hashPassword("operator1234"),
      lastSeenAt: new Date(Date.now() - 25 * 60 * 1000),
    },
  });

  await prisma.user.upsert({
    where: { email: "finance@duksanbi.local" },
    update: {
      name: "Finance Manager",
      role: "VIEWER",
      status: "INVITED",
      passwordHash: hashPassword("viewer1234"),
    },
    create: {
      email: "finance@duksanbi.local",
      name: "Finance Manager",
      role: "VIEWER",
      status: "INVITED",
      passwordHash: hashPassword("viewer1234"),
    },
  });

  await prisma.revenueChannel.deleteMany();
  await prisma.revenueChannel.createMany({
    data: [
      { channel: "웹 스토어", orders: 1248, conversionRate: "7.40", revenueKrw: BigInt(38400000), status: "정상" },
      { channel: "파트너 API", orders: 982, conversionRate: "5.90", revenueKrw: BigInt(27100000), status: "정상" },
      { channel: "B2B 계약", orders: 184, conversionRate: "18.20", revenueKrw: BigInt(18700000), status: "정상" },
    ],
  });

  await prisma.auditEvent.deleteMany();
  await prisma.auditEvent.createMany({
    data: [
      {
        action: "로그인 성공",
        actorEmail: adminEmail,
        target: "관리자 콘솔",
        createdAt: new Date(Date.now() - 10 * 60 * 1000),
      },
      {
        action: "사용자 초대 생성",
        actorEmail: "ops@duksanbi.local",
        target: "finance@duksanbi.local",
        createdAt: new Date(Date.now() - 42 * 60 * 1000),
      },
      {
        action: "보안 정책 조회",
        actorEmail: adminEmail,
        target: "시스템 설정",
        createdAt: new Date(Date.now() - 60 * 60 * 1000),
      },
    ],
  });

  await Promise.all(
    [
      ["serviceName", "DuksanBI"],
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
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
