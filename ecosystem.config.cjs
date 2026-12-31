const fs = require("node:fs");
const path = require("node:path");

/**
 * DUKSAN Portal Windows 운영서버 무중단 Blue-Green PM2 프로세스 설정 (ecosystem.config.cjs)
 *
 * 구조:
 *   1. duksan-portal-gateway (:3000 사용자 / :3001 관리자)
 *      - 외부 포트를 상시 유지하며 .bg-active-slot.json에 따라 활성 슬롯으로 0ms 라우팅
 *   2. Slot A 워커 (.slots/a): duksan-portal-user-a (:3100), duksan-portal-admin-a (:3101)
 *   3. Slot B 워커 (.slots/b): duksan-portal-user-b (:3200), duksan-portal-admin-b (:3201)
 */

const slotADir = path.join(__dirname, ".slots", "a");
const slotBDir = path.join(__dirname, ".slots", "b");
const logsDir = path.join(__dirname, "logs");

for (const d of [slotADir, slotBDir, logsDir]) {
  try {
    fs.mkdirSync(d, { recursive: true });
  } catch {}
}

// 루트 .env 변경 시 재시작만으로도 모든 슬롯에 최신 환경변수가 자동 동기화되도록 보장
const rootEnvFile = path.join(__dirname, ".env");
if (fs.existsSync(rootEnvFile)) {
  for (const d of [slotADir, slotBDir]) {
    try {
      fs.copyFileSync(rootEnvFile, path.join(d, ".env"));
    } catch {}
  }
}

const nextBin = path.join(__dirname, "node_modules", "next", "dist", "bin", "next");

function createSlotApps(slot, userPort, adminPort, slotDir) {
  return [
    {
      name: `duksan-portal-user-${slot}`,
      script: nextBin,
      args: `start -p ${userPort} -H 127.0.0.1`,
      cwd: slotDir,
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      watch: false,
      max_memory_restart: "1G",
      env: {
        NODE_ENV: "production",
        APP_ENV: "production",
        ADMIN_PORTAL: "false",
        PORT: String(userPort),
      },
      output: path.join(logsDir, `user-${slot}-out.log`),
      error: path.join(logsDir, `user-${slot}-error.log`),
      log_date_format: "YYYY-MM-DD HH:mm:ss",
    },
    {
      name: `duksan-portal-admin-${slot}`,
      script: nextBin,
      args: `start -p ${adminPort} -H 127.0.0.1`,
      cwd: slotDir,
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      watch: false,
      max_memory_restart: "1G",
      env: {
        NODE_ENV: "production",
        APP_ENV: "production",
        ADMIN_PORTAL: "true",
        PORT: String(adminPort),
      },
      output: path.join(logsDir, `admin-${slot}-out.log`),
      error: path.join(logsDir, `admin-${slot}-error.log`),
      log_date_format: "YYYY-MM-DD HH:mm:ss",
    },
  ];
}

module.exports = {
  apps: [
    {
      name: "duksan-portal-gateway",
      script: path.join(__dirname, "scripts", "bg-gateway.cjs"),
      cwd: __dirname,
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      watch: false,
      max_memory_restart: "300M",
      env: {
        NODE_ENV: "production",
        BG_USER_PORT: "3000",
        BG_ADMIN_PORT: "3001",
      },
      output: path.join(logsDir, "gateway-out.log"),
      error: path.join(logsDir, "gateway-error.log"),
      log_date_format: "YYYY-MM-DD HH:mm:ss",
    },
    ...createSlotApps("a", 3100, 3101, slotADir),
    ...createSlotApps("b", 3200, 3201, slotBDir),
  ],
};
