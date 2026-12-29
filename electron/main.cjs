// MVideo Security — Electron Main Process (Windows .exe)
// Sistema Criado por James Oliveira
// Arquitetura baseada em go2rtc (RTSP -> WebRTC/MSE), HTTP Digest CGI (/cgi-bin/snapshot.cgi)
// e probe TCP nativo (portas 37777 Intelbras/Dahua NetSDK, 554 RTSP e porta Web/HTTP).

const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const http = require('http');
const https = require('https');
const net = require('net');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const { spawn, execFile } = require('child_process');
const { promisify } = require('util');
const execFileAsync = promisify(execFile);

// Garante reproducao automatica sem bloqueio nos iframes de video go2rtc (MSE/WebRTC)
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const BASE_DIR = process.platform === 'win32'
  ? 'C:\\MVideoSecurity'
  : path.join(app.getPath('home'), 'MVideoSecurity');

const FOLDERS = {
  root: BASE_DIR,
  atualizacoes: path.join(BASE_DIR, 'atualizacoes'),
  gravacoes: path.join(BASE_DIR, 'gravacoes'),
  snapshots: path.join(BASE_DIR, 'snapshots'),
  backups: path.join(BASE_DIR, 'backups'),
  executavel: path.join(BASE_DIR, 'executavel'),
  go2rtc: path.join(BASE_DIR, 'go2rtc'),
  activeDist: path.join(BASE_DIR, 'atualizacoes', 'dist'),
};

const BUNDLED_DIST = path.join(__dirname, '..', 'dist');
const GO2RTC_PORT = 1984;
const GO2RTC_RTSP_PORT = 8554;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.bin': 'application/octet-stream',
};

let server = null;
let serverPort = 0;
let go2rtcProc = null;

function ensureFolders() {
  Object.values(FOLDERS).forEach((dir) => {
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch {
      // ignore if restricted
    }
  });
}

function getActiveDistDir() {
  if (fs.existsSync(path.join(FOLDERS.activeDist, 'index.html'))) {
    return FOLDERS.activeDist;
  }
  return BUNDLED_DIST;
}

/* ------------------------ Real TCP Port Probe ----------------------------- */
function probeTcpPort(host, port, timeoutMs = 2200) {
  return new Promise((resolve) => {
    if (!host || !port || Number.isNaN(Number(port))) {
      resolve({ port: Number(port) || 0, open: false, latencyMs: null, error: 'Porta inválida' });
      return;
    }
    const start = Date.now();
    const socket = new net.Socket();
    let settled = false;

    const finish = (open, error = '') => {
      if (settled) return;
      settled = true;
      try { socket.destroy(); } catch { /* ignore */ }
      resolve({
        port: Number(port),
        open,
        latencyMs: open ? Date.now() - start : null,
        error: open ? '' : error,
      });
    };

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false, 'Tempo esgotado'));
    socket.once('error', (err) => finish(false, err.code || err.message || 'Erro TCP'));
    socket.connect(Number(port), host);
  });
}

async function testDeviceConnectivity({ ip, port = 37777, rtspPort = 554, webPort = 80 }) {
  const host = String(ip || '').trim();
  if (!host) return { ok: false, host: '', ports: {}, message: 'Endereço IP ou domínio vazio.' };

  const portsToCheck = Array.from(
    new Set([Number(port) || 37777, Number(rtspPort) || 554, Number(webPort) || 80, 80].filter((p) => p > 0))
  );
  const results = await Promise.all(portsToCheck.map((p) => probeTcpPort(host, p)));
  const map = {};
  results.forEach((r) => { map[r.port] = r; });

  const serviceOpen = Boolean(map[Number(port) || 37777]?.open);
  const rtspOpen = Boolean(map[Number(rtspPort) || 554]?.open);
  const httpOpen = Boolean(map[Number(webPort) || 80]?.open || map[80]?.open);

  return {
    ok: serviceOpen || rtspOpen || httpOpen,
    host,
    serviceOpen,
    rtspOpen,
    httpOpen,
    ports: map,
    message: rtspOpen
      ? `DVR acessível! RTSP (554) aberto — pronto para vídeo ao vivo.`
      : httpOpen
      ? `DVR acessível via HTTP! snapshots CGI disponíveis (ative RTSP 554 para vídeo fluido).`
      : serviceOpen
      ? `Porta de serviço ${port} respondeu! Ative RTSP (554) ou HTTP (80) no DVR para exibir vídeo.`
      : `Nenhuma porta respondeu em ${host}. Verifique IP, rede local e firewall.`,
  };
}

/* --------------------- Zero-Dep HTTP Digest Auth -------------------------- */
function md5(str) {
  return crypto.createHash('md5').update(str).digest('hex');
}

function parseDigestChallenge(header) {
  const out = {};
  if (!header || !/^digest\s/i.test(header)) return null;
  const body = header.replace(/^digest\s+/i, '');
  const regex = /(\w+)=(?:"([^"]*)"|([^\s,]+))/g;
  let m;
  while ((m = regex.exec(body)) !== null) {
    out[m[1]] = m[2] !== undefined ? m[2] : m[3];
  }
  return out;
}

function buildDigestAuthHeader({ challenge, method, uri, username, password }) {
  const realm = challenge.realm || '';
  const nonce = challenge.nonce || '';
  const qop = challenge.qop ? challenge.qop.split(',')[0].trim() : '';
  const opaque = challenge.opaque;
  const nc = '00000001';
  const cnonce = crypto.randomBytes(8).toString('hex');

  const ha1 = md5(`${username}:${realm}:${password}`);
  const ha2 = md5(`${method}:${uri}`);
  const response = qop
    ? md5(`${ha1}:${nonce}:${nc}:${cnonce}:${qop}:${ha2}`)
    : md5(`${ha1}:${nonce}:${ha2}`);

  const parts = [
    `username="${username}"`,
    `realm="${realm}"`,
    `nonce="${nonce}"`,
    `uri="${uri}"`,
    `response="${response}"`,
  ];
  if (qop) {
    parts.push(`qop=${qop}`, `nc=${nc}`, `cnonce="${cnonce}"`);
  }
  if (opaque) parts.push(`opaque="${opaque}"`);
  return `Digest ${parts.join(', ')}`;
}

function httpGetBuffer(host, port, uri, headers = {}, timeoutMs = 4500) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: host,
        port: Number(port),
        path: uri,
        method: 'GET',
        headers,
        timeout: timeoutMs,
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            status: res.statusCode || 0,
            headers: res.headers,
            buffer: Buffer.concat(chunks),
          });
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('HTTP timeout'));
    });
    req.on('error', reject);
    req.end();
  });
}

async function fetchDvrSnapshot({ ip, webPort = 80, username = 'admin', password = '', channel = 1 }) {
  const host = String(ip || '').trim();
  const ch = Math.max(1, Number(channel) || 1);
  const candidatePorts = Array.from(new Set([Number(webPort) || 80, 80, 8080].filter((p) => p > 0)));
  const uri = `/cgi-bin/snapshot.cgi?channel=${ch}`;

  for (const p of candidatePorts) {
    try {
      const first = await httpGetBuffer(host, p, uri, {}, 1800);
      if (first.status === 200 && first.buffer.length > 256) {
        return { ok: true, contentType: first.headers['content-type'] || 'image/jpeg', buffer: first.buffer, port: p };
      }

      if (first.status === 401) {
        const wwwAuth = String(first.headers['www-authenticate'] || '');
        const challenge = parseDigestChallenge(wwwAuth);
        if (challenge) {
          const authHeader = buildDigestAuthHeader({
            challenge,
            method: 'GET',
            uri,
            username,
            password,
          });
          const second = await httpGetBuffer(host, p, uri, { Authorization: authHeader }, 1800);
          if (second.status === 200 && second.buffer.length > 256) {
            return { ok: true, contentType: second.headers['content-type'] || 'image/jpeg', buffer: second.buffer, port: p };
          }
        } else if (/^basic/i.test(wwwAuth)) {
          const token = Buffer.from(`${username}:${password}`).toString('base64');
          const second = await httpGetBuffer(host, p, uri, { Authorization: `Basic ${token}` }, 1800);
          if (second.status === 200 && second.buffer.length > 256) {
            return { ok: true, contentType: second.headers['content-type'] || 'image/jpeg', buffer: second.buffer, port: p };
          }
        }
      }
    } catch {
      // try next candidate port
    }
  }
  return { ok: false, error: 'Snapshot HTTP CGI indisponível nas portas testadas.' };
}

