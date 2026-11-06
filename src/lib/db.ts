import { PrismaClient } from "@/generated/prisma/client";
import { PrismaMssql } from "@prisma/adapter-mssql";
import { getCurrentUser } from "@/lib/auth";
import {
  getDatabaseOptions,
  getDatabaseDisplayName,
  extractDatabaseNameFromUrl,
  normalizeDatabaseKey,
  type DatabaseOption,
} from "./db-config";

export {
  getDatabaseOptions,
  getDatabaseDisplayName,
  extractDatabaseNameFromUrl,
  normalizeDatabaseKey,
  type DatabaseOption,
};

const globalForPrisma = globalThis as unknown as {
  prismaClients?: Map<string, PrismaClient>;
  prismaUrls?: Map<string, string>;
  prismaDefault?: PrismaClient;
  prismaDb2?: PrismaClient;
  prismaErp?: PrismaClient;
};

export function getPrisma(database: string = "default"): PrismaClient {
  const normalizedKey = normalizeDatabaseKey(database);

  if (!globalForPrisma.prismaClients) {
    globalForPrisma.prismaClients = new Map();
  }
  if (!globalForPrisma.prismaUrls) {
    globalForPrisma.prismaUrls = new Map();
  }

  let url = "";

  const dbNumMatch = normalizedKey.match(/^db(\d+)$/);
  if (dbNumMatch) {
    const num = dbNumMatch[1];
    url =
      process.env[`DATABASE_URL_${num}`] ||
      process.env[`DATABASE_${num}_URL`] ||
      process.env[`DATABASE_URL_DB${num}`] ||
      process.env.DATABASE_URL ||
      "";
  } else if (normalizedKey === "erpdb") {
    url = process.env.ERP_DATABASE_URL || process.env.DATABASE_URL || "";
  } else if (normalizedKey !== "default") {
    const dynamicKey = `DATABASE_URL_${normalizedKey.toUpperCase()}`;
    const fallbackDynamicKey = `${normalizedKey.toUpperCase()}_DATABASE_URL`;
    url =
      process.env[dynamicKey] ||
      process.env[fallbackDynamicKey] ||
      process.env.DATABASE_URL ||
      "";
  } else {
    url = process.env.DATABASE_URL || process.env.ERP_DATABASE_URL || "";
  }

  if (
    globalForPrisma.prismaClients.has(normalizedKey) &&
    globalForPrisma.prismaUrls.get(normalizedKey) === url
  ) {
    const cached = globalForPrisma.prismaClients.get(normalizedKey)!;
    if ("stdCostVersion" in cached) {
      return cached;
    }
  }

  if (!url) {
    throw new Error(`DATABASE_URL is missing for database key '${database}'`);
  }

  const adapter = new PrismaMssql(url);
  const client = new PrismaClient({ adapter });

  globalForPrisma.prismaClients.set(normalizedKey, client);
  globalForPrisma.prismaUrls.set(normalizedKey, url);

  // 이전 호환성 유지
  if (normalizedKey === "default") globalForPrisma.prismaDefault = client;
  if (normalizedKey === "db2") globalForPrisma.prismaDb2 = client;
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
