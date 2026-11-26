import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFileSync } from 'child_process';

/**
 * DuksanBI 선(先)빌드 패키징 및 운영서버 무빌드 고속 배포 유틸리티
 *
 * 명령어:
 *   node scripts/prebuilt-bundle.mjs clean-before-build
 *   node scripts/prebuilt-bundle.mjs pack
 *   node scripts/prebuilt-bundle.mjs verify
 *   node scripts/prebuilt-bundle.mjs get-active-slot
 *   node scripts/prebuilt-bundle.mjs get-next-slot
 *   node scripts/prebuilt-bundle.mjs prepare-slot <a|b> [--from-local]
 *   node scripts/prebuilt-bundle.mjs wait-slot-healthy <a|b>
 *   node scripts/prebuilt-bundle.mjs activate-slot <a|b>
 *   node scripts/prebuilt-bundle.mjs cleanup
 */

const ROOT = process.cwd();
const ARCHIVE_PATH = path.join(ROOT, 'deploy', 'prebuilt-dist.tar.gz');
const MANIFEST_PATH = path.join(ROOT, 'deploy', 'prebuilt-manifest.json');
const PACK_STAGE_DIR = path.join(ROOT, '.prebuilt-stage');
const SLOTS_ROOT = path.join(ROOT, '.slots');
const ACTIVE_SLOT_FILE = path.join(ROOT, '.bg-active-slot.json');

const SLOT_PORTS = {
  a: { userPort: 3100, adminPort: 3101 },
  b: { userPort: 3200, adminPort: 3201 },
};

const EXCLUDED_NEXT_TOP_ENTRIES = new Set([
  'cache',
  'dev',
  'diagnostics',
  'trace',
  'trace-build',
  'lock',
]);

function normalizeRel(p) {
  return p.split(path.sep).join('/');
}

function collectFilesSorted(dirPath, filterFn = () => true, out = []) {
  if (!fs.existsSync(dirPath)) return out;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    const rel = normalizeRel(path.relative(ROOT, full));
    if (!filterFn(rel, entry)) continue;
    let lstat;
    try {
      lstat = fs.lstatSync(full);
    } catch {
      continue;
    }
    if (lstat.isSymbolicLink()) continue;
    if (lstat.isDirectory()) {
      collectFilesSorted(full, filterFn, out);
    } else if (lstat.isFile()) {
      out.push({ full, rel });
    }
  }
  return out;
}

export function computeSourceHash() {
  const hash = crypto.createHash('sha256');
  const rootConfigFiles = [
    'package.json',
    'package-lock.json',
    'next.config.ts',
    'tsconfig.json',
    'postcss.config.mjs',
  ];

  for (const rel of rootConfigFiles) {
    const full = path.join(ROOT, rel);
    if (fs.existsSync(full)) {
      hash.update(`FILE:${rel}\n`);
      // CRLF/LF 차이에 영향받지 않도록 텍스트 설정파일은 LF 정규화 해시
      const content = fs.readFileSync(full, 'utf8').replace(/\r\n/g, '\n');
      hash.update(content);
      hash.update('\n');
    }
  }

  const dirsToHash = [
    {
      dir: path.join(ROOT, 'src'),
      filter: (rel) => !rel.startsWith('src/generated/'),
    },
    {
      dir: path.join(ROOT, 'prisma'),
      filter: () => true,
    },
    {
      dir: path.join(ROOT, 'public'),
      filter: () => true,
    },
  ];

  for (const { dir, filter } of dirsToHash) {
    const files = collectFilesSorted(dir, filter);
    for (const f of files) {
      hash.update(`FILE:${f.rel}\n`);
      const ext = path.extname(f.full).toLowerCase();
      if (['.ts', '.tsx', '.js', '.mjs', '.cjs', '.json', '.css', '.prisma', '.md', '.svg'].includes(ext)) {
        const txt = fs.readFileSync(f.full, 'utf8').replace(/\r\n/g, '\n');
        hash.update(txt);
      } else {
        hash.update(fs.readFileSync(f.full));
      }
      hash.update('\n');
    }
  }

  return hash.digest('hex');
}

function computeLockHash() {
  const lockFile = path.join(ROOT, 'package-lock.json');
  const txt = fs.readFileSync(lockFile, 'utf8').replace(/\r\n/g, '\n');
  return crypto.createHash('sha256').update(txt).digest('hex');
}