/* --------------------- Zero-Dep HTTP Digest Text GET ---------------------- */
async function digestHttpGetText(host, port, uri, username = 'admin', password = '', timeoutMs = 3500) {
  const first = await httpGetBuffer(host, port, uri, {}, timeoutMs);
  if (first.status === 200) {
    return { ok: true, status: 200, text: first.buffer.toString('utf-8') };
  }
  if (first.status === 401) {
    const wwwAuth = String(first.headers['www-authenticate'] || '');
    const challenge = parseDigestChallenge(wwwAuth);
    if (challenge) {
      const authHeader = buildDigestAuthHeader({ challenge, method: 'GET', uri, username, password });
      const second = await httpGetBuffer(host, port, uri, { Authorization: authHeader }, timeoutMs);
      return { ok: second.status === 200, status: second.status, text: second.buffer.toString('utf-8') };
    }
    if (/^basic/i.test(wwwAuth)) {
      const token = Buffer.from(`${username}:${password}`).toString('base64');
      const second = await httpGetBuffer(host, port, uri, { Authorization: `Basic ${token}` }, timeoutMs);
      return { ok: second.status === 200, status: second.status, text: second.buffer.toString('utf-8') };
    }
  }
  return { ok: false, status: first.status, text: first.buffer.toString('utf-8') };
}

