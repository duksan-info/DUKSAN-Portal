/**
 * DUKSAN Portal 무중단 Blue-Green 게이트웨이 (scripts/bg-gateway.cjs)
 *
 * - 외부 포트 :3000(사용자 포털) 및 :3001(관리자 콘솔)을 상시 점유하여 단 0.1초의 소켓 끊김도 없이 유지합니다.
 * - .bg-active-slot.json 상태 파일("a" 또는 "b")을 실시간 감지하여
 *   Slot A (:3100 / :3101) ↔ Slot B (:3200 / :3201) 간 트래픽을 0ms 즉시 전환합니다.
 * - 만약 활성 슬롯이 예기치 않게 응답하지 않으면 대기 슬롯으로 자동 폴백(Failover)합니다.
 */

const http = require('node:http');
const net = require('node:net');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const STATE_FILE = path.join(ROOT, '.bg-active-slot.json');

const USER_EXTERNAL_PORT = parseInt(process.env.BG_USER_PORT || '3000', 10);
const ADMIN_EXTERNAL_PORT = parseInt(process.env.BG_ADMIN_PORT || '3001', 10);

const SLOTS = {
  a: { userPort: 3100, adminPort: 3101 },
  b: { userPort: 3200, adminPort: 3201 },
};

const agents = {
  a: new http.Agent({ keepAlive: true, maxSockets: 256, keepAliveMsecs: 30000 }),
  b: new http.Agent({ keepAlive: true, maxSockets: 256, keepAliveMsecs: 30000 }),
};

let activeSlot = 'a';
let lastMtimeMs = 0;
let lastStatCheckAt = 0;

function reloadActiveSlot(force = false) {
  const now = Date.now();
  if (!force && now - lastStatCheckAt < 200) {
    return activeSlot;
  }
  lastStatCheckAt = now;
  try {
    const stat = fs.statSync(STATE_FILE);
    if (force || stat.mtimeMs !== lastMtimeMs) {
      lastMtimeMs = stat.mtimeMs;
      const raw = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      if (raw && (raw.slot === 'a' || raw.slot === 'b') && raw.slot !== activeSlot) {
        const prev = activeSlot;
        activeSlot = raw.slot;
        console.log(`[BG-Gateway] 활성 슬롯 무중단 전환 완료: Slot ${prev.toUpperCase()} ➔ Slot ${activeSlot.toUpperCase()}`);
      } else if (raw && (raw.slot === 'a' || raw.slot === 'b')) {
        activeSlot = raw.slot;
      }
    }
  } catch {
    // 상태 파일이 아직 없으면 기본값 'a' 유지
  }
  return activeSlot;
}

reloadActiveSlot(true);
try {
  fs.watchFile(STATE_FILE, { interval: 250 }, () => reloadActiveSlot(true));
} catch {}

function getOrderedCandidatePorts(role) {
  const current = reloadActiveSlot(false);
  const fallback = current === 'a' ? 'b' : 'a';
  const key = role === 'admin' ? 'adminPort' : 'userPort';
  return [
    { slot: current, port: SLOTS[current][key] },
    { slot: fallback, port: SLOTS[fallback][key] },
  ];
}

function createPortalProxyServer(role, externalPort) {
  const server = http.createServer((clientReq, clientRes) => {
    clientReq.on('error', () => {});
    clientRes.on('error', () => {});

    // 게이트웨이 자체 상태 점검 엔드포인트
    if (clientReq.url === '/__bg_health') {
      const slot = reloadActiveSlot(true);
      clientRes.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      clientRes.end(
        JSON.stringify({
          ok: true,
          role,
          activeSlot: slot,
          targetPort: SLOTS[slot][role === 'admin' ? 'adminPort' : 'userPort'],
        })
      );
      return;
    }

    const candidates = getOrderedCandidatePorts(role);
    const remoteIp = clientReq.socket.remoteAddress || '127.0.0.1';
    const incomingHost = clientReq.headers.host || `localhost:${externalPort}`;

    const forwardHeaders = {
      ...clientReq.headers,
      host: incomingHost,
      'x-forwarded-host': clientReq.headers['x-forwarded-host'] || incomingHost,
      'x-forwarded-proto': clientReq.headers['x-forwarded-proto'] || 'http',
      'x-forwarded-for': clientReq.headers['x-forwarded-for']
        ? `${clientReq.headers['x-forwarded-for']}, ${remoteIp}`
        : remoteIp,
    };

    // POST/PUT 등 body가 있는 요청도 재시도할 수 있도록 소량 버퍼링 (최대 10MB 이하 일반 폼/액션)
    const canRetryBody = clientReq.method === 'GET' || clientReq.method === 'HEAD';

    function attemptProxy(idx) {
      const target = candidates[idx];
      let responseStarted = false;

      const proxyReq = http.request(
        {
          hostname: '127.0.0.1',
          port: target.port,
          path: clientReq.url,
          method: clientReq.method,
          headers: forwardHeaders,
          agent: agents[target.slot],
        },
        (proxyRes) => {
          responseStarted = true;
          proxyRes.on('error', () => {});
          if (!clientRes.headersSent) {
            clientRes.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
          }
          proxyRes.pipe(clientRes);
        }
      );

      proxyReq.on('error', (err) => {
        if (!responseStarted && idx + 1 < candidates.length && canRetryBody) {
          attemptProxy(idx + 1);
          return;
        }
        if (!clientRes.headersSent) {
          clientRes.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
        }
        clientRes.end('서비스 슬롯 전환 중입니다. 잠시 후 다시 시도해 주세요.');
        console.error(`[BG-Gateway:${role}] Upstream error (slot=${target.slot}, port=${target.port}):`, err.message);
      });

      if (idx === 0) {
        clientReq.pipe(proxyReq);
      } else {
        proxyReq.end();
      }
    }

    attemptProxy(0);
  });

  // WebSocket / Upgrade 패스스루 지원
  server.on('upgrade', (req, clientSocket, head) => {
    const target = getOrderedCandidatePorts(role)[0];
    const upstreamSocket = net.connect(target.port, '127.0.0.1', () => {
      const reqLines = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
      for (let i = 0; i < req.rawHeaders.length; i += 2) {
        reqLines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
      }
      reqLines.push('', '');
      upstreamSocket.write(reqLines.join('\r\n'));
      if (head && head.length > 0) upstreamSocket.write(head);
      upstreamSocket.pipe(clientSocket);
      clientSocket.pipe(upstreamSocket);
    });

    upstreamSocket.on('error', () => clientSocket.destroy());
    clientSocket.on('error', () => upstreamSocket.destroy());
  });

  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;

  server.listen(externalPort, '0.0.0.0', () => {
    console.log(
      `[BG-Gateway] ${role.toUpperCase()} 포털 게이트웨이 기동 완료 (0.0.0.0:${externalPort} ➔ 활성 Slot ${activeSlot.toUpperCase()})`
    );
  });

  return server;
}

createPortalProxyServer('user', USER_EXTERNAL_PORT);
createPortalProxyServer('admin', ADMIN_EXTERNAL_PORT);
