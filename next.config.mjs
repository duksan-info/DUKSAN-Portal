/** @type {import("next").NextConfig} */
const nextConfig = {
  distDir: process.env.ADMIN_PORTAL === "true" ? ".next-admin" : ".next",
  cleanDistDir: false,
  productionBrowserSourceMaps: false,
  serverExternalPackages: [
    "@prisma/adapter-mssql",
    "mssql",
    "tedious",
    "nodemailer",
  ],
};

export default nextConfig;

