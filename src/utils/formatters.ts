export function pad2(n: number): string {
  return String(Math.floor(Math.max(0, n))).padStart(2, '0');
}

export function formatTimeSec(sec: number, showMs = false): string {
  const clamped = Math.max(0, Math.min(86399.999, sec));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = Math.floor(clamped % 60);
  if (!showMs) {
    return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
  }
  const ms = Math.floor((clamped - Math.floor(clamped)) * 1000);
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}.${String(ms).padStart(3, '0')}`;
}

export function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${pad2(h)}:${pad2(m)}:${pad2(rem)}`;
  return `${pad2(m)}:${pad2(rem)}`;
}

export function formatDateBR(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function getLocalTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

export function getLocalNowSec(): number {
  const now = new Date();
  return now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function downloadDataUrl(url: string, filename: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function exportCsvFile(headers: string[], rows: (string | number)[][], filename: string): void {
  const escape = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const csv = [headers.map(escape).join(';'), ...rows.map((r) => r.map(escape).join(';'))].join('\r\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  downloadDataUrl(url, filename);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Generates a real PNG snapshot from either a camera image URL or an HTMLVideoElement
 * with burned-in OSD camera name & timestamp.
 */
export async function captureChannelSnapshot(options: {
  cameraName: string;
  timestampText: string;
  imageUrl?: string;
  imageFilter?: string;
  videoEl?: HTMLVideoElement | null;
}): Promise<{ dataUrl: string; filename: string } | null> {
  const width = 960;
  const height = 540;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#0f1318';
  ctx.fillRect(0, 0, width, height);

  if (options.videoEl && options.videoEl.readyState >= 2) {
    try {
      ctx.drawImage(options.videoEl, 0, 0, width, height);
    } catch {
      // ignore tainted video
    }
  } else if (options.imageUrl) {
    await new Promise<void>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (options.imageFilter) {
          ctx.filter = options.imageFilter;
        }
        ctx.drawImage(img, 0, 0, width, height);
        ctx.filter = 'none';
        resolve();
      };
      img.onerror = () => resolve();
      img.src = options.imageUrl!;
    });
  }

  // Burn-in crisp OSD overlays
  ctx.fillStyle = 'rgba(0,0,0,0.65)';
  ctx.fillRect(width - 260, 12, 246, 30);
  ctx.fillRect(14, height - 42, 320, 28);

  ctx.fillStyle = '#ffffff';
  ctx.font = '600 15px "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText(options.timestampText, width - 248, 27);
  ctx.font = '600 14px "Public Sans", sans-serif';
  ctx.fillText(options.cameraName, 24, height - 28);

  const safeName = options.cameraName.replace(/[^a-zA-Z0-9_-]+/g, '_');
  const dataUrl = canvas.toDataURL('image/png');
  return {
    dataUrl,
    filename: `snapshot_${safeName}_${Date.now()}.png`,
  };
}