function parseDahuaTimeToSec(str) {
  const m = /(\d{2}):(\d{2}):(\d{2})/.exec(String(str || ''));
  if (!m) return null;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

function parseDahuaDateIso(str) {
  const m = /(\d{4})-(\d{2})-(\d{2})/.exec(String(str || ''));
  if (!m) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

function mapDahuaRecordToType(rec = {}) {
  const joined = [
    rec['Flags[0]'],
    rec['Flags[1]'],
    rec['Flags[2]'],
    rec['Events[0]'],
    rec['Events[1]'],
    rec['Events[2]'],
    rec.Event,
    rec.Type,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  const filePath = String(rec.FilePath || '');
  if (joined.includes('alarm') || joined.includes('io') || /\[A\]/i.test(filePath)) return 'alarm';
  if (joined.includes('motion') || joined.includes('md') || /\[M\]/i.test(filePath)) return 'motion';
  if (joined.includes('ivs') || joined.includes('smart') || /\[I\]|\[S\]/i.test(filePath)) return 'smart';
  if (joined.includes('pos') || /\[P\]/i.test(filePath)) return 'pos';
  return 'regular';
}

function parseDahuaFindItems(text) {
  const items = {};
  for (const line of String(text || '').split(/\r?\n/)) {
    const im = /^items\[(\d+)\]\.([^=]+)=(.*)$/.exec(line.trim());
    if (!im) continue;
    const idx = im[1];
    if (!items[idx]) items[idx] = {};
    items[idx][im[2]] = im[3];
  }
  return Object.values(items);
}

async function runMediaFileFind({
  host,
  port,
  username,
  password,
  channel,
  startStr,
  endStr,
  extraQuery = '',
  maxBatches = 25,
  batchSize = 100,
}) {
  const chZero = Math.max(0, Number(channel) - 1);
  const chOne = Math.max(1, Number(channel) || 1);
  let objectId = null;
  try {
    const created = await digestHttpGetText(
      host,
      port,
      '/cgi-bin/mediaFileFind.cgi?action=factory.create',
      username,
      password,
      3000
    );
    if (!created.ok) return { ok: false, items: [] };
    const m = /result=(\d+)/i.exec(created.text);
    if (!m) return { ok: false, items: [] };
    objectId = m[1];

    let findOk = false;
    for (const chIdx of [chZero, chOne]) {
      const startUri =
        `/cgi-bin/mediaFileFind.cgi?action=findFile&object=${objectId}` +
        `&condition.Channel=${chIdx}&condition.StartTime=${startStr}&condition.EndTime=${endStr}${extraQuery}`;
      const findRes = await digestHttpGetText(host, port, startUri, username, password, 3500);
      if (findRes.ok && /\bOK\b/i.test(findRes.text)) {
        findOk = true;
        break;
      }
    }
    if (!findOk) return { ok: true, items: [] };

    const collected = [];
    for (let batch = 0; batch < maxBatches; batch++) {
      const nextRes = await digestHttpGetText(
        host,
        port,
        `/cgi-bin/mediaFileFind.cgi?action=findNextFile&object=${objectId}&count=${batchSize}`,
        username,
        password,
        4500
      );
      if (!nextRes.ok) break;
      const foundMatch = /found=(\d+)/i.exec(nextRes.text);
      const foundCount = foundMatch ? Number(foundMatch[1]) : 0;
      const batchItems = parseDahuaFindItems(nextRes.text);
      if (batchItems.length === 0) break;
      collected.push(...batchItems);
      if (foundCount === 0 || batchItems.length < batchSize) break;
    }
    return { ok: true, items: collected };
  } catch {
    return { ok: false, items: [] };
  } finally {
    if (objectId) {
      digestHttpGetText(host, port, `/cgi-bin/mediaFileFind.cgi?action=close&object=${objectId}`, username, password, 1000).catch(() => {});
      digestHttpGetText(host, port, `/cgi-bin/mediaFileFind.cgi?action=destroy&object=${objectId}`, username, password, 1000).catch(() => {});
    }
  }
}

async function listDvrRecordings({ ip, webPort = 80, username = 'admin', password = '', channel = 1, date }) {
  const host = String(ip || '').trim();
  if (!host || !date) return { ok: false, segments: [], error: 'IP ou data ausente.' };
  const candidatePorts = Array.from(new Set([Number(webPort) || 80, 80, 8080].filter((p) => p > 0)));
  const startStr = `${date}%2000:00:00`;
  const endStr = `${date}%2023:59:59`;

  for (const port of candidatePorts) {
    const allRes = await runMediaFileFind({
      host,
      port,
      username,
      password,
      channel,
      startStr,
      endStr,
      maxBatches: 25,
      batchSize: 100,
    });
    if (!allRes.ok) continue;

    // Also run a dedicated VideoMotion query so overlapping continuous [R] recordings never hide DM yellow bars
    const dmRes = await runMediaFileFind({
      host,
      port,
      username,
      password,
      channel,
      startStr,
      endStr,
      extraQuery: '&condition.Flags[0]=Event&condition.Events[0]=VideoMotion',
      maxBatches: 25,
      batchSize: 100,
    });

    const seen = new Set();
    const segments = [];
    const pushSeg = (sSec, eSec, type) => {
      if (sSec === null || eSec === null || eSec <= sSec) return;
      const key = `${type}_${sSec}_${eSec}`;
      if (seen.has(key)) return;
      seen.add(key);
      segments.push({ startSec: sSec, endSec: eSec, type });
    };

    for (const rec of allRes.items) {
      pushSeg(parseDahuaTimeToSec(rec.StartTime), parseDahuaTimeToSec(rec.EndTime), mapDahuaRecordToType(rec));
    }
    if (dmRes.ok) {
      for (const rec of dmRes.items) {
        pushSeg(parseDahuaTimeToSec(rec.StartTime), parseDahuaTimeToSec(rec.EndTime), 'motion');
      }
    }

    segments.sort((a, b) => a.startSec - b.startSec);
    return { ok: true, segments, port };
  }
  return { ok: false, segments: [], error: 'Não foi possível consultar gravações via HTTP CGI no DVR.' };
}

async function listDvrRecordedDays({ ip, webPort = 80, username = 'admin', password = '', channel = 1, year, month }) {
  const host = String(ip || '').trim();
  const y = Number(year);
  const m = Number(month); // 1..12
  if (!host || !y || !m || m < 1 || m > 12) {
    return { ok: false, days: [], error: 'Parâmetros de mês inválidos.' };
  }
  const mm = String(m).padStart(2, '0');
  const daysInMonth = new Date(y, m, 0).getDate();
  const candidatePorts = Array.from(new Set([Number(webPort) || 80, 80, 8080].filter((p) => p > 0)));
  const monthStart = `${y}-${mm}-01%2000:00:00`;
  const monthEnd = `${y}-${mm}-${String(daysInMonth).padStart(2, '0')}%2023:59:59`;

  for (const port of candidatePorts) {
    // Fast probe: query each day in parallel (4 workers, count=1) for 100% accurate HDD presence even on huge months
    const monthDays = new Set();
    const firstQuick = await runMediaFileFind({
      host,
      port,
      username,
      password,
      channel,
      startStr: monthStart,
      endStr: monthEnd,
      maxBatches: 1,
      batchSize: 100,
    });
    if (!firstQuick.ok) continue;

    for (const rec of firstQuick.items) {
      const d1 = parseDahuaDateIso(rec.StartTime);
      const d2 = parseDahuaDateIso(rec.EndTime);
      const d3 = parseDahuaDateIso(rec.FilePath);
      if (d1 && d1.startsWith(`${y}-${mm}-`)) monthDays.add(d1);
      if (d2 && d2.startsWith(`${y}-${mm}-`)) monthDays.add(d2);
      if (d3 && d3.startsWith(`${y}-${mm}-`)) monthDays.add(d3);
    }

    // Check remaining days (up to today if current month) with count=1 so every recorded day turns green reliably
    const now = new Date();
    const maxDay =
      y === now.getFullYear() && m === now.getMonth() + 1
        ? Math.min(daysInMonth, now.getDate())
        : y > now.getFullYear() || (y === now.getFullYear() && m > now.getMonth() + 1)
        ? 0
        : daysInMonth;

    const toCheck = [];
    for (let d = 1; d <= maxDay; d++) {
      const iso = `${y}-${mm}-${String(d).padStart(2, '0')}`;
      if (!monthDays.has(iso)) toCheck.push(iso);
    }

    let cursor = 0;
    const workers = Array.from({ length: Math.min(4, toCheck.length) }, async () => {
      while (cursor < toCheck.length) {
        const iso = toCheck[cursor++];
        if (!iso) break;
        const r = await runMediaFileFind({
          host,
          port,
          username,
          password,
          channel,
          startStr: `${iso}%2000:00:00`,
          endStr: `${iso}%2023:59:59`,
          maxBatches: 1,
          batchSize: 1,
        });
        if (r.ok && r.items.length > 0) monthDays.add(iso);
      }
    });
    await Promise.all(workers);

    return { ok: true, days: Array.from(monthDays).sort(), port };
  }
  return { ok: false, days: [], error: 'Não foi possível consultar os dias gravados no HD do DVR.' };
}

function formatDahuaRtspTimestamp(dateStr, timeSec) {
  const now = new Date();
  const localToday = `${now.getFullYear()}_${String(now.getMonth() + 1).padStart(2, '0')}_${String(now.getDate()).padStart(2, '0')}`;
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))
    ? String(dateStr).replace(/-/g, '_')
    : localToday;
  const total = Math.max(0, Math.min(86399, Math.floor(Number(timeSec) || 0)));
  const hh = String(Math.floor(total / 3600)).padStart(2, '0');
  const mm = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const ss = String(total % 60).padStart(2, '0');
  return `${safeDate}_${hh}_${mm}_${ss}`;
}

/* ----------------- Zero-Dep RTSP Scale Trick-Play Proxy ------------------- */
// RFC 2326 Scale header injection for Intelbras/Dahua DVRs so go2rtc streams
// continuous keyframe-paced fast-forward (2x..16x) and reverse (-1x..-4x) video.
let rtspProxyServer = null;
let rtspProxyPort = 0;
const rtspProxyTargets = new Map();
const rtspProxyStats = new Map();

function pruneRtspProxyTargets() {
  const cutoff = Date.now() - 30 * 60 * 1000;
  for (const [k, v] of rtspProxyTargets.entries()) {
    if (!v || v.createdAt < cutoff) rtspProxyTargets.delete(k);
  }
  for (const [k, v] of rtspProxyStats.entries()) {
    if (!v || v.createdAt < cutoff) rtspProxyStats.delete(k);
  }
}

function getRtspProxyStats(token) {
  const key = String(token || '');
  const st = rtspProxyStats.get(key);
  if (!st) return { ok: false };
  const elapsedSec = st.playOkAt > 0 ? Math.max(0.25, (Date.now() - st.playOkAt) / 1000) : 0;
  const kbps = elapsedSec > 0 ? Math.round((st.bytesReceived * 8) / 1000 / elapsedSec) : 0;
  return {
    ok: true,
    token: key,
    requestedScale: st.requestedScale,
    echoedScale: st.echoedScale,
    acceptedRateControl: Boolean(st.acceptedRateControl),
    attempt: st.attempt || '',
    statusCode: st.statusCode || 0,
    bytesReceived: st.bytesReceived || 0,
    kbps,
    elapsedSec: Number(elapsedSec.toFixed(1)),
  };
}

function parseRtspMessageHead(buf) {
  const idx = buf.indexOf('\r\n\r\n');
  if (idx === -1) return null;
  const headerStr = buf.slice(0, idx).toString('utf-8');
  const lines = headerStr.split('\r\n');
  const startLine = lines[0] || '';
  const headers = {};
  const headerOrder = [];
  for (let i = 1; i < lines.length; i++) {
    const colon = lines[i].indexOf(':');
    if (colon === -1) continue;
    const rawName = lines[i].slice(0, colon).trim();
    const val = lines[i].slice(colon + 1).trim();
    const lower = rawName.toLowerCase();
    headers[lower] = { name: rawName, value: val };
    headerOrder.push(lower);
  }
  const contentLength = headers['content-length'] ? parseInt(headers['content-length'].value, 10) || 0 : 0;
  const totalLength = idx + 4 + contentLength;
  if (buf.length < totalLength) return null;
  const body = buf.slice(idx + 4, totalLength);
  return { startLine, headers, headerOrder, body, totalLength };
}

function serializeRtspMessage(startLine, headersMap, bodyBuf) {
  const body = bodyBuf && bodyBuf.length > 0 ? bodyBuf : null;
  const outHeaders = [];
  let wroteLen = false;
  for (const [lower, entry] of Object.entries(headersMap)) {
    if (!entry) continue;
    if (lower === 'content-length') {
      if (body) {
        outHeaders.push(`Content-Length: ${body.length}`);
        wroteLen = true;
      }
      continue;
    }
    outHeaders.push(`${entry.name}: ${entry.value}`);
  }
  if (body && !wroteLen) {
    outHeaders.push(`Content-Length: ${body.length}`);
  }
  const head = Buffer.from(`${startLine}\r\n${outHeaders.join('\r\n')}\r\n\r\n`, 'utf-8');
  return body ? Buffer.concat([head, body]) : head;
}

function ensureRtspProxyServer() {
  if (rtspProxyServer && rtspProxyPort > 0) {
    return Promise.resolve(rtspProxyPort);
  }
  return new Promise((resolve, reject) => {
    const srv = net.createServer((clientSocket) => {
      let mode = 'init'; // 'init' | 'rtsp' | 'pipe' | 'closed'
      let upstreamSocket = null;
      let clientBuf = Buffer.alloc(0);
      let upstreamBuf = Buffer.alloc(0);
      let target = null;
      let targetToken = '';
      let proxyBase = '';
      let dvrBase = '';
      let dvrContentBase = '';
      let cachedAuth = null; // { type: 'digest', challenge } | { type: 'basic', token }
      let upstreamCSeq = 1;
      const pending = new Map(); // upCSeq -> { clientCSeq, method, outUri, baseHeaders, body, retriedAuth, playAttempt }

      const destroyBoth = () => {
        if (mode === 'closed') return;
        mode = 'closed';
        try { clientSocket.destroy(); } catch { /* ignore */ }
        if (upstreamSocket) {
          try { upstreamSocket.destroy(); } catch { /* ignore */ }
        }
      };

      const buildAuthForRequest = (method, uri) => {
        if (!cachedAuth || !target) return null;
        if (cachedAuth.type === 'digest') {
          return buildDigestAuthHeader({
            challenge: cachedAuth.challenge,
            method,
            uri,
            username: target.username,
            password: target.password,
          });
        }
        if (cachedAuth.type === 'basic') {
          return `Basic ${cachedAuth.token}`;
        }
        return null;
      };

      const rewriteClientUriToDvr = (rawUri) => {
        if (rawUri === '*') return '*';
        if (proxyBase && rawUri.startsWith(proxyBase)) {
          const rest = rawUri.slice(proxyBase.length);
          if (!rest || rest === '/') return `${dvrBase}${target.pathAndQuery}`;
          if (rest.startsWith('/cam/')) return `${dvrBase}${rest}`;
          // Resolve trackID relative to DVR Content-Base if provided in DESCRIBE
          if (dvrContentBase) {
            const cb = dvrContentBase.endsWith('/') ? dvrContentBase.slice(0, -1) : dvrContentBase;
            return `${cb}${rest.startsWith('/') ? rest : '/' + rest}`;
          }
          const pathOnly = target.pathAndQuery.split('?')[0];
          const sep = rest.startsWith('/') ? '' : '/';
          return `${dvrBase}${pathOnly}${sep}${rest}`;
        }
        return rawUri;
      };

      const rewriteDvrUriToProxy = (rawUrl) => {
        if (!rawUrl || !proxyBase) return rawUrl;
        try {
          if (/^rtsp:\/\//i.test(rawUrl)) {
            const parsed = new URL(rawUrl);
            const pathPart = parsed.pathname + parsed.search;
            return `${proxyBase}${pathPart}`;
          }
        } catch {
          // leave relative URLs untouched
        }
        return rawUrl;
      };

      const PLAY_ATTEMPTS = ['scale_speed_rc', 'scale_speed', 'speed_rc', 'rc_only', 'plain'];

      const sendUpstream = (reqInfo) => {
        if (!upstreamSocket || mode !== 'rtsp') return;
        const cseq = upstreamCSeq++;
        const hdrs = { ...reqInfo.baseHeaders };
        hdrs['cseq'] = { name: 'CSeq', value: String(cseq) };

        let appliedAttempt = 'plain';
        // Multi-strategy RTSP trick-play negotiation for Intelbras/Dahua DVRs:
        // Try Scale + Speed + Rate-Control: no first, falling back cleanly if firmware rejects any header.
        if (reqInfo.method === 'PLAY' && target.scale !== 1) {
          const attemptIdx = Math.min(PLAY_ATTEMPTS.length - 1, Math.max(0, reqInfo.playAttempt || 0));
          appliedAttempt = PLAY_ATTEMPTS[attemptIdx];
          delete hdrs['scale'];
          delete hdrs['speed'];
          delete hdrs['rate-control'];

          if (appliedAttempt === 'scale_speed_rc') {
            hdrs['scale'] = { name: 'Scale', value: Number(target.scale).toFixed(1) };
            hdrs['speed'] = { name: 'Speed', value: '1.0' };
            hdrs['rate-control'] = { name: 'Rate-Control', value: 'no' };
            if (!hdrs['range']) hdrs['range'] = { name: 'Range', value: 'npt=0.000-' };
          } else if (appliedAttempt === 'scale_speed') {
            hdrs['scale'] = { name: 'Scale', value: Number(target.scale).toFixed(4) };
            hdrs['speed'] = { name: 'Speed', value: '1.0000' };
            if (!hdrs['range']) hdrs['range'] = { name: 'Range', value: 'npt=0.000-' };
          } else if (appliedAttempt === 'speed_rc') {
            hdrs['speed'] = { name: 'Speed', value: Math.abs(Number(target.scale)).toFixed(1) };
            hdrs['rate-control'] = { name: 'Rate-Control', value: 'no' };
          } else if (appliedAttempt === 'rc_only') {
            hdrs['rate-control'] = { name: 'Rate-Control', value: 'no' };
          }
        }

        pending.set(cseq, { ...reqInfo, appliedAttempt });
        const authVal = buildAuthForRequest(reqInfo.method, reqInfo.outUri);
        if (authVal) {
          hdrs['authorization'] = { name: 'Authorization', value: authVal };
        }
        const packet = serializeRtspMessage(`${reqInfo.method} ${reqInfo.outUri} RTSP/1.0`, hdrs, reqInfo.body);
        upstreamSocket.write(packet);
      };

      const switchToRawPipe = () => {
        if (mode !== 'rtsp' || !upstreamSocket) return;
        mode = 'pipe';
        const st = targetToken ? rtspProxyStats.get(targetToken) : null;
        if (st) {
          st.playOkAt = Date.now();
          if (upstreamBuf.length > 0) st.bytesReceived += upstreamBuf.length;
        }
        if (upstreamBuf.length > 0) {
          clientSocket.write(upstreamBuf);
          upstreamBuf = Buffer.alloc(0);
        }
        if (clientBuf.length > 0) {
          upstreamSocket.write(clientBuf);
          clientBuf = Buffer.alloc(0);
        }
        if (st) {
          upstreamSocket.on('data', (rawChunk) => {
            st.bytesReceived += rawChunk.length;
          });
        }
        upstreamSocket.pipe(clientSocket);
        clientSocket.pipe(upstreamSocket);
      };

      const processClientBuffer = () => {
        while (mode === 'rtsp') {
          const msg = parseRtspMessageHead(clientBuf);
          if (!msg) break;
          clientBuf = clientBuf.slice(msg.totalLength);
          const parts = msg.startLine.split(' ');
          const method = (parts[0] || '').toUpperCase();
          const rawUri = parts[1] || '*';
          const outUri = rewriteClientUriToDvr(rawUri);
          const clientCSeq = msg.headers['cseq'] ? msg.headers['cseq'].value : '1';
          const baseHeaders = { ...msg.headers };
          delete baseHeaders['authorization'];
          sendUpstream({
            clientCSeq,
            method,
            outUri,
            baseHeaders,
            body: msg.body,
            retriedAuth: false,
            playAttempt: 0,
          });
        }
      };

      const processUpstreamBuffer = () => {
        while (mode === 'rtsp') {
          // Guard against early interleaved RTP '$' byte
          if (upstreamBuf.length > 0 && upstreamBuf[0] === 0x24) {
            switchToRawPipe();
            return;
          }
          const msg = parseRtspMessageHead(upstreamBuf);
          if (!msg) break;
          upstreamBuf = upstreamBuf.slice(msg.totalLength);

          const statusMatch = /^RTSP\/1\.\d\s+(\d{3})/i.exec(msg.startLine);
          const statusCode = statusMatch ? parseInt(statusMatch[1], 10) : 0;
          const resCSeq = msg.headers['cseq'] ? parseInt(msg.headers['cseq'].value, 10) : 0;
          const reqInfo = pending.get(resCSeq);
          if (reqInfo) pending.delete(resCSeq);

          // Transparent 401 Digest / Basic retry
          if (statusCode === 401 && reqInfo && !reqInfo.retriedAuth) {
            const wwwAuth = msg.headers['www-authenticate'] ? msg.headers['www-authenticate'].value : '';
            const digestChallenge = parseDigestChallenge(wwwAuth);
            if (digestChallenge) {
              cachedAuth = { type: 'digest', challenge: digestChallenge };
              sendUpstream({ ...reqInfo, retriedAuth: true });
              continue;
            }
            if (/^basic/i.test(wwwAuth)) {
              cachedAuth = {
                type: 'basic',
                token: Buffer.from(`${target.username}:${target.password}`).toString('base64'),
              };
              sendUpstream({ ...reqInfo, retriedAuth: true });
              continue;
            }
          }

          // Advance through PLAY header negotiation strategies if DVR firmware rejects Scale / Rate-Control / Speed
          if (
            reqInfo &&
            reqInfo.method === 'PLAY' &&
            target.scale !== 1 &&
            (reqInfo.playAttempt || 0) < PLAY_ATTEMPTS.length - 1 &&
            [400, 405, 451, 455, 461, 500, 501, 505, 551].includes(statusCode)
          ) {
            sendUpstream({ ...reqInfo, playAttempt: (reqInfo.playAttempt || 0) + 1 });
            continue;
          }

          // Record actual DVR echoed Scale / Rate-Control on PLAY response so UI knows truth!
          if (reqInfo && reqInfo.method === 'PLAY' && targetToken) {
            const st = rtspProxyStats.get(targetToken);
            if (st) {
              st.statusCode = statusCode;
              st.attempt = reqInfo.appliedAttempt || 'plain';
              const echoScaleStr = msg.headers['scale'] ? msg.headers['scale'].value : '';
              const echoMatch = /([+-]?\d+(?:\.\d+)?)/.exec(echoScaleStr);
              st.echoedScale = echoMatch ? parseFloat(echoMatch[1]) : 1;
              const echoRc = msg.headers['rate-control'] ? msg.headers['rate-control'].value : '';
              st.acceptedRateControl = /no/i.test(echoRc) || (
                statusCode >= 200 &&
                statusCode < 300 &&
                (reqInfo.appliedAttempt === 'scale_speed_rc' || reqInfo.appliedAttempt === 'speed_rc' || reqInfo.appliedAttempt === 'rc_only') &&
                !/yes/i.test(echoRc)
              );
            }
          }

          const outHeaders = { ...msg.headers };
          if (reqInfo) {
            outHeaders['cseq'] = { name: 'CSeq', value: String(reqInfo.clientCSeq) };
          }
          // Preserve DVR Content-Base for SETUP resolution & rewrite to proxy URL for go2rtc
          if (outHeaders['content-base']) {
            dvrContentBase = outHeaders['content-base'].value;
            outHeaders['content-base'] = {
              name: 'Content-Base',
              value: rewriteDvrUriToProxy(outHeaders['content-base'].value),
            };
          }
          if (outHeaders['content-location']) {
            outHeaders['content-location'] = {
              name: 'Content-Location',
              value: rewriteDvrUriToProxy(outHeaders['content-location'].value),
            };
          }

          let outBody = msg.body;
          const ctype = outHeaders['content-type'] ? outHeaders['content-type'].value.toLowerCase() : '';
          if (outBody && outBody.length > 0 && ctype.includes('sdp')) {
            const sdpText = outBody.toString('utf-8').replace(
              /(^|\r?\n)(a=control:)(rtsp:\/\/[^\r\n]+)/gi,
              (_m, pfx, key, uri) => `${pfx}${key}${rewriteDvrUriToProxy(uri)}`
            );
            outBody = Buffer.from(sdpText, 'utf-8');
          }

          clientSocket.write(serializeRtspMessage(msg.startLine, outHeaders, outBody));

          // Once PLAY succeeds, raw-pipe RTP-over-TCP at zero-copy wire speed straight to go2rtc
          if (reqInfo && reqInfo.method === 'PLAY' && statusCode >= 200 && statusCode < 300) {
            switchToRawPipe();
            return;
          }
        }
      };

      clientSocket.on('data', (chunk) => {
        if (mode === 'pipe' || mode === 'closed') return;
        clientBuf = Buffer.concat([clientBuf, chunk]);

        if (mode === 'init') {
          const head = parseRtspMessageHead(clientBuf);
          if (!head) return;
          const parts = head.startLine.split(' ');
          const rawUri = parts[1] || '';
          const tokMatch = /rtsp:\/\/[^/]+\/([a-f0-9]+)/i.exec(rawUri);
          const token = tokMatch ? tokMatch[1] : '';
          target = rtspProxyTargets.get(token);
          if (!target) {
            clientSocket.end('RTSP/1.0 404 Not Found\r\nCSeq: 1\r\n\r\n');
            destroyBoth();
            return;
          }
          targetToken = token;
          proxyBase = `rtsp://127.0.0.1:${rtspProxyPort}/${token}`;
          dvrBase = `rtsp://${target.host}:${target.rtspPort}`;
          mode = 'rtsp';

          upstreamSocket = net.connect({ host: target.host, port: target.rtspPort });
          upstreamSocket.setNoDelay(true);
          upstreamSocket.setTimeout(10000);
          clientSocket.setNoDelay(true);

          upstreamSocket.on('connect', () => {
            upstreamSocket.setTimeout(0);
            processClientBuffer();
          });
          upstreamSocket.on('data', (uChunk) => {
            if (mode !== 'rtsp') return;
            upstreamBuf = Buffer.concat([upstreamBuf, uChunk]);
            processUpstreamBuffer();
          });
          upstreamSocket.on('timeout', destroyBoth);
          upstreamSocket.on('error', destroyBoth);
          upstreamSocket.on('close', destroyBoth);
          return;
        }

        if (mode === 'rtsp') {
          if (upstreamSocket && !upstreamSocket.connecting) {
            processClientBuffer();
          }
        }
      });

      clientSocket.on('error', destroyBoth);
      clientSocket.on('close', destroyBoth);
    });

    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      rtspProxyServer = srv;
      rtspProxyPort = srv.address().port;
      resolve(rtspProxyPort);
    });
  });
}

