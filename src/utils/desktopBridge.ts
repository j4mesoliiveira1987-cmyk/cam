import { Device } from '../types/vms';
import { getLocalNowSec, getLocalTodayIso, pad2 } from './formatters';

export interface DesktopPortProbeResult {
  port: number;
  open: boolean;
  latencyMs: number | null;
  error: string;
}

export interface DesktopDeviceTestResult {
  ok: boolean;
  host: string;
  serviceOpen?: boolean;
  rtspOpen?: boolean;
  httpOpen?: boolean;
  ports?: Record<number, DesktopPortProbeResult>;
  message: string;
}

export interface DesktopGatewayStatus {
  running: boolean;
  port: number;
  streamCount: number;
  exeFound: boolean;
  go2rtcFolder: string;
  message?: string;
}

export interface DesktopRecordingSegment {
  startSec: number;
  endSec: number;
  type: 'regular' | 'alarm' | 'motion' | 'smart' | 'pos';
}

export interface MVideoDesktopBridge {
  isDesktop: true;
  openFolder: (folderKey: string) => Promise<{ ok: boolean; target?: string }>;
  selectUpdateFile: () => Promise<{ filePath: string; name: string; sizeBytes: number; content: string } | null>;
  applyHtmlUpdate: (htmlContent: string) => Promise<{ ok: boolean; target?: string }>;
  applyZipUpdateDialog: () => Promise<{
    ok: boolean;
    canceled?: boolean;
    version?: string;
    notes?: string;
    filename?: string;
    error?: string;
  }>;
  applyZipBase64: (
    base64Data: string,
    filename: string
  ) => Promise<{ ok: boolean; version?: string; notes?: string; filename?: string; error?: string }>;
  rollbackUpdate: () => Promise<{ ok: boolean }>;
  reloadApp: () => Promise<{ ok: boolean }>;
  getAppInfo: () => Promise<{
    isDesktop: true;
    version: string;
    localApiPort?: number;
    go2rtcPort?: number;
    go2rtcExeFound?: boolean;
    usingOverride?: boolean;
  }>;
  testDevice: (payload: {
    ip: string;
    port?: number;
    rtspPort?: number;
    webPort?: number;
  }) => Promise<DesktopDeviceTestResult>;
  getGatewayStatus: () => Promise<DesktopGatewayStatus>;
  startGateway: (devices: Device[]) => Promise<DesktopGatewayStatus & { ok?: boolean }>;
  installGateway?: (devices: Device[]) => Promise<DesktopGatewayStatus & { ok?: boolean }>;
  syncGatewayStreams: (devices: Device[]) => Promise<DesktopGatewayStatus & { ok?: boolean; registered?: number }>;
  startPlaybackStream?: (payload: {
    device: Device;
    channelNumber: number;
    date: string;
    startTimeSec: number;
    endTimeSec: number;
    scale?: number;
  }) => Promise<{ ok: boolean; streamName?: string; port?: number; proxied?: boolean; proxyToken?: string; appliedScale?: number; error?: string }>;
  getPlaybackStats?: (token: string) => Promise<{
    ok: boolean;
    requestedScale?: number;
    echoedScale?: number;
    acceptedRateControl?: boolean;
    attempt?: string;
    statusCode?: number;
    bytesReceived?: number;
    kbps?: number;
    elapsedSec?: number;
  }>;
  listRecordings?: (payload: {
    ip: string;
    webPort?: number;
    username?: string;
    password?: string;
    channel: number;
    date: string;
  }) => Promise<{ ok: boolean; segments: DesktopRecordingSegment[]; error?: string }>;
  listRecordedDays?: (payload: {
    ip: string;
    webPort?: number;
    username?: string;
    password?: string;
    channel: number;
    year: number;
    month: number;
  }) => Promise<{ ok: boolean; days: string[]; error?: string }>;
  fetchSnapshot: (payload: {
    ip: string;
    webPort?: number;
    username?: string;
    password?: string;
    channel: number;
  }) => Promise<{ ok: boolean; dataUrl?: string; port?: number; error?: string }>;
}

export function getDesktopBridge(): MVideoDesktopBridge | null {
  if (typeof window === 'undefined') return null;
  const b = (window as Window & { mvideoDesktop?: MVideoDesktopBridge }).mvideoDesktop;
  return b && b.isDesktop ? b : null;
}

/**
 * Generates the exact go2rtc stream name used by electron/main.cjs
 * (Intelbras/Dahua RTSP: /cam/realmonitor?channel=N&subtype=1|0)
 */
export function getGo2RtcStreamName(deviceId: string, channelNumber: number, quality: 'sub' | 'main'): string {
  return `${deviceId}_ch${channelNumber}_${quality}`;
}

export function buildGo2RtcPlayerUrl(
  deviceId: string,
  channelNumber: number,
  quality: 'sub' | 'main',
  port = 1984
): string {
  const src = getGo2RtcStreamName(deviceId, channelNumber, quality);
  // Multi-camera grids (sub) MUST use MSE to avoid Chromium WebRTC peer-connection caps/lag.
  // Single maximized camera (main) uses WebRTC with MSE fallback for lowest latency.
  const mode = quality === 'main' ? 'webrtc,mse' : 'mse';
  return `http://127.0.0.1:${port}/stream.html?src=${encodeURIComponent(src)}&mode=${mode}&background=false`;
}

