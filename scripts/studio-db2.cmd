@echo off
set "DATABASE_URL=postgresql://duksanbi:duksanbi_dev@127.0.0.1:55432/duksanbi_admin_2?schema=public"
npx prisma studio --port 5556
