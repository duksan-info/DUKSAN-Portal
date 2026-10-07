import { PrismaClient } from "@/generated/prisma/client";
import { PrismaMssql } from "@prisma/adapter-mssql";
import { getCurrentUser } from "@/lib/auth";

const globalForPrisma = globalThis as unknown as {
  prismaDefault?: PrismaClient;
  prismaDb2?: PrismaClient;
  prismaErp?: PrismaClient;
};

export function getDatabaseDisplayName(database: string = "default"): string {
  if (database === "db2" || database === "secondary") {
    return "보조 DB (DuksanBI 2)";
  }
  return "기본 DB (DUKSAN)";
}

export function getPrisma(database: string = "default"): PrismaClient {
  const normalizedKey = (database || "default").toLowerCase().trim();

  if (normalizedKey === "db2" || normalizedKey === "secondary") {
    if (!globalForPrisma.prismaDb2) {
      const url = process.env.DATABASE_URL_2 || process.env.DATABASE_URL || "";
      const adapter = new PrismaMssql(url);
      globalForPrisma.prismaDb2 = new PrismaClient({ adapter });
    }
    return globalForPrisma.prismaDb2;
  }
  
  if (normalizedKey === "erpdb") {
    if (!globalForPrisma.prismaErp) {
      const url = process.env.ERP_DATABASE_URL || process.env.DATABASE_URL || "";
      const adapter = new PrismaMssql(url);
      globalForPrisma.prismaErp = new PrismaClient({ adapter });
    }
    return globalForPrisma.prismaErp;
  }

  if (!globalForPrisma.prismaDefault) {
    const url = process.env.DATABASE_URL || process.env.ERP_DATABASE_URL || "";
    if (!url) throw new Error("DATABASE_URL is missing");
    const adapter = new PrismaMssql(url);
    globalForPrisma.prismaDefault = new PrismaClient({ adapter });
  }
  return globalForPrisma.prismaDefault;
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