function cleanBeforeBuild() {
  for (const distName of ['.next', '.next-admin']) {
    const distPath = path.join(ROOT, distName);
    if (!fs.existsSync(distPath)) continue;
    for (const entry of fs.readdirSync(distPath)) {
      if (entry === 'cache' || entry === 'dev') continue;
      fs.rmSync(path.join(distPath, entry), { recursive: true, force: true });
    }
  }
}

function copyDistDirCapturingJunctions(distName, stageRoot, junctions) {
  const srcDist = path.join(ROOT, distName);
  const dstDist = path.join(stageRoot, distName);
  fs.mkdirSync(dstDist, { recursive: true });

  function walkCopy(currSrc, currDst, depth) {
    const entries = fs.readdirSync(currSrc);
    for (const name of entries) {
      if (depth === 0 && EXCLUDED_NEXT_TOP_ENTRIES.has(name)) continue;
      const sPath = path.join(currSrc, name);
      const dPath = path.join(currDst, name);
      const lstat = fs.lstatSync(sPath);

      if (lstat.isSymbolicLink()) {
        const realTarget = fs.realpathSync(sPath);
        const relLink = normalizeRel(path.relative(ROOT, sPath));
        const relTarget = normalizeRel(path.relative(ROOT, realTarget));
        junctions.push({ link: relLink, target: relTarget });
        continue;
      }

      if (lstat.isDirectory()) {
        fs.mkdirSync(dPath, { recursive: true });
        walkCopy(sPath, dPath, depth + 1);
      } else if (lstat.isFile()) {
        fs.copyFileSync(sPath, dPath);
      }
    }
  }

  walkCopy(srcDist, dstDist, 0);
}

function packBundle() {
  for (const reqFile of [
    '.next/BUILD_ID',
    '.next/required-server-files.json',
    '.next-admin/BUILD_ID',
    '.next-admin/required-server-files.json',
    'src/generated/prisma/client.ts',
  ]) {
    const full = path.join(ROOT, reqFile);
    if (!fs.existsSync(full)) {
      throw new Error(`필수 빌드 산출물이 없습니다: ${reqFile} (먼저 npm run build를 실행하세요)`);
    }
  }

  fs.rmSync(PACK_STAGE_DIR, { recursive: true, force: true });
  fs.mkdirSync(PACK_STAGE_DIR, { recursive: true });

  const junctions = [];
  copyDistDirCapturingJunctions('.next', PACK_STAGE_DIR, junctions);
  copyDistDirCapturingJunctions('.next-admin', PACK_STAGE_DIR, junctions);

  const srcGenPrisma = path.join(ROOT, 'src', 'generated', 'prisma');
  const dstGenPrisma = path.join(PACK_STAGE_DIR, 'src', 'generated', 'prisma');
  fs.mkdirSync(path.dirname(dstGenPrisma), { recursive: true });
  fs.cpSync(srcGenPrisma, dstGenPrisma, { recursive: true });

  fs.mkdirSync(path.dirname(ARCHIVE_PATH), { recursive: true });
  if (fs.existsSync(ARCHIVE_PATH)) fs.rmSync(ARCHIVE_PATH, { force: true });

  execFileSync(
    'tar.exe',
    ['-czf', ARCHIVE_PATH, '-C', PACK_STAGE_DIR, '.next', '.next-admin', 'src'],
    { stdio: 'inherit' }
  );

  fs.rmSync(PACK_STAGE_DIR, { recursive: true, force: true });

  const manifest = {
    version: 1,
    builtAt: new Date().toISOString(),
    sourceHash: computeSourceHash(),
    lockHash: computeLockHash(),
    userBuildId: fs.readFileSync(path.join(ROOT, '.next', 'BUILD_ID'), 'utf8').trim(),
    adminBuildId: fs.readFileSync(path.join(ROOT, '.next-admin', 'BUILD_ID'), 'utf8').trim(),
    junctions,
  };

  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  const sizeMb = (fs.statSync(ARCHIVE_PATH).size / (1024 * 1024)).toFixed(2);
  console.log(`  ✓ 선빌드 패키지 생성 완료: deploy/prebuilt-dist.tar.gz (${sizeMb} MB, 링크 ${junctions.length}개)`);
}

