/**
 * DuksanBI Windows 운영서버 PM2 프로세스 설정 파일 (ecosystem.config.cjs)
 *
 * - Windows 환경에서 cmd.exe 래퍼 없이 Node.js가 직접 Next.js 바이너리를 실행하도록 구성하여
 *   무중단 재시작(pm2 restart), 메모리 관리, 로그 롤링 및 Windows 부팅 자동 시작이 안정적으로 동작합니다.
 * - 사용자 포털(:3000 -> .next)과 관리자 포털(:3001 -> .next-admin)이 독립 프로세스로 구동됩니다.
 */
module.exports = {
  apps: [
    {
      name: "duksanbi-user",
      script: "./node_modules/next/dist/bin/next",
      args: "start -p 3000",
      cwd: __dirname,
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      watch: false,
      max_memory_restart: "1G",
      env: {
        NODE_ENV: "production",
        APP_ENV: "production",
        ADMIN_PORTAL: "false",
        PORT: "3000",
      },
      output: "./logs/user-out.log",
      error: "./logs/user-error.log",
      log_date_format: "YYYY-MM-DD HH:mm:ss",
    },
    {
      name: "duksanbi-admin",
      script: "./node_modules/next/dist/bin/next",
      args: "start -p 3001",
      cwd: __dirname,
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      watch: false,
      max_memory_restart: "1G",
      env: {
        NODE_ENV: "production",
        APP_ENV: "production",
        ADMIN_PORTAL: "true",
        PORT: "3001",
      },
      output: "./logs/admin-out.log",
      error: "./logs/admin-error.log",
      log_date_format: "YYYY-MM-DD HH:mm:ss",
    },
  ],
};

