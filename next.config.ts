import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: process.env.ADMIN_PORTAL === "true" ? ".next-admin" : ".next",
};

export default nextConfig;
