import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: process.env.ADMIN_PORTAL === "true" ? ".next-admin" : ".next",
  cleanDistDir: false,
  serverExternalPackages: [
    "@prisma/adapter-mssql",
    "mssql",
    "tedious",
    "nodemailer",
  ],
};

export default nextConfig;
