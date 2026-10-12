import { PrismaClient } from "@/generated/prisma/client";
import { PrismaMssql } from "@prisma/adapter-mssql";
import { getCurrentUser } from "@/lib/auth";

export { 
  getDatabaseOptions, 
  getDatabaseDisplayName, 
  extractDatabaseNameFromUrl,
  type DatabaseOption 
} from "./db-config";

const globalForPrisma = globalThis as unknown as {
  prismaClients?: Map<string, PrismaClient>;
  prismaDefault?: PrismaClient;
  prismaDb2?: PrismaClient;
  prismaErp?: PrismaClient;
};

export function getPrisma(database: string = "default"): PrismaClient {
  const normalizedKey = (database || "default").toLowerCase().trim();

  if (!globalForPrisma.prismaClients) {
    globalForPrisma.prismaClients = new Map();
  }

  if (globalForPrisma.prismaClients.has(normalizedKey)) {
    return globalForPrisma.prismaClients.get(normalizedKey)!;
  }

  let url = "";

  if (normalizedKey === "db2" || normalizedKey === "secondary") {
    url = process.env.DATABASE_URL_2 || process.env.DATABASE_URL || "";
  } else if (normalizedKey === "erpdb") {
    url = process.env.ERP_DATABASE_URL || process.env.DATABASE_URL || "";
  } else {
    // 동적 환경변수 지원 (예: DATABASE_URL_DEV 등)
    const dynamicKey = `DATABASE_URL_${normalizedKey.toUpperCase()}`;
    const fallbackDynamicKey = `${normalizedKey.toUpperCase()}_DATABASE_URL`;
    url = process.env[dynamicKey] || process.env[fallbackDynamicKey] || process.env.DATABASE_URL || process.env.ERP_DATABASE_URL || "";
  }

  if (!url) {
    throw new Error(`DATABASE_URL is missing for database key '${database}'`);
  }

  const adapter = new PrismaMssql(url);
  const client = new PrismaClient({ adapter });

  globalForPrisma.prismaClients.set(normalizedKey, client);

  // 이전 호환성 유지
  if (normalizedKey === "default") globalForPrisma.prismaDefault = client;
  if (normalizedKey === "db2" || normalizedKey === "secondary") globalForPrisma.prismaDb2 = client;
  if (normalizedKey === "erpdb") globalForPrisma.prismaErp = client;

  return client;
}

export async function getSessionPrisma(): Promise<PrismaClient> {
  try {
    const user = await getCurrentUser();
    if (user?.database) {
      return getPrisma(user.database);
    }
  } catch {}
  return getPrisma("default");
}

export const prisma = getPrisma("default");
