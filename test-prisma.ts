import { PrismaClient } from "./src/generated/prisma/index.js";
import { PrismaMssql } from "@prisma/adapter-mssql";
import sql from "mssql";

async function test() {
  try {
    const config = {
      server: "220.88.54.76",
      port: 21433,
      database: "DUKSAN",
      user: "genuine",
      password: "Duksan209#",
      options: {
        encrypt: true,
        trustServerCertificate: true
      }
    };
    
    console.log("Config:", config);
    const pool = new sql.ConnectionPool(config);
    console.log("Pool config:", pool.config);
    
    await pool.connect();
    console.log("Pool connected successfully");
    
    const adapter = new PrismaMssql(pool);
    const prisma = new PrismaClient({ adapter });
    
    console.log("Prisma initialized");
    
    const users = await prisma.user.findFirst();
    console.log("Users:", users);
    
  } catch (e: any) {
    console.error("ERROR:", e.message);
    console.error(e.stack);
  }
}

test();