export function formatDahuaRtspTimestamp(dateStr: string, timeSec: number): string {
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? dateStr.replace(/-/g, '_') : getLocalTodayIso().replace(/-/g, '_');
  const total = Math.max(0, Math.min(86399, Math.floor(timeSec || 0)));
  const hh = pad2(Math.floor(total / 3600));
  const mm = pad2(Math.floor((total % 3600) / 60));
  const ss = pad2(total % 60);
  return `${safeDate}_${hh}_${mm}_${ss}`;
}

/**
 * Registers an Intelbras/Dahua RTSP playback stream directly against the local go2rtc API
 * (http://127.0.0.1:1984/api/streams with origin: "*"), so playback works immediately even
 * when Atualização (.zip) is applied on top of an older .EXE build.
 */
export async function registerGo2RtcPlaybackDirect(options: {
  device: Device;
  channelNumber: number;
  date: string;
  startTimeSec: number;
  endTimeSec?: number;
  subtype?: 0 | 1;
  port?: number;
}): Promise<{ ok: boolean; streamName?: string; port?: number; error?: string }> {
  const { device, channelNumber, date, startTimeSec, subtype, port = 1984 } = options;
  if (!device || !device.ip) {
    return { ok: false, error: 'Dispositivo inválido para reprodução.' };
  }
  if (device.connectionMode === 'cloud') {
    return { ok: false, error: 'Reprodução RTSP requer conexão IP/Domínio local.' };
  }
  const host = (device.connectionMode === 'alt_ip' && device.altIp ? device.altIp : device.ip).trim();
  const rtspPort = Number(device.rtspPort) || 554;
  const user = encodeURIComponent(device.username || 'admin');
  const pass = encodeURIComponent(device.password || '');
  const ch = Math.max(1, Number(channelNumber) || 1);

  const today = getLocalTodayIso();
  const nowSec = getLocalNowSec();
  let safeStart = Math.max(0, Math.min(86399, Math.floor(startTimeSec || 0)));
  let safeEnd = Math.max(safeStart + 60, Math.min(86399, Math.floor(options.endTimeSec ?? 86399)));
  if (date === today && safeEnd > nowSec) {
    safeEnd = Math.max(60, nowSec);
    if (safeStart >= safeEnd) {
      safeStart = Math.max(0, safeEnd - 300);
    }
  }

  const startTs = formatDahuaRtspTimestamp(date, safeStart);
  const endTs = formatDahuaRtspTimestamp(date, safeEnd);
  const streamName = `${device.id}_pb_ch${ch}_${Date.now()}`;
  const subtypeParam = typeof subtype === 'number' ? `&subtype=${subtype}` : '';
  const rtspUrl =
    `rtsp://${user}:${pass}@${host}:${rtspPort}/cam/playback?channel=${ch}` +
    `${subtypeParam}&starttime=${startTs}&endtime=${endTs}#backchannel=0`;

  const apiUrl = `http://127.0.0.1:${port}/api/streams?name=${encodeURIComponent(streamName)}&src=${encodeURIComponent(rtspUrl)}`;
  try {
    const res = await fetch(apiUrl, { method: 'PUT', cache: 'no-store' });
    if (!res.ok) {
      return { ok: false, error: `go2rtc retornou HTTP ${res.status} ao registrar a gravação.` };
    }
    return { ok: true, streamName, port };
  } catch {
    return { ok: false, error: 'Motor go2rtc (porta 1984) não respondeu. Verifique se está ativo na Visualização.' };
  }
}

export async function removeGo2RtcStreamDirect(streamName: string, port = 1984): Promise<void> {
  if (!streamName) return;
  try {
    await fetch(`http://127.0.0.1:${port}/api/streams?name=${encodeURIComponent(streamName)}`, {
      method: 'DELETE',
      cache: 'no-store',
    });
  } catch {
    // ignore cleanup errors
  }
}

export async function fetchRecordingsSmart(payload: {
  ip: string;
  webPort?: number;
  username?: string;
  password?: string;
  channel: number;
  date: string;
}): Promise<{ ok: boolean; segments: DesktopRecordingSegment[]; needsExeUpdate?: boolean; error?: string }> {
  const bridge = getDesktopBridge();
  if (!bridge) return { ok: false, segments: [], needsExeUpdate: false };
  if (typeof bridge.listRecordings === 'function') {
    try {
      return await bridge.listRecordings(payload);
    } catch {
      return { ok: false, segments: [], error: 'Erro ao consultar gravações.' };
    }
  }
  try {
    const res = await fetch('/api/playback/recordings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || !ct.includes('json')) {
      return { ok: false, segments: [], needsExeUpdate: true };
    }
    return await res.json();
  } catch {
    return { ok: false, segments: [], needsExeUpdate: true };
  }
}

export async function fetchRecordedDaysSmart(payload: {
  ip: string;
  webPort?: number;
  username?: string;
  password?: string;
  channel: number;
  year: number;
  month: number;
}): Promise<{ ok: boolean; days: string[]; needsExeUpdate?: boolean; error?: string }> {
  const bridge = getDesktopBridge();
  if (!bridge) return { ok: false, days: [], needsExeUpdate: false };
  if (typeof bridge.listRecordedDays === 'function') {
    try {
      return await bridge.listRecordedDays(payload);
    } catch {
      return { ok: false, days: [], error: 'Erro ao consultar dias gravados no HD.' };
    }
  }
  try {
    const res = await fetch('/api/playback/calendar-days', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || !ct.includes('json')) {
      return { ok: false, days: [], needsExeUpdate: true };
    }
    return await res.json();
  } catch {
    return { ok: false, days: [], needsExeUpdate: true };
  }
}
