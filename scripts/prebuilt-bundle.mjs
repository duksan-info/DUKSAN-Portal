import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFileSync } from 'child_process';

/**
 * DUKSAN Portal 무소스(Zero-Source) 런타임 패키징 및 Blue-Green 슬롯 관리 유틸리티
 *
 * 명령어:
 *   node scripts/prebuilt-bundle.mjs clean-before-build
 *   node scripts/prebuilt-bundle.mjs pack
 *   node scripts/prebuilt-bundle.mjs publish-runtime [message]
 *   node scripts/prebuilt-bundle.mjs verify
 *   node scripts/prebuilt-bundle.mjs get-active-slot
 *   node scripts/prebuilt-bundle.mjs get-next-slot
 *   node scripts/prebuilt-bundle.mjs prepare-slot <a|b>
 *   node scripts/prebuilt-bundle.mjs wait-slot-healthy <a|b>
 *   node scripts/prebuilt-bundle.mjs activate-slot <a|b>
 *   node scripts/prebuilt-bundle.mjs cleanup
 */

const ROOT = process.cwd();
const ARCHIVE_PATH = path.join(ROOT, 'deploy', 'prebuilt-dist.tar.gz');
const MANIFEST_PATH = path.join(ROOT, 'deploy', 'prebuilt-manifest.json');
const PACK_STAGE_DIR = path.join(ROOT, '.prebuilt-stage');
const RUNTIME_PUBLISH_DIR = path.join(ROOT, '.runtime-publish');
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
  'types',
  'lock',
]);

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

function normalizeRel(p) {
  return p.split(path.sep).join('/');
}

function computeLockHash() {
  const lockFile = path.join(ROOT, 'package-lock.json');
  const txt = fs.readFileSync(lockFile, 'utf8').replace(/\r\n/g, '\n');
  return crypto.createHash('sha256').update(txt).digest('hex');
}