async function startPlaybackStream({ device, channelNumber = 1, date, startTimeSec = 0, endTimeSec = 86399, scale = 1 }) {
  if (!device || !device.ip) {
    return { ok: false, error: 'Dispositivo inválido para reprodução.' };
  }
  if (device.connectionMode === 'cloud') {
    return { ok: false, error: 'Reprodução RTSP requer conexão IP/Domínio local.' };
  }
  const health = await checkGo2RtcHealth();
  if (!health.running) {
    const started = await startGo2Rtc([device]);
    if (!started.running) {
      return { ok: false, error: started.message || 'Motor go2rtc não está em execução.' };
    }
  }

  const host = (device.connectionMode === 'alt_ip' && device.altIp ? device.altIp : device.ip).trim();
  const rtspPort = Number(device.rtspPort) || 554;
  const rawUser = String(device.username || 'admin');
  const rawPass = String(device.password || '');
  const user = safeRtspCred(rawUser);
  const pass = safeRtspCred(rawPass);
  const ch = Math.max(1, Number(channelNumber) || 1);
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const nowSec = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  const requestedScale = Number(scale);
  const safeScale = Number.isFinite(requestedScale) && requestedScale !== 0
    ? Math.max(-16, Math.min(16, requestedScale))
    : 1;
  const useScaleProxy = Math.abs(safeScale) >= 2 || safeScale < 0;

  let safeStart = Math.max(0, Math.min(86399, Math.floor(Number(startTimeSec) || 0)));
  let safeEnd = Math.max(safeStart + 60, Math.min(86399, Math.floor(Number(endTimeSec) || 86399)));
  if (safeScale < 0) {
    // Reverse playback streams backward inside [starttime, endtime]
    safeEnd = Math.max(60, Math.min(86399, safeStart));
    safeStart = Math.max(0, safeEnd - 3600);
  }
  if (date === todayStr && safeEnd > nowSec) {
    safeEnd = Math.max(60, nowSec);
    if (safeStart >= safeEnd) {
      safeStart = Math.max(0, safeEnd - 300);
    }
  }
  const startTs = formatDahuaRtspTimestamp(date, safeStart);
  const endTs = formatDahuaRtspTimestamp(date, safeEnd);
  const pathAndQuery = `/cam/playback?channel=${ch}&starttime=${startTs}&endtime=${endTs}`;
  // "_pbs_" marks a proxied Scale trick-play stream so Go2RtcPlayer requests video-only codecs
  const streamTag = useScaleProxy ? 'pbs' : 'pb';
  const streamName = `${device.id}_${streamTag}_ch${ch}_${Date.now()}`;

  let rtspUrl;
  let proxyToken = '';
  if (useScaleProxy) {
    pruneRtspProxyTargets();
    const proxyPort = await ensureRtspProxyServer();
    proxyToken = crypto.randomBytes(8).toString('hex');
    rtspProxyTargets.set(proxyToken, {
      host,
      rtspPort,
      username: rawUser,
      password: rawPass,
      pathAndQuery,
      scale: safeScale,
      createdAt: Date.now(),
    });
    rtspProxyStats.set(proxyToken, {
      requestedScale: safeScale,
      echoedScale: 1,
      acceptedRateControl: false,
      attempt: '',
      statusCode: 0,
      bytesReceived: 0,
      playOkAt: 0,
      createdAt: Date.now(),
    });
    rtspUrl = `rtsp://127.0.0.1:${proxyPort}/${proxyToken}#backchannel=0`;
  } else {
    rtspUrl = `rtsp://${user}:${pass}@${host}:${rtspPort}${pathAndQuery}#backchannel=0`;
  }

  const uri = `/api/streams?name=${encodeURIComponent(streamName)}&src=${encodeURIComponent(rtspUrl)}`;
  const ok = await httpPutEmpty('127.0.0.1', GO2RTC_PORT, uri);
  if (!ok) {
    return { ok: false, error: 'go2rtc não aceitou registrar o stream de reprodução RTSP.' };
  }
  return { ok: true, streamName, port: GO2RTC_PORT, proxied: useScaleProxy, proxyToken, appliedScale: safeScale };
}

