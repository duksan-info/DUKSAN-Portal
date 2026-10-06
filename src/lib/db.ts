import { PrismaClient } from "@/generated/prisma/client";
import { PrismaMssql } from "@prisma/adapter-mssql";

const globalForPrisma = globalThis as unknown as {
  prismaDefault?: PrismaClient;
  prismaDb2?: PrismaClient;
  prismaErp?: PrismaClient;
};

export function getPrisma(database: string = "default") {
  if (database === "db2") {
    if (!globalForPrisma.prismaDb2) {
      if (!process.env.DATABASE_URL_2) throw new Error("DATABASE_URL_2 is missing");
      const adapter = new PrismaMssql(process.env.DATABASE_URL_2);
      globalForPrisma.prismaDb2 = new PrismaClient({ adapter });
    }
    return globalForPrisma.prismaDb2;
  }
  
  if (database === "erpdb") {
    if (!globalForPrisma.prismaErp) {
      if (!process.env.ERP_DATABASE_URL) throw new Error("ERP_DATABASE_URL is missing");
      const adapter = new PrismaMssql(process.env.ERP_DATABASE_URL);
      globalForPrisma.prismaErp = new PrismaClient({ adapter });
    }
    return globalForPrisma.prismaErp;
  }

  if (!globalForPrisma.prismaDefault) {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is missing");
    const adapter = new PrismaMssql(process.env.DATABASE_URL);
    globalForPrisma.prismaDefault = new PrismaClient({ adapter });
  }
  return globalForPrisma.prismaDefault;
}

export const prisma = getPrisma();
