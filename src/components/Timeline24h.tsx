import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { RecordingSegment, RecordingType } from '../types/vms';
import { formatTimeSec, pad2 } from '../utils/formatters';

interface Timeline24hProps {
  currentTimeSec: number;
  segmentsByChannel: Array<{ channelId: string; label: string; segments: RecordingSegment[] }>;
  enabledTypes: Record<RecordingType, boolean>;
  zoomHours: number; // continuous 24h .. 0.0167h (1m)
  onZoomChange: (nextHours: number) => void;
  onSeek: (timeSec: number, isScrubbing: boolean) => void;
  markInSec: number | null;
  markOutSec: number | null;
}

const MIN_HOURS = 1 / 60; // 1 minute
const MAX_HOURS = 24;
const TOTAL_SEC = 86400;

const TYPE_COLORS: Record<RecordingType, string> = {
  regular: '#16a34a', // Verde - Regular
  motion: '#eab308',  // Amarelo - Detecção de movimento (DM)
  smart: '#ea580c',   // Laranja - Inteligências de vídeo (IVS)
  alarm: '#dc2626',   // Vermelho - Alarme
  pos: '#6366f1',     // Azul/Violeta - POS
};

function clampHours(h: number): number {
  return Math.max(MIN_HOURS, Math.min(MAX_HOURS, h));
}

// Logarithmic mapping so slider feels smooth across 24h, 6h, 1h, 15m, 5m, 1m
function hoursToSlider(hours: number): number {
  const clamped = clampHours(hours);
  const ratio = Math.log(MAX_HOURS / clamped) / Math.log(MAX_HOURS / MIN_HOURS);
  return Math.round(Math.max(0, Math.min(100, ratio * 100)));
}

function sliderToHours(val: number): number {
  const t = Math.max(0, Math.min(100, val)) / 100;
  return clampHours(MAX_HOURS * Math.pow(MIN_HOURS / MAX_HOURS, t));
}

function formatZoomLabel(hours: number): string {
  if (hours >= 23.9) return '24h';
  if (hours >= 1.5) return `${Math.round(hours)}h`;
  if (hours >= 1) return '1h';
  return `${Math.max(1, Math.round(hours * 60))}m`;
}