/* --------------------- go2rtc Local Gateway Engine ------------------------ */
function findGo2RtcExecutable() {
  const exeNames = process.platform === 'win32'
    ? ['go2rtc.exe', 'go2rtc_windows_amd64.exe']
    : ['go2rtc'];
  const dirs = [
    path.join(process.resourcesPath || '', 'go2rtc'),
    FOLDERS.go2rtc,
    path.join(__dirname, '..', 'go2rtc'),
    path.join(app.getAppPath(), 'go2rtc'),
  ];
  for (const dir of dirs) {
    if (!dir) continue;
    for (const exeName of exeNames) {
      const candidate = path.join(dir, exeName);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return null;
}

function safeRtspCred(value) {
  return encodeURIComponent(String(value || ''));
}

function buildGo2RtcStreamsMap(devices = []) {
  const streams = {};
  for (const dev of devices) {
    if (!dev || !dev.ip) continue;
    // Only IP/domain/alt_ip modes can generate direct LAN RTSP URLs
    const host = (dev.connectionMode === 'alt_ip' && dev.altIp ? dev.altIp : dev.ip).trim();
    if (!host || dev.connectionMode === 'cloud') continue;
    const rtspPort = Number(dev.rtspPort) || 554;
    const user = safeRtspCred(dev.username || 'admin');
    const pass = safeRtspCred(dev.password || '');
    const count = Math.max(1, Math.min(32, dev.channels?.length || 16));

    for (let i = 1; i <= count; i++) {
      const baseId = `${dev.id}_ch${i}`;
      // #backchannel=0 evita travamentos/bloqueios no servidor RTSP de DVRs Intelbras/Dahua
      streams[`${baseId}_sub`] = `rtsp://${user}:${pass}@${host}:${rtspPort}/cam/realmonitor?channel=${i}&subtype=1#backchannel=0`;
      streams[`${baseId}_main`] = `rtsp://${user}:${pass}@${host}:${rtspPort}/cam/realmonitor?channel=${i}&subtype=0#backchannel=0`;
    }
  }
  return streams;
}

function writeGo2RtcYaml(devices = []) {
  ensureFolders();
  const streams = buildGo2RtcStreamsMap(devices);
  const lines = [
    '# Gerado automaticamente pelo MVideo Security (Sistema Criado por James Oliveira)',
    'api:',
    `  listen: "127.0.0.1:${GO2RTC_PORT}"`,
    '  origin: "*"',
    'rtsp:',
    `  listen: "127.0.0.1:${GO2RTC_RTSP_PORT}"`,
    'streams:',
  ];
  const entries = Object.entries(streams);
  if (entries.length === 0) {
    lines.push('  {}');
  } else {
    for (const [k, v] of entries) {
      lines.push(`  ${k}: "${v.replace(/"/g, '\\"')}"`);
    }
  }
  // Preload video-only on sub streams (up to 16) so cameras open instantaneously with zero RTSP handshake delay
  const subKeys = entries.map(([k]) => k).filter((k) => k.endsWith('_sub')).slice(0, 16);
  if (subKeys.length > 0) {
    lines.push('preload:');
    for (const sk of subKeys) {
      lines.push(`  ${sk}: "video"`);
    }
  }
  const yamlPath = path.join(FOLDERS.go2rtc, 'go2rtc.yaml');
  fs.writeFileSync(yamlPath, lines.join('\n') + '\n', 'utf-8');
  return yamlPath;
}

async function checkGo2RtcHealth() {
  try {
    const res = await httpGetBuffer('127.0.0.1', GO2RTC_PORT, '/api/streams', {}, 1200);
    if (res.status === 200) {
      let streamCount = 0;
      try {
        const parsed = JSON.parse(res.buffer.toString('utf-8'));
        streamCount = Object.keys(parsed || {}).length;
      } catch {
        streamCount = 0;
      }
      return { running: true, port: GO2RTC_PORT, streamCount };
    }
  } catch {
    // not running
  }
  return { running: false, port: GO2RTC_PORT, streamCount: 0 };
}

function httpPutEmpty(host, port, uri) {
  return new Promise((resolve) => {
    const req = http.request({ hostname: host, port, path: uri, method: 'PUT', timeout: 1500 }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode >= 200 && res.statusCode < 300));
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
    req.end();
  });
}

async function syncGo2RtcStreams(devices = []) {
  writeGo2RtcYaml(devices);
  const health = await checkGo2RtcHealth();
  if (!health.running) {
    return { ok: false, running: false, registered: 0, exePath: findGo2RtcExecutable() };
  }
  const streams = buildGo2RtcStreamsMap(devices);
  let registered = 0;
  for (const [name, src] of Object.entries(streams)) {
    const uri = `/api/streams?name=${encodeURIComponent(name)}&src=${encodeURIComponent(src)}`;
    const ok = await httpPutEmpty('127.0.0.1', GO2RTC_PORT, uri);
    if (ok) registered++;
  }
  return { ok: true, running: true, registered, port: GO2RTC_PORT, exePath: findGo2RtcExecutable() };
}

async function startGo2Rtc(devices = []) {
  const health = await checkGo2RtcHealth();
  if (health.running) {
    return syncGo2RtcStreams(devices);
  }
  const exePath = findGo2RtcExecutable();
  if (!exePath) {
    return {
      ok: false,
      running: false,
      exeFound: false,
      expectedPath: path.join(FOLDERS.go2rtc, process.platform === 'win32' ? 'go2rtc.exe' : 'go2rtc'),
      message: 'go2rtc.exe não encontrado. Coloque em C:\\MVideoSecurity\\go2rtc\\go2rtc.exe ou gere o .exe pelo GERAR-EXE.bat atualizado.',
    };
  }
  const yamlPath = writeGo2RtcYaml(devices);
  try {
    go2rtcProc = spawn(exePath, ['-config', yamlPath], {
      cwd: path.dirname(yamlPath),
      windowsHide: true,
      stdio: 'ignore',
    });
    go2rtcProc.on('exit', () => { go2rtcProc = null; });
  } catch (err) {
    return { ok: false, running: false, exeFound: true, message: err.message };
  }

  // Wait up to 6s for go2rtc API to come online (first launch may be scanned by Defender)
  for (let i = 0; i < 24; i++) {
    await new Promise((r) => setTimeout(r, 250));
    const check = await checkGo2RtcHealth();
    if (check.running) {
      return { ok: true, running: true, exeFound: true, port: GO2RTC_PORT, streamCount: check.streamCount };
    }
  }
  return { ok: false, running: false, exeFound: true, message: 'go2rtc iniciou mas ainda não respondeu na porta 1984.' };
}

function downloadFileWithRedirects(urlStr, destPath, maxRedirects = 6) {
  return new Promise((resolve, reject) => {
    if (maxRedirects < 0) {
      reject(new Error('Muitos redirecionamentos ao baixar go2rtc.'));
      return;
    }
    const client = urlStr.startsWith('https:') ? https : http;
    const req = client.get(
      urlStr,
      {
        headers: { 'User-Agent': 'MVideo-Security-Desktop/1.3' },
        timeout: 45000,
      },
      (res) => {
        const status = res.statusCode || 0;
        if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
          res.resume();
          const nextUrl = new URL(res.headers.location, urlStr).toString();
          downloadFileWithRedirects(nextUrl, destPath, maxRedirects - 1).then(resolve, reject);
          return;
        }
        if (status !== 200) {
          res.resume();
          reject(new Error(`GitHub retornou HTTP ${status} ao baixar go2rtc.`));
          return;
        }
        const out = fs.createWriteStream(destPath);
        res.pipe(out);
        out.on('finish', () => out.close(() => resolve(destPath)));
        out.on('error', (err) => {
          try { fs.unlinkSync(destPath); } catch { /* ignore */ }
          reject(err);
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('Tempo esgotado ao baixar go2rtc.')));
    req.on('error', reject);
  });
}

function findGo2RtcBinaryRecursive(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findGo2RtcBinaryRecursive(full);
      if (found) return found;
    } else if (/^go2rtc.*\.exe$/i.test(entry.name)) {
      return full;
    }
  }
  return null;
}