function computeArchiveSha256() {
  return crypto.createHash('sha256').update(fs.readFileSync(ARCHIVE_PATH)).digest('hex');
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

/**
 * .next / .next-admin 런타임 파일만 스테이징 복사
 * - 원본 코드가 노출될 수 있는 모든 *.map 소스맵 파일 및 types 디렉터리 원천 제외
 * - 외부 패키지 NTFS Junction은 상대 경로 매니페스트로 기록
 */
function copyDistDirCapturingJunctions(distName, stageRoot, junctions) {
  const srcDist = path.join(ROOT, distName);
  const dstDist = path.join(stageRoot, distName);
  fs.mkdirSync(dstDist, { recursive: true });

  function walkCopy(currSrc, currDst, depth) {
    const entries = fs.readdirSync(currSrc);
    for (const name of entries) {
      if (depth === 0 && EXCLUDED_NEXT_TOP_ENTRIES.has(name)) continue;
      // 보안: 원본 TypeScript 코드가 포함되는 소스맵(.map) 및 타입 선언(.d.ts) 완전 제외
      if (name.endsWith('.map') || name.endsWith('.d.ts')) continue;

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

  fs.mkdirSync(path.dirname(ARCHIVE_PATH), { recursive: true });
  if (fs.existsSync(ARCHIVE_PATH)) fs.rmSync(ARCHIVE_PATH, { force: true });

  execFileSync(
    'tar.exe',
    ['-czf', ARCHIVE_PATH, '-C', PACK_STAGE_DIR, '.next', '.next-admin'],
    { stdio: 'inherit' }
  );

  fs.rmSync(PACK_STAGE_DIR, { recursive: true, force: true });

  const archiveSha256 = computeArchiveSha256();
  const manifest = {
    version: 2,
    mode: 'zero-source-runtime',
    builtAt: new Date().toISOString(),
    archiveSha256,
    lockHash: computeLockHash(),
    userBuildId: fs.readFileSync(path.join(ROOT, '.next', 'BUILD_ID'), 'utf8').trim(),
    adminBuildId: fs.readFileSync(path.join(ROOT, '.next-admin', 'BUILD_ID'), 'utf8').trim(),
    junctions,
  };

  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  const sizeMb = (fs.statSync(ARCHIVE_PATH).size / (1024 * 1024)).toFixed(2);
  console.log(`  ✓ 무소스 런타임 패키지 생성 완료: deploy/prebuilt-dist.tar.gz (${sizeMb} MB, 소스맵 0개, 링크 ${junctions.length}개)`);
}

function verifyBundle() {
  if (!fs.existsSync(ARCHIVE_PATH) || !fs.existsSync(MANIFEST_PATH)) {
    console.log('런타임 패키지 파일(deploy/prebuilt-dist.tar.gz)이 존재하지 않습니다.');
    process.exit(1);
  }
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const actualSha = computeArchiveSha256();
  if (manifest.archiveSha256 && manifest.archiveSha256 !== actualSha) {
    console.log('런타임 패키지 아카이브 무결성 해시 불일치!');
    process.exit(1);
  }
  console.log(`  ✓ 무소스 런타임 패키지 무결성 확인 완료 (user=${manifest.userBuildId}, admin=${manifest.adminBuildId})`);
}

/**
 * 원본 소스(src/, prisma/, Database_*, 문서)를 100% 제외한 순수 실행 전용 브랜치(prod-runtime) 발행
 * - 단일 Orphan 커밋으로 강제 발행하여 운영서버 .git 히스토리에도 원본 소스가 절대 남지 않도록 보장
 */
function publishRuntimeBranch(commitMessage = 'DUKSAN Portal runtime release') {
  verifyBundle();

  const originUrl = execFileSync('git', ['remote', 'get-url', 'origin'], {
    cwd: ROOT,
    encoding: 'utf8',
  }).trim();

  fs.rmSync(RUNTIME_PUBLISH_DIR, { recursive: true, force: true });
  fs.mkdirSync(RUNTIME_PUBLISH_DIR, { recursive: true });

  try {
    // 1. 런타임 전용 package.json 생성 (prisma 폴더 없이도 npm ci가 동작하도록 postinstall 제거)
    const rawPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    const runtimePkg = {
      name: rawPkg.name,
      version: rawPkg.version,
      private: true,
      scripts: {
        'prod:start': rawPkg.scripts['prod:start'],
        'prod:restart': rawPkg.scripts['prod:restart'],
        'prod:stop': rawPkg.scripts['prod:stop'],
        'prod:status': rawPkg.scripts['prod:status'],
        'prod:logs': rawPkg.scripts['prod:logs'],
        'prod:rollback': rawPkg.scripts['prod:rollback'],
      },
      dependencies: rawPkg.dependencies,
      devDependencies: rawPkg.devDependencies,
      overrides: rawPkg.overrides,
    };
    fs.writeFileSync(
      path.join(RUNTIME_PUBLISH_DIR, 'package.json'),
      JSON.stringify(runtimePkg, null, 2) + '\n',
      'utf8'
    );

    // 2. 순수 런타임 필수 설정·스크립트·패키지만 복사 (src/, prisma/, Database_* 일체 제외!)
    const filesToCopy = [
      'package-lock.json',
      'next.config.mjs',
      'ecosystem.config.cjs',
      '.env.production.example',
      'scripts/bg-gateway.cjs',
      'scripts/prebuilt-bundle.mjs',
      'deploy/01_setup_windows_prod.ps1',
      'deploy/02_deploy_prod_update.ps1',
      'deploy/05_rollback_slot.ps1',
      'deploy/prebuilt-dist.tar.gz',
      'deploy/prebuilt-manifest.json',
    ];

    for (const rel of filesToCopy) {
      const s = path.join(ROOT, ...rel.split('/'));
      const d = path.join(RUNTIME_PUBLISH_DIR, ...rel.split('/'));
      if (fs.existsSync(s)) {
        fs.mkdirSync(path.dirname(d), { recursive: true });
        if (rel.endsWith('.ps1')) {
          // 운영서버 Windows PowerShell 5.1 한글 깨짐 방지를 위해 발행본에만 UTF-8 BOM 자동 부착
          const txt = fs.readFileSync(s, 'utf8').replace(/^\uFEFF/, '');
          fs.writeFileSync(d, '\uFEFF' + txt, 'utf8');
        } else {
          fs.copyFileSync(s, d);
        }
      }
    }

    if (fs.existsSync(path.join(ROOT, 'public'))) {
      fs.cpSync(path.join(ROOT, 'public'), path.join(RUNTIME_PUBLISH_DIR, 'public'), { recursive: true });
    }

    // 3. 운영서버 전용 .gitignore (.env, node_modules, logs, .slots 보존)
    fs.writeFileSync(
      path.join(RUNTIME_PUBLISH_DIR, '.gitignore'),
      [
        'node_modules',
        '.env',
        '.env*.local',
        'logs/',
        '.pm2/',
        '.slots/',
        '.bg-active-slot.json',
        '*.bak',
        '',
      ].join('\n'),
      'utf8'
    );

    // 4. 단일 Orphan 커밋 생성 및 origin/prod-runtime 강제 발행 (이전 히스토리 내 소스 유출 원천 차단)
    execFileSync('git', ['init', '-b', 'prod-runtime'], { cwd: RUNTIME_PUBLISH_DIR, stdio: 'ignore' });
    execFileSync('git', ['config', 'core.autocrlf', 'false'], { cwd: RUNTIME_PUBLISH_DIR, stdio: 'ignore' });
    execFileSync('git', ['add', '-A'], { cwd: RUNTIME_PUBLISH_DIR, stdio: 'inherit' });
    execFileSync('git', ['commit', '-m', commitMessage], { cwd: RUNTIME_PUBLISH_DIR, stdio: 'inherit' });
    execFileSync('git', ['push', '--force', originUrl, 'prod-runtime:prod-runtime'], {
      cwd: RUNTIME_PUBLISH_DIR,
      stdio: 'inherit',
    });

    console.log('  ✓ 무소스 런타임 전용 브랜치(origin/prod-runtime) 발행 완료! (원본 소스 0건)');
  } finally {
    fs.rmSync(RUNTIME_PUBLISH_DIR, { recursive: true, force: true });
  }
}

function cleanupTempDirs() {
  for (const rel of ['.prebuilt-stage', '.runtime-publish']) {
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

function prepareSlot(slotName) {
  if (slotName !== 'a' && slotName !== 'b') {
    throw new Error(`유효하지 않은 슬롯 이름입니다: ${slotName} (a 또는 b)`);
  }

  if (!fs.existsSync(ARCHIVE_PATH) || !fs.existsSync(MANIFEST_PATH)) {
    throw new Error('런타임 패키지(deploy/prebuilt-dist.tar.gz)가 없습니다.');
  }

  const slotDir = path.join(SLOTS_ROOT, slotName);
  fs.mkdirSync(slotDir, { recursive: true });

  for (const d of ['.next', '.next-admin']) {
    fs.rmSync(path.join(slotDir, d), { recursive: true, force: true });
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

  ensureDirJunction(path.join(slotDir, 'node_modules'), path.join(ROOT, 'node_modules'));
  if (fs.existsSync(path.join(ROOT, 'public'))) {
    ensureDirJunction(path.join(slotDir, 'public'), path.join(ROOT, 'public'));
  }

  for (const cfgFile of ['package.json', 'next.config.mjs', '.env']) {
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

  console.log(`  ✓ 대기 슬롯 [Slot ${slotName.toUpperCase()}] 무소스 실행본 준비 완료 (${slotDir})`);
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

(async () => {
  try {
    switch (cmd) {
      case 'clean-before-build':
        cleanBeforeBuild();
        break;
      case 'pack':
        packBundle();
        break;
      case 'publish-runtime':
        publishRuntimeBranch(arg1 || 'DUKSAN Portal runtime release');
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
        prepareSlot(arg1);
        break;
      case 'wait-slot-healthy':
        await waitSlotHealthy(arg1, 45000);
        break;
      case 'activate-slot':
        activateSlot(arg1);
        break;
      case 'pm2-flags': {
        const raw = execFileSync('cmd.exe', ['/c', 'pm2.cmd', 'jlist'], { encoding: 'utf8' });
        const startIdx = raw.indexOf('[');
        const list = startIdx >= 0 ? JSON.parse(raw.slice(startIdx)) : [];
        const hasLegacy = list.some((p) => p.name === 'duksan-portal-user' || p.name === 'duksan-portal-admin');
        const gw = list.some((p) => p.name === 'duksan-portal-gateway' && p.pm2_env && p.pm2_env.status === 'online');
        process.stdout.write(JSON.stringify({ hasLegacy, gw }));
        break;
      }
      default:
        console.error(`알 수 없는 명령입니다: ${cmd}`);
        process.exit(1);
    }
  } catch (err) {
    console.error(`[prebuilt-bundle:${cmd}] 오류:`, err instanceof Error ? err.message : err);
    process.exit(1);
  }
})();