export const Timeline24h: React.FC<Timeline24hProps> = ({
  currentTimeSec,
  segmentsByChannel,
  enabledTypes,
  zoomHours,
  onZoomChange,
  onSeek,
  markInSec,
  markOutSec,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const panRailRef = useRef<HTMLDivElement | null>(null);

  const [size, setSize] = useState({ width: 800, height: 84 });
  const [viewStartSec, setViewStartSec] = useState(0);
  const [dragMode, setDragMode] = useState<'none' | 'scrub' | 'pan' | 'scrollbar'>('none');
  const dragOriginRef = useRef<{ clientX: number; startViewSec: number }>({ clientX: 0, startViewSec: 0 });
  const [hoverInfo, setHoverInfo] = useState<{ x: number; timeSec: number } | null>(null);
  const prevZoomRef = useRef(zoomHours);

  const safeZoomHours = clampHours(zoomHours);
  const visibleSec = Math.min(TOTAL_SEC, safeZoomHours * 3600);
  const maxViewStart = Math.max(0, TOTAL_SEC - visibleSec);
  const clampedViewStart = safeZoomHours >= 23.95 ? 0 : Math.max(0, Math.min(maxViewStart, viewStartSec));
  const viewEndSec = clampedViewStart + visibleSec;

  const leftPad = 76;
  const rightPad = 24; // Ensures "24:00" never clips at the right edge
  const drawWidth = Math.max(10, size.width - leftPad - rightPad);

  const clampStart = useCallback(
    (rawStart: number, visSec = visibleSec) => Math.max(0, Math.min(Math.max(0, TOTAL_SEC - visSec), rawStart)),
    [visibleSec]
  );

  // When zoom changes externally (buttons/slider), anchor smoothly around the playhead
  useEffect(() => {
    if (Math.abs(prevZoomRef.current - safeZoomHours) < 0.0005) return;
    prevZoomRef.current = safeZoomHours;
    if (safeZoomHours >= 23.95) {
      setViewStartSec(0);
    } else {
      const nextVis = safeZoomHours * 3600;
      setViewStartSec((prev) => {
        const curCenter = currentTimeSec >= prev && currentTimeSec <= prev + nextVis
          ? currentTimeSec
          : currentTimeSec;
        return Math.max(0, Math.min(TOTAL_SEC - nextVis, curCenter - nextVis / 2));
      });
    }
  }, [safeZoomHours, currentTimeSec]);

  // Keep playhead gently in view when scrubbing/jumping far away
  useEffect(() => {
    if (dragMode !== 'none' || safeZoomHours >= 23.95) return;
    const margin = visibleSec * 0.04;
    if (currentTimeSec < clampedViewStart) {
      setViewStartSec(clampStart(currentTimeSec - margin));
    } else if (currentTimeSec > viewEndSec) {
      setViewStartSec(clampStart(currentTimeSec - visibleSec + margin));
    }
  }, [currentTimeSec, dragMode, safeZoomHours, visibleSec, clampedViewStart, viewEndSec, clampStart]);

  // Observe container resize for crisp high-DPI canvas
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setSize({
          width: Math.max(200, Math.floor(entry.contentRect.width)),
          height: Math.max(58, Math.floor(entry.contentRect.height)),
        });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const secToX = useCallback(
    (sec: number) => leftPad + ((sec - clampedViewStart) / visibleSec) * drawWidth,
    [leftPad, clampedViewStart, visibleSec, drawWidth]
  );

  const xToSec = useCallback(
    (clientX: number): number => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return currentTimeSec;
      const localX = clientX - rect.left - leftPad;
      const ratio = Math.max(0, Math.min(1, localX / drawWidth));
      return Math.max(0, Math.min(86399.9, clampedViewStart + ratio * visibleSec));
    },
    [currentTimeSec, leftPad, drawWidth, clampedViewStart, visibleSec]
  );

  const applyAnchoredZoom = useCallback(
    (nextHoursRaw: number, anchorSec: number, anchorRatio = 0.5) => {
      const nextHours = clampHours(nextHoursRaw);
      const nextVis = nextHours * 3600;
      const nextStart = nextHours >= 23.95
        ? 0
        : Math.max(0, Math.min(TOTAL_SEC - nextVis, anchorSec - anchorRatio * nextVis));
      prevZoomRef.current = nextHours;
      setViewStartSec(nextStart);
      onZoomChange(nextHours);
    },
    [onZoomChange]
  );

  // High-DPI Canvas render
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = size.width * dpr;
    canvas.height = size.height * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.scale(dpr, dpr);

    // Background
    ctx.fillStyle = '#1b1f24';
    ctx.fillRect(0, 0, size.width, size.height);

    // Ruler header band
    const rulerH = 26;
    ctx.fillStyle = '#262b32';
    ctx.fillRect(0, 0, size.width, rulerH);
    ctx.fillStyle = '#3b424c';
    ctx.fillRect(0, rulerH, size.width, 1);

    // Adaptive tick intervals for smooth zooming across 24h -> 1m
    let majorStep = 7200; // 2h
    let minorStep = 1800; // 30m
    if (safeZoomHours <= 12 && safeZoomHours > 5) {
      majorStep = 3600;
      minorStep = 900;
    } else if (safeZoomHours <= 5 && safeZoomHours > 2) {
      majorStep = 1800;
      minorStep = 300;
    } else if (safeZoomHours <= 2 && safeZoomHours > 0.75) {
      majorStep = 600;
      minorStep = 120;
    } else if (safeZoomHours <= 0.75 && safeZoomHours > 0.25) {
      majorStep = 300;
      minorStep = 60;
    } else if (safeZoomHours <= 0.25 && safeZoomHours > 0.08) {
      majorStep = 60;
      minorStep = 15;
    } else if (safeZoomHours <= 0.08) {
      majorStep = 15;
      minorStep = 5;
    }

    // Minor ticks
    const firstMinor = Math.ceil(clampedViewStart / minorStep) * minorStep;
    ctx.strokeStyle = '#48525e';
    ctx.lineWidth = 1;
    for (let s = firstMinor; s <= viewEndSec + 0.001; s += minorStep) {
      const x = Math.round(secToX(s)) + 0.5;
      if (x < leftPad - 1 || x > leftPad + drawWidth + 1) continue;
      ctx.beginPath();
      ctx.moveTo(x, rulerH - 5);
      ctx.lineTo(x, rulerH);
      ctx.stroke();
    }

    // Major ticks + labels (guaranteed room for "24:00" via rightPad)
    const firstMajor = Math.ceil(clampedViewStart / majorStep) * majorStep;
    ctx.fillStyle = '#c9d1d9';
    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let s = firstMajor; s <= viewEndSec + 0.001; s += majorStep) {
      const x = Math.round(secToX(s)) + 0.5;
      if (x < leftPad - 1 || x > leftPad + drawWidth + 1) continue;
      ctx.strokeStyle = '#73808e';
      ctx.beginPath();
      ctx.moveTo(x, rulerH - 10);
      ctx.lineTo(x, rulerH);
      ctx.stroke();

      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      const ss = Math.floor(s % 60);
      const label = majorStep < 60 ? `${pad2(h)}:${pad2(m)}:${pad2(ss)}` : `${pad2(h)}:${pad2(m)}`;
      const clampedLabelX = Math.min(size.width - 20, Math.max(leftPad + 16, x));
      ctx.fillText(label, clampedLabelX, 4);
    }

    // Corner label
    ctx.fillStyle = '#8b949e';
    ctx.textAlign = 'left';
    ctx.font = '600 10px "Public Sans", sans-serif';
    ctx.fillText('CANAIS', 10, 7);

    // Channel tracks
    const tracksAreaH = size.height - rulerH - 4;
    const rows = segmentsByChannel.slice(0, 4);
    const trackCount = Math.max(1, rows.length);
    const rowH = Math.min(20, Math.max(11, Math.floor(tracksAreaH / trackCount)));
    const startY = rulerH + Math.max(2, Math.floor((tracksAreaH - rowH * trackCount) / 2));

    rows.forEach((track, idx) => {
      const y = startY + idx * rowH;
      ctx.fillStyle = '#252a30';
      ctx.fillRect(leftPad, y + 1, drawWidth, rowH - 3);

      ctx.fillStyle = '#d1d5db';
      ctx.font = '500 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(track.label.slice(0, 9), 8, y + rowH / 2);

      // Paint segments in priority order: regular -> pos -> smart -> motion -> alarm
      const order: RecordingType[] = ['regular', 'pos', 'smart', 'motion', 'alarm'];
      for (const type of order) {
        if (!enabledTypes[type]) continue;
        ctx.fillStyle = TYPE_COLORS[type];
        for (const seg of track.segments) {
          if (seg.type !== type) continue;
          if (seg.endSec < clampedViewStart || seg.startSec > viewEndSec) continue;
          const x1 = Math.max(leftPad, secToX(seg.startSec));
          const x2 = Math.min(leftPad + drawWidth, secToX(seg.endSec));
          const w = Math.max(1.5, x2 - x1);
          ctx.fillRect(x1, y + 1, w, rowH - 3);
        }
      }
    });

    if (rows.length === 0) {
      ctx.fillStyle = '#8b949e';
      ctx.font = '400 11px "Public Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Selecione ao menos uma câmera para visualizar gravações', leftPad + drawWidth / 2, rulerH + tracksAreaH / 2);
    }

    // Clip selection (Mark In / Mark Out)
    if (markInSec !== null && markOutSec !== null && markOutSec > markInSec) {
      const x1 = Math.max(leftPad, secToX(markInSec));
      const x2 = Math.min(leftPad + drawWidth, secToX(markOutSec));
      if (x2 > x1) {
        ctx.fillStyle = 'rgba(250, 204, 21, 0.18)';
        ctx.fillRect(x1, rulerH, x2 - x1, size.height - rulerH);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(x1, rulerH, 2, size.height - rulerH);
        ctx.fillRect(x2 - 2, rulerH, 2, size.height - rulerH);
      }
    }

    // Hover guide
    if (hoverInfo && hoverInfo.x >= leftPad && hoverInfo.x <= leftPad + drawWidth) {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.setLineDash([2, 2]);
      ctx.beginPath();
      ctx.moveTo(hoverInfo.x, rulerH);
      ctx.lineTo(hoverInfo.x, size.height);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Playhead needle
    if (currentTimeSec >= clampedViewStart && currentTimeSec <= viewEndSec) {
      const px = Math.round(secToX(currentTimeSec)) + 0.5;
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(px - 5, rulerH - 9);
      ctx.lineTo(px + 5, rulerH - 9);
      ctx.lineTo(px, rulerH + 1);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, rulerH);
      ctx.lineTo(px, size.height);
      ctx.stroke();
    }
  }, [size, clampedViewStart, viewEndSec, visibleSec, segmentsByChannel, enabledTypes, currentTimeSec, hoverInfo, markInSec, markOutSec, drawWidth, safeZoomHours, secToX]);

  // Unified global pointer drag handling (scrub / pan / scrollbar thumb)
  useEffect(() => {
    if (dragMode === 'none') return;
    const onMove = (e: PointerEvent) => {
      if (dragMode === 'scrub') {
        onSeek(xToSec(e.clientX), true);
      } else if (dragMode === 'pan') {
        const dx = e.clientX - dragOriginRef.current.clientX;
        const deltaSec = -(dx / drawWidth) * visibleSec;
        setViewStartSec(clampStart(dragOriginRef.current.startViewSec + deltaSec));
      } else if (dragMode === 'scrollbar') {
        const rail = panRailRef.current;
        if (!rail) return;
        const rect = rail.getBoundingClientRect();
        const dx = e.clientX - dragOriginRef.current.clientX;
        const deltaSec = (dx / Math.max(1, rect.width)) * TOTAL_SEC;
        setViewStartSec(clampStart(dragOriginRef.current.startViewSec + deltaSec));
      }
    };
    const onUp = (e: PointerEvent) => {
      const prevMode = dragMode;
      setDragMode('none');
      if (prevMode === 'scrub') {
        onSeek(xToSec(e.clientX), false);
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [dragMode, onSeek, xToSec, drawWidth, visibleSec, clampStart]);

  // Cursor-anchored smooth wheel zoom
  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const rect = canvasRef.current?.getBoundingClientRect();
    let ratio = 0.5;
    let anchorSec = currentTimeSec;
    if (rect) {
      const localX = e.clientX - rect.left - leftPad;
      ratio = Math.max(0, Math.min(1, localX / drawWidth));
      anchorSec = clampedViewStart + ratio * visibleSec;
    }
    const factor = e.deltaY < 0 ? 0.72 : 1.38;
    applyAnchoredZoom(safeZoomHours * factor, anchorSec, ratio);
  };

  const handleStepZoom = (direction: 'in' | 'out') => {
    const center = clampedViewStart + visibleSec / 2;
    const anchor = currentTimeSec >= clampedViewStart && currentTimeSec <= viewEndSec ? currentTimeSec : center;
    const ratio = Math.max(0, Math.min(1, (anchor - clampedViewStart) / visibleSec));
    applyAnchoredZoom(safeZoomHours * (direction === 'in' ? 0.6 : 1.67), anchor, ratio);
  };

  const thumbLeftPct = (clampedViewStart / TOTAL_SEC) * 100;
  const thumbWidthPct = Math.max(3, (visibleSec / TOTAL_SEC) * 100);
  const sliderVal = hoursToSlider(safeZoomHours);

  return (
    <div className="shrink-0 w-full bg-[#1b1f24] select-none flex flex-col border-t border-[#2d343d]">
      {/* Canvas Ruler + Tracks */}
      <div
        ref={containerRef}
        className={`relative w-full h-[86px] bg-[#1b1f24] overflow-hidden ${
          dragMode === 'pan' ? 'cursor-grabbing' : 'cursor-ew-resize'
        }`}
        onWheel={handleWheel}
        onContextMenu={(e) => e.preventDefault()}
      >
        <canvas
          ref={canvasRef}
          className="w-full h-full block"
          onPointerDown={(e) => {
            if (e.button === 1 || e.button === 2 || e.shiftKey) {
              e.preventDefault();
              setDragMode('pan');
              dragOriginRef.current = { clientX: e.clientX, startViewSec: clampedViewStart };
              return;
            }
            setDragMode('scrub');
            onSeek(xToSec(e.clientX), true);
          }}
          onPointerMove={(e) => {
            const rect = canvasRef.current?.getBoundingClientRect();
            if (!rect) return;
            const x = e.clientX - rect.left;
            if (x >= leftPad && x <= leftPad + drawWidth) {
              setHoverInfo({ x, timeSec: xToSec(e.clientX) });
            } else {
              setHoverInfo(null);
            }
          }}
          onPointerLeave={() => setHoverInfo(null)}
        />

        {/* Hover aim tooltip (only visible while pointing on timeline) */}
        {hoverInfo && dragMode !== 'pan' && (
          <div
            className="pointer-events-none absolute top-1 px-1.5 py-0.5 bg-black/90 border border-[#facc15]/60 text-[#facc15] font-mono tabular-nums text-[10px] rounded-[2px] -translate-x-1/2 z-20"
            style={{ left: Math.max(leftPad + 28, Math.min(size.width - 36, hoverInfo.x)) }}
          >
            {formatTimeSec(hoverInfo.timeSec, false)}
          </div>
        )}
      </div>

      {/* Sleek Easy-Handle Pan & Zoom Strip */}
      <div className="h-[24px] bg-[#23282e] border-t border-[#323a44] px-2 flex items-center gap-2 text-[#cbd5e1]">
        {/* Zoom controls */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => handleStepZoom('out')}
            disabled={safeZoomHours >= 23.95}
            className="w-[18px] h-[18px] rounded-[2px] bg-[#313942] hover:bg-[#414c59] disabled:opacity-40 flex items-center justify-center cursor-pointer"
            title="Afastar zoom (Roda do mouse)"
          >
            <Minus className="w-3 h-3" />
          </button>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={sliderVal}
            onChange={(e) => {
              const nextH = sliderToHours(Number(e.target.value));
              const center = clampedViewStart + visibleSec / 2;
              const anchor = currentTimeSec >= clampedViewStart && currentTimeSec <= viewEndSec ? currentTimeSec : center;
              const ratio = Math.max(0, Math.min(1, (anchor - clampedViewStart) / visibleSec));
              applyAnchoredZoom(nextH, anchor, ratio);
            }}
            className="w-[96px] h-1 accent-[#009944] cursor-pointer"
            title="Arraste para dar zoom ou afastar (24h ↔ 1m)"
          />
          <button
            type="button"
            onClick={() => handleStepZoom('in')}
            disabled={safeZoomHours <= MIN_HOURS + 0.001}
            className="w-[18px] h-[18px] rounded-[2px] bg-[#313942] hover:bg-[#414c59] disabled:opacity-40 flex items-center justify-center cursor-pointer"
            title="Aproximar zoom (Roda do mouse)"
          >
            <Plus className="w-3 h-3" />
          </button>
          <span className="w-[30px] text-center font-mono text-[9.5px] text-[#e2e8f0] tabular-nums">
            {formatZoomLabel(safeZoomHours)}
          </span>
        </div>

        {/* Interactive horizontal pan scrollbar across 24h */}
        <div
          ref={panRailRef}
          className="relative flex-1 h-[10px] bg-[#15181c] border border-[#3a434e] rounded-[2px] cursor-pointer overflow-hidden"
          title="Arraste para deslizar pelas 24h (ou Shift+arrastar / botão direito na barra)"
          onPointerDown={(e) => {
            if (safeZoomHours >= 23.95) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
            const clickedSec = ratio * TOTAL_SEC;
            const targetStart = clampStart(clickedSec - visibleSec / 2);
            setViewStartSec(targetStart);
            setDragMode('scrollbar');
            dragOriginRef.current = { clientX: e.clientX, startViewSec: targetStart };
          }}
        >
          <div
            className={`absolute top-[1px] bottom-[1px] rounded-[1px] transition-colors ${
              safeZoomHours >= 23.95
                ? 'bg-[#3f4b59]/80'
                : dragMode === 'scrollbar'
                ? 'bg-[#5ad67c]'
                : 'bg-[#5e6f82] hover:bg-[#7b90a6] cursor-grab'
            }`}
            style={{
              left: `${thumbLeftPct}%`,
              width: `${thumbWidthPct}%`,
            }}
            onPointerDown={(e) => {
              e.stopPropagation();
              if (safeZoomHours >= 23.95) return;
              setDragMode('scrollbar');
              dragOriginRef.current = { clientX: e.clientX, startViewSec: clampedViewStart };
            }}
          />
        </div>

        {/* One-click 24h reset */}
        <button
          type="button"
          onClick={() => applyAnchoredZoom(24, 0, 0)}
          className="h-[18px] px-1.5 rounded-[2px] bg-[#313942] hover:bg-[#414c59] text-[9.5px] font-mono text-[#e2e8f0] cursor-pointer shrink-0"
          title="Mostrar 24 horas completas"
        >
          24h
        </button>
      </div>
    </div>
  );
};