async function downloadAndInstallGo2Rtc(devices = []) {
  ensureFolders();
  const existing = findGo2RtcExecutable();
  if (existing) {
    return startGo2Rtc(devices);
  }
  if (process.platform !== 'win32') {
    return { ok: false, running: false, exeFound: false, message: 'Download automático suportado no Windows (.EXE).' };
  }

  const exeDest = path.join(FOLDERS.go2rtc, 'go2rtc.exe');
  const tmpZip = path.join(FOLDERS.go2rtc, `_go2rtc_${Date.now()}.zip`);
  const tmpExtract = path.join(FOLDERS.go2rtc, `_extract_${Date.now()}`);
  const downloadUrl = 'https://github.com/AlexxIT/go2rtc/releases/latest/download/go2rtc_win64.zip';

  try {
    await downloadFileWithRedirects(downloadUrl, tmpZip);
    const stat = fs.statSync(tmpZip);
    if (stat.size < 500_000) {
      throw new Error('Arquivo baixado inválido ou incompleto.');
    }
    const fd = fs.openSync(tmpZip, 'r');
    const sig = Buffer.alloc(4);
    fs.readSync(fd, sig, 0, 4, 0);
    fs.closeSync(fd);
    if (sig[0] !== 0x50 || sig[1] !== 0x4b) {
      throw new Error('Resposta recebida não é um ZIP válido.');
    }

    fs.mkdirSync(tmpExtract, { recursive: true });
    const safeZip = tmpZip.replace(/'/g, "''");
    const safeDest = tmpExtract.replace(/'/g, "''");
    await execFileAsync('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `Expand-Archive -LiteralPath '${safeZip}' -DestinationPath '${safeDest}' -Force`,
    ]);

    const foundExe = findGo2RtcBinaryRecursive(tmpExtract);
    if (!foundExe) {
      throw new Error('Executável go2rtc não foi encontrado dentro do pacote baixado.');
    }
    fs.copyFileSync(foundExe, exeDest);
    return await startGo2Rtc(devices);
  } catch (err) {
    return {
      ok: false,
      running: false,
      exeFound: Boolean(findGo2RtcExecutable()),
      expectedPath: exeDest,
      message: `Falha ao baixar go2rtc: ${err.message || 'verifique internet e antivírus'}.`,
    };
  } finally {
    try { fs.rmSync(tmpZip, { force: true }); } catch { /* ignore */ }
    try { fs.rmSync(tmpExtract, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

function stopGo2Rtc() {
  if (go2rtcProc) {
    try { go2rtcProc.kill(); } catch { /* ignore */ }
    go2rtcProc = null;
  }
  if (rtspProxyServer) {
    try { rtspProxyServer.close(); } catch { /* ignore */ }
    rtspProxyServer = null;
    rtspProxyPort = 0;
  }
  rtspProxyTargets.clear();
}

/* --------------------- Embedded Local HTTP Server ------------------------- */
function readJsonBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf-8') || '{}'));
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

function startLocalStaticServer() {
  return new Promise((resolve) => {
    server = http.createServer(async (req, res) => {
      const rawUrl = req.url || '/';
      const urlObj = new URL(rawUrl, 'http://127.0.0.1');
      const pathname = urlObj.pathname;

      // Local API routes (never leave localhost)
      if (pathname === '/api/gateway/status') {
        const health = await checkGo2RtcHealth();
        sendJson(res, 200, { ...health, exeFound: Boolean(findGo2RtcExecutable()), go2rtcFolder: FOLDERS.go2rtc });
        return;
      }
      if (pathname === '/api/gateway/start' && req.method === 'POST') {
        const body = await readJsonBody(req);
        sendJson(res, 200, await startGo2Rtc(body.devices || []));
        return;
      }
      if (pathname === '/api/gateway/install' && req.method === 'POST') {
        const body = await readJsonBody(req);
        sendJson(res, 200, await downloadAndInstallGo2Rtc(body.devices || []));
        return;
      }
      if (pathname === '/api/gateway/sync' && req.method === 'POST') {
        const body = await readJsonBody(req);
        sendJson(res, 200, await syncGo2RtcStreams(body.devices || []));
        return;
      }
      if (pathname === '/api/playback/start' && req.method === 'POST') {
        const body = await readJsonBody(req);
        sendJson(res, 200, await startPlaybackStream(body || {}));
        return;
      }
      if (pathname === '/api/playback/proxy-stats') {
        const token = urlObj.searchParams.get('token') || '';
        sendJson(res, 200, getRtspProxyStats(token));
        return;
      }
      if (pathname === '/api/playback/recordings' && req.method === 'POST') {
        const body = await readJsonBody(req);
        sendJson(res, 200, await listDvrRecordings(body || {}));
        return;
      }
      if (pathname === '/api/playback/calendar-days' && req.method === 'POST') {
        const body = await readJsonBody(req);
        sendJson(res, 200, await listDvrRecordedDays(body || {}));
        return;
      }
      if (pathname === '/api/device/test' && req.method === 'POST') {
        const body = await readJsonBody(req);
        sendJson(res, 200, await testDeviceConnectivity(body));
        return;
      }
      if (pathname === '/api/device/snapshot') {
        const ip = urlObj.searchParams.get('ip') || '';
        const webPort = Number(urlObj.searchParams.get('webPort')) || 80;
        const username = urlObj.searchParams.get('user') || 'admin';
        const password = urlObj.searchParams.get('pass') || '';
        const channel = Number(urlObj.searchParams.get('ch')) || 1;
        const result = await fetchDvrSnapshot({ ip, webPort, username, password, channel });
        if (!result.ok) {
          sendJson(res, 502, { ok: false, error: result.error });
          return;
        }
        res.writeHead(200, {
          'Content-Type': result.contentType || 'image/jpeg',
          'Cache-Control': 'no-store',
        });
        res.end(result.buffer);
        return;
      }

      // Static dist files
      const distDir = getActiveDistDir();
      let relPath = '/';
      try {
        relPath = decodeURIComponent(pathname);
      } catch {
        relPath = '/';
      }
      if (relPath === '/' || relPath === '') relPath = '/index.html';
      const safeRelPath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '').replace(/^[/\\]+/, '');

      const resolveInside = (baseDir, rel) => {
        const resolvedBase = path.resolve(baseDir);
        const target = path.resolve(resolvedBase, rel);
        if (target !== resolvedBase && !target.startsWith(resolvedBase + path.sep)) {
          return null;
        }
        return target;
      };

      let filePath = resolveInside(distDir, safeRelPath);
      if (!filePath || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        const bundledPath = resolveInside(BUNDLED_DIST, safeRelPath);
        if (bundledPath && fs.existsSync(bundledPath) && !fs.statSync(bundledPath).isDirectory()) {
          filePath = bundledPath;
        } else {
          filePath = path.join(distDir, 'index.html');
        }
      }

      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });

    server.listen(0, '127.0.0.1', () => {
      serverPort = server.address().port;
      resolve(serverPort);
    });
  });
}

async function createWindow() {
  ensureFolders();
  await startLocalStaticServer();
  // Best-effort auto-start of go2rtc gateway if present
  startGo2Rtc([]).catch(() => {});

  const iconCandidate = path.join(BUNDLED_DIST, 'assets', 'aistudio', 'image_fc0a3554.png');
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    title: 'MVideo Security — Sistema Criado por James Oliveira',
    backgroundColor: '#2c3035',
    autoHideMenuBar: true,
    ...(fs.existsSync(iconCandidate) ? { icon: iconCandidate } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  win.loadURL(`http://127.0.0.1:${serverPort}/`);
}

/* ---------------------------- IPC Handlers -------------------------------- */
ipcMain.handle('mvideo:open-folder', async (_event, folderKey) => {
  ensureFolders();
  const target = FOLDERS[folderKey] || FOLDERS.root;
  await shell.openPath(target);
  return { ok: true, target };
});

ipcMain.handle('mvideo:select-update-file', async () => {
  ensureFolders();
  const result = await dialog.showOpenDialog({
    title: 'Selecionar arquivo de atualização',
    defaultPath: FOLDERS.atualizacoes,
    properties: ['openFile'],
    filters: [
      { name: 'Atualização MVideo (.mvideo, .json, .html)', extensions: ['mvideo', 'json', 'html', 'htm'] },
    ],
  });
  if (result.canceled || !result.filePaths.length) return null;
  const filePath = result.filePaths[0];
  const stat = fs.statSync(filePath);
  const content = fs.readFileSync(filePath, 'utf-8');
  return { filePath, name: path.basename(filePath), sizeBytes: stat.size, content };
});

ipcMain.handle('mvideo:apply-html-update', async (_event, htmlContent) => {
  ensureFolders();
  fs.mkdirSync(FOLDERS.activeDist, { recursive: true });
  fs.writeFileSync(path.join(FOLDERS.activeDist, 'index.html'), htmlContent, 'utf-8');
  return { ok: true, target: FOLDERS.activeDist };
});

/* ------------------- Atomic ZIP Hot-Update Installer ---------------------- */
async function atomicExtractZipAndSwap(zipPath) {
  ensureFolders();
  const parentDir = FOLDERS.atualizacoes;
  const uid = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const tempDir = path.join(parentDir, `_tmp_upd_${uid}`);
  const backupDir = path.join(parentDir, `_bak_upd_${uid}`);

  try {
    fs.mkdirSync(tempDir, { recursive: true });

    if (process.platform === 'win32') {
      const safeZip = zipPath.replace(/'/g, "''");
      const safeDest = tempDir.replace(/'/g, "''");
      await execFileAsync('powershell.exe', [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `Expand-Archive -LiteralPath '${safeZip}' -DestinationPath '${safeDest}' -Force`,
      ]);
    } else {
      await execFileAsync('unzip', ['-o', '-q', zipPath, '-d', tempDir]);
    }

    // Locate compiled dist directory (supports root index.html, dist/index.html, or MVideo-Security/dist/index.html)
    const candidates = [
      tempDir,
      path.join(tempDir, 'dist'),
      path.join(tempDir, 'MVideo-Security', 'dist'),
    ];
    let payloadDir = candidates.find((d) => fs.existsSync(path.join(d, 'index.html'))) || null;
    if (!payloadDir) {
      throw new Error('O arquivo ZIP não contém index.html (pacote de atualização inválido).');
    }

    let manifest = null;
    const manifestCandidates = [
      path.join(tempDir, 'update-manifest.json'),
      path.join(payloadDir, 'update-manifest.json'),
    ];
    for (const mp of manifestCandidates) {
      if (fs.existsSync(mp)) {
        try { manifest = JSON.parse(fs.readFileSync(mp, 'utf-8')); } catch { /* ignore */ }
        break;
      }
    }

    // Atomic sibling-directory swap (avoids Windows EPERM when renaming over non-empty folder)
    if (fs.existsSync(FOLDERS.activeDist)) {
      fs.renameSync(FOLDERS.activeDist, backupDir);
    }
    try {
      fs.renameSync(payloadDir, FOLDERS.activeDist);
      if (fs.existsSync(backupDir)) {
        fs.rmSync(backupDir, { recursive: true, force: true });
      }
    } catch (swapErr) {
      if (fs.existsSync(backupDir) && !fs.existsSync(FOLDERS.activeDist)) {
        fs.renameSync(backupDir, FOLDERS.activeDist);
      }
      throw swapErr;
    }

    return {
      ok: true,
      version: manifest?.version || `upd-${new Date().toISOString().slice(0, 10)}`,
      notes: manifest?.notes || 'Atualização ZIP aplicada sem reinstalar o executável.',
      target: FOLDERS.activeDist,
    };
  } finally {
    try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch { /* ignore */ }
    try { fs.rmSync(backupDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

ipcMain.handle('mvideo:apply-zip-dialog', async () => {
  ensureFolders();
  const result = await dialog.showOpenDialog({
    title: 'Selecionar MVideo-Security-Atualizacao.zip',
    defaultPath: FOLDERS.atualizacoes,
    properties: ['openFile'],
    filters: [{ name: 'Pacote de Atualização ZIP', extensions: ['zip'] }],
  });
  if (result.canceled || !result.filePaths.length) {
    return { canceled: true, ok: false };
  }
  const zipPath = result.filePaths[0];
  try {
    const applied = await atomicExtractZipAndSwap(zipPath);
    return { ...applied, filename: path.basename(zipPath) };
  } catch (err) {
    return { ok: false, error: err.message || 'Falha ao extrair atualização ZIP.' };
  }
});

ipcMain.handle('mvideo:apply-zip-base64', async (_event, payload) => {
  ensureFolders();
  const base64Data = String(payload?.base64Data || '');
  const filename = String(payload?.filename || 'atualizacao.zip');
  const tempZip = path.join(FOLDERS.atualizacoes, `_upload_${Date.now()}.zip`);
  try {
    fs.writeFileSync(tempZip, Buffer.from(base64Data, 'base64'));
    const applied = await atomicExtractZipAndSwap(tempZip);
    return { ...applied, filename };
  } catch (err) {
    return { ok: false, error: err.message || 'Falha ao aplicar atualização ZIP.' };
  } finally {
    try { fs.rmSync(tempZip, { force: true }); } catch { /* ignore */ }
  }
});

ipcMain.handle('mvideo:reload-app', async (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win) win.reload();
  return { ok: true };
});

ipcMain.handle('mvideo:rollback-update', async () => {
  if (fs.existsSync(FOLDERS.activeDist)) {
    fs.rmSync(FOLDERS.activeDist, { recursive: true, force: true });
  }
  return { ok: true };
});

ipcMain.handle('mvideo:get-app-info', async () => ({
  isDesktop: true,
  version: app.getVersion(),
  folders: FOLDERS,
  localApiPort: serverPort,
  go2rtcPort: GO2RTC_PORT,
  go2rtcExeFound: Boolean(findGo2RtcExecutable()),
  usingOverride: fs.existsSync(path.join(FOLDERS.activeDist, 'index.html')),
}));

ipcMain.handle('mvideo:test-device', async (_event, payload) => testDeviceConnectivity(payload || {}));
ipcMain.handle('mvideo:gateway-status', async () => ({
  ...(await checkGo2RtcHealth()),
  exeFound: Boolean(findGo2RtcExecutable()),
  go2rtcFolder: FOLDERS.go2rtc,
}));
ipcMain.handle('mvideo:start-gateway', async (_event, devices) => startGo2Rtc(devices || []));
ipcMain.handle('mvideo:install-gateway', async (_event, devices) => downloadAndInstallGo2Rtc(devices || []));
ipcMain.handle('mvideo:sync-gateway-streams', async (_event, devices) => syncGo2RtcStreams(devices || []));
ipcMain.handle('mvideo:start-playback-stream', async (_event, payload) => startPlaybackStream(payload || {}));
ipcMain.handle('mvideo:playback-stats', async (_event, token) => getRtspProxyStats(token));
ipcMain.handle('mvideo:list-recordings', async (_event, payload) => listDvrRecordings(payload || {}));
ipcMain.handle('mvideo:list-recorded-days', async (_event, payload) => listDvrRecordedDays(payload || {}));
ipcMain.handle('mvideo:fetch-snapshot', async (_event, payload) => {
  const res = await fetchDvrSnapshot(payload || {});
  if (!res.ok) return { ok: false, error: res.error };
  return {
    ok: true,
    dataUrl: `data:${res.contentType || 'image/jpeg'};base64,${res.buffer.toString('base64')}`,
    port: res.port,
  };
});

app.whenReady().then(createWindow);
app.on('before-quit', stopGo2Rtc);
app.on('window-all-closed', () => {
  stopGo2Rtc();
  if (server) server.close();
  if (process.platform !== 'darwin') app.quit();
});
