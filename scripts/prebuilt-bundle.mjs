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
 *   node scripts/prebuilt-bundle.mjs unpack-stage
 *   node scripts/prebuilt-bundle.mjs swap
 *   node scripts/prebuilt-bundle.mjs cleanup
 */

const ROOT = process.cwd();
const ARCHIVE_PATH = path.join(ROOT, 'deploy', 'prebuilt-dist.tar.gz');
const MANIFEST_PATH = path.join(ROOT, 'deploy', 'prebuilt-manifest.json');
const PACK_STAGE_DIR = path.join(ROOT, '.prebuilt-stage');
const DEPLOY_STAGE_DIR = path.join(ROOT, '.deploy-staging');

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

function unpackToStage() {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));

  fs.rmSync(DEPLOY_STAGE_DIR, { recursive: true, force: true });
  fs.mkdirSync(DEPLOY_STAGE_DIR, { recursive: true });

  execFileSync('tar.exe', ['-xzf', ARCHIVE_PATH, '-C', DEPLOY_STAGE_DIR], {
    stdio: 'inherit',
  });

  // Turbopack 외부 패키지 NTFS Junction 연결 복원 (관리자 권한 불필요)
  for (const j of manifest.junctions || []) {
    const stageLinkPath = path.join(DEPLOY_STAGE_DIR, ...j.link.split('/'));
    const realTargetPath = path.join(ROOT, ...j.target.split('/'));
    if (!fs.existsSync(realTargetPath)) {
      throw new Error(`운영서버 node_modules 내 외부 패키지 경로가 없습니다: ${j.target}`);
    }
    fs.mkdirSync(path.dirname(stageLinkPath), { recursive: true });
    if (fs.existsSync(stageLinkPath)) {
      fs.rmSync(stageLinkPath, { recursive: true, force: true });
    }
    fs.symlinkSync(realTargetPath, stageLinkPath, 'junction');
  }

  // Prisma 생성 클라이언트 반영
  const stagedPrisma = path.join(DEPLOY_STAGE_DIR, 'src', 'generated', 'prisma');
  const targetPrisma = path.join(ROOT, 'src', 'generated', 'prisma');
  if (fs.existsSync(stagedPrisma)) {
    fs.mkdirSync(path.dirname(targetPrisma), { recursive: true });
    fs.rmSync(targetPrisma, { recursive: true, force: true });
    fs.cpSync(stagedPrisma, targetPrisma, { recursive: true });
  }

  for (const req of ['.next/BUILD_ID', '.next-admin/BUILD_ID']) {
    if (!fs.existsSync(path.join(DEPLOY_STAGE_DIR, req))) {
      throw new Error(`스테이징 압축 해제 검증 실패: ${req}`);
    }
  }
  console.log('  ✓ 스테이징 폴더 압축 해제 및 패키지 링크 연결 완료 (무중단 준비 완료)');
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

function swapLiveDirs() {
  const pairs = [
    {
      live: path.join(ROOT, '.next'),
      prev: path.join(ROOT, '.next-prev'),
      staged: path.join(DEPLOY_STAGE_DIR, '.next'),
    },
    {
      live: path.join(ROOT, '.next-admin'),
      prev: path.join(ROOT, '.next-admin-prev'),
      staged: path.join(DEPLOY_STAGE_DIR, '.next-admin'),
    },
  ];

  for (const p of pairs) {
    if (!fs.existsSync(p.staged)) {
      throw new Error(`교체할 스테이징 빌드 폴더가 없습니다: ${p.staged}`);
    }
    fs.rmSync(p.prev, { recursive: true, force: true });
  }

  const movedToPrev = [];
  try {
    for (const p of pairs) {
      if (fs.existsSync(p.live)) {
        renameWithRetry(p.live, p.prev);
        movedToPrev.push(p);
      }
      renameWithRetry(p.staged, p.live);
    }
  } catch (err) {
    // 장애 발생 시 기존 빌드 폴더 즉시 롤백
    for (const p of movedToPrev) {
      try {
        if (!fs.existsSync(p.live) && fs.existsSync(p.prev)) {
          renameWithRetry(p.prev, p.live);
        }
      } catch {}
    }
    throw err;
  }
}

function cleanupTempDirs() {
  for (const rel of ['.next-prev', '.next-admin-prev', '.deploy-staging', '.prebuilt-stage']) {
    try {
      fs.rmSync(path.join(ROOT, rel), { recursive: true, force: true });
    } catch {}
  }
}

const cmd = process.argv[2];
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
    case 'unpack-stage':
      unpackToStage();
      break;
    case 'swap':
      swapLiveDirs();
      break;
    case 'cleanup':
      cleanupTempDirs();
      break;
    default:
      console.error(`알 수 없는 명령입니다: ${cmd}`);
      process.exit(1);
  }
} catch (err) {
  console.error(`[prebuilt-bundle:${cmd}] 오류:`, err instanceof Error ? err.message : err);
  process.exit(1);
}