function verifyBundle() {
  if (!fs.existsSync(ARCHIVE_PATH) || !fs.existsSync(MANIFEST_PATH)) {
    console.log('선빌드 패키지 파일이 존재하지 않습니다.');
    process.exit(1);
  }
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const currentHash = computeSourceHash();
  if (manifest.sourceHash !== currentHash) {
    console.log(`선빌드 해시 불일치 (manifest=${manifest.sourceHash.slice(0, 10)}, current=${currentHash.slice(0, 10)})`);
    process.exit(1);
  }
  console.log(`  ✓ 선빌드 무결성 검증 일치 (BUILD_ID: user=${manifest.userBuildId}, admin=${manifest.adminBuildId})`);
}

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function renameWithRetry(src, dst, maxAttempts = 15, delayMs = 300) {
  let lastErr;
  for (let i = 1; i <= maxAttempts; i++) {
    try {
      fs.renameSync(src, dst);
      return;
    } catch (err) {
      lastErr = err;
      if (i < maxAttempts && (err.code === 'EPERM' || err.code === 'EBUSY' || err.code === 'EACCES')) {
        sleepSync(delayMs);
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

function cleanupTempDirs() {
  for (const rel of ['.prebuilt-stage']) {
    try {
      fs.rmSync(path.join(ROOT, rel), { recursive: true, force: true });
    } catch {}
  }
}

function readActiveSlotInfo() {
  try {
    if (fs.existsSync(ACTIVE_SLOT_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(ACTIVE_SLOT_FILE, 'utf8'));
      if (parsed && (parsed.slot === 'a' || parsed.slot === 'b')) {
        return { exists: true, slot: parsed.slot };
      }
    }
  } catch {}
  return { exists: false, slot: 'a' };
}

function getNextTargetSlot() {
  const info = readActiveSlotInfo();
  if (!info.exists) return 'a';
  return info.slot === 'a' ? 'b' : 'a';
}

function ensureDirJunction(linkPath, targetPath) {
  if (fs.existsSync(linkPath)) {
    const st = fs.lstatSync(linkPath);
    if (st.isSymbolicLink()) {
      try {
        if (path.resolve(fs.realpathSync(linkPath)) === path.resolve(targetPath)) {
          return;
        }
      } catch {}
    }
    fs.rmSync(linkPath, { recursive: true, force: true });
  }
  fs.mkdirSync(path.dirname(linkPath), { recursive: true });
  fs.symlinkSync(targetPath, linkPath, 'junction');
}

function prepareSlot(slotName, fromLocal = false) {
  if (slotName !== 'a' && slotName !== 'b') {
    throw new Error(`유효하지 않은 슬롯 이름입니다: ${slotName} (a 또는 b)`);
  }

  const slotDir = path.join(SLOTS_ROOT, slotName);
  fs.mkdirSync(slotDir, { recursive: true });

  // 대기 슬롯 내부의 기존 .next / .next-admin 정리 (현재 서비스 중인 반대편 활성 슬롯은 전혀 건드리지 않음)
  for (const d of ['.next', '.next-admin', 'src']) {
    fs.rmSync(path.join(slotDir, d), { recursive: true, force: true });
  }

  if (!fromLocal) {
    if (!fs.existsSync(ARCHIVE_PATH) || !fs.existsSync(MANIFEST_PATH)) {
      throw new Error('선빌드 패키지(deploy/prebuilt-dist.tar.gz)가 없습니다.');
    }
    const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));

    execFileSync('tar.exe', ['-xzf', ARCHIVE_PATH, '-C', slotDir], {
      stdio: 'inherit',
    });

    for (const j of manifest.junctions || []) {
      const slotLinkPath = path.join(slotDir, ...j.link.split('/'));
      const realTargetPath = path.join(ROOT, ...j.target.split('/'));
      if (!fs.existsSync(realTargetPath)) {
        throw new Error(`운영서버 node_modules 내 외부 패키지 경로가 없습니다: ${j.target}`);
      }
      ensureDirJunction(slotLinkPath, realTargetPath);
    }

    const stagedPrisma = path.join(slotDir, 'src', 'generated', 'prisma');
    const rootPrisma = path.join(ROOT, 'src', 'generated', 'prisma');
    if (fs.existsSync(stagedPrisma)) {
      fs.mkdirSync(path.dirname(rootPrisma), { recursive: true });
      fs.rmSync(rootPrisma, { recursive: true, force: true });
      fs.cpSync(stagedPrisma, rootPrisma, { recursive: true });
    }
  } else {
    // 서버 직접 빌드(--from-local) 폴백 시 루트 .next / .next-admin을 슬롯으로 복제
    const junctions = [];
    copyDistDirCapturingJunctions('.next', slotDir, junctions);
    copyDistDirCapturingJunctions('.next-admin', slotDir, junctions);
    for (const j of junctions) {
      const slotLinkPath = path.join(slotDir, ...j.link.split('/'));
      const realTargetPath = path.join(ROOT, ...j.target.split('/'));
      ensureDirJunction(slotLinkPath, realTargetPath);
    }
  }

  // 슬롯 실행 환경 구성 (공통 node_modules / public Junction 및 설정·환경변수 파일 동기화)
  ensureDirJunction(path.join(slotDir, 'node_modules'), path.join(ROOT, 'node_modules'));
  if (fs.existsSync(path.join(ROOT, 'public'))) {
    ensureDirJunction(path.join(slotDir, 'public'), path.join(ROOT, 'public'));
  }

  for (const cfgFile of ['package.json', 'next.config.ts', '.env']) {
    const srcCfg = path.join(ROOT, cfgFile);
    if (fs.existsSync(srcCfg)) {
      fs.copyFileSync(srcCfg, path.join(slotDir, cfgFile));
    }
  }

  for (const req of ['.next/BUILD_ID', '.next-admin/BUILD_ID']) {
    if (!fs.existsSync(path.join(slotDir, req))) {
      throw new Error(`슬롯(${slotName}) 빌드 산출물 검증 실패: ${req}`);
    }
  }

  console.log(`  ✓ 대기 슬롯 [Slot ${slotName.toUpperCase()}] 배포 산출물 준비 완료 (${slotDir})`);
}

async function checkHttpReady(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(url, { redirect: 'manual', signal: controller.signal });
    return res.status >= 200 && res.status < 400;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function waitSlotHealthy(slotName, timeoutMs = 45000) {
  if (slotName !== 'a' && slotName !== 'b') {
    throw new Error(`유효하지 않은 슬롯 이름입니다: ${slotName}`);
  }
  const { userPort, adminPort } = SLOT_PORTS[slotName];
  const userUrl = `http://127.0.0.1:${userPort}/user-login`;
  const adminUrl = `http://127.0.0.1:${adminPort}/login`;
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const [uOk, aOk] = await Promise.all([checkHttpReady(userUrl), checkHttpReady(adminUrl)]);
    if (uOk && aOk) {
      console.log(
        `  ✓ 대기 슬롯 [Slot ${slotName.toUpperCase()}] 기동 및 워밍업 검증 완료 (:${userPort} OK, :${adminPort} OK)`
      );
      return;
    }
    await new Promise((r) => setTimeout(r, 500));
  }

  throw new Error(
    `대기 슬롯 [Slot ${slotName.toUpperCase()}] 헬스체크 타임아웃 (:${userPort}, :${adminPort}) - 기존 활성 슬롯은 무중단 유지됩니다.`
  );
}

function activateSlot(slotName) {
  if (slotName !== 'a' && slotName !== 'b') {
    throw new Error(`유효하지 않은 슬롯 이름입니다: ${slotName}`);
  }
  const tmpFile = `${ACTIVE_SLOT_FILE}.tmp`;
  const payload = {
    slot: slotName,
    ...SLOT_PORTS[slotName],
    updatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(tmpFile, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  renameWithRetry(tmpFile, ACTIVE_SLOT_FILE);
  console.log(`  ✓ 트래픽 무중단 전환 완료 ➔ 활성 슬롯: [Slot ${slotName.toUpperCase()}] (장애 0.0초)`);
}

const cmd = process.argv[2];
const arg1 = process.argv[3];
const flags = new Set(process.argv.slice(3));

(async () => {
  try {
    switch (cmd) {
      case 'clean-before-build':
        cleanBeforeBuild();
        break;
      case 'pack':
        packBundle();
        break;
      case 'verify':
        verifyBundle();
        break;
      case 'cleanup':
        cleanupTempDirs();
        break;
      case 'get-active-slot':
        process.stdout.write(readActiveSlotInfo().slot);
        break;
      case 'get-next-slot':
        process.stdout.write(getNextTargetSlot());
        break;
      case 'prepare-slot':
        prepareSlot(arg1, flags.has('--from-local'));
        break;
      case 'wait-slot-healthy':
        await waitSlotHealthy(arg1, 45000);
        break;
      case 'activate-slot':
        activateSlot(arg1);
        break;
      default:
        console.error(`알 수 없는 명령입니다: ${cmd}`);
        process.exit(1);
    }
  } catch (err) {
    console.error(`[prebuilt-bundle:${cmd}] 오류:`, err instanceof Error ? err.message : err);
    process.exit(1);
  }
})();
