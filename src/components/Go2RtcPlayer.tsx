import React, { useEffect, useRef, useState } from 'react';

interface Go2RtcPlayerProps {
  /** go2rtc stream name registered in go2rtc.yaml or via PUT /api/streams */
  streamName: string;
  /** go2rtc HTTP/WS port (default 1984) */
  port?: number;
  /** Optional host (default 127.0.0.1) */
  host?: string;
  /** Pause/resume stream without tearing down socket when possible */
  paused?: boolean;
  /** Muted playback (default true for live wall lightness) */
  muted?: boolean;
  /** Optional playback speed for DVR RTSP playback */
  playbackRate?: number;
  /** Optional CSS classes appended to the video element */
  className?: string;
  /** Optional transform style for digital PTZ */
  style?: React.CSSProperties;
  /** Expose underlying HTMLVideoElement for snapshot capture */
  onVideoRef?: (el: HTMLVideoElement | null) => void;
  /** Called once first frame starts playing */
  onPlaying?: () => void;
  /** Called if stream errors/times out so parent can show fallback or status */
  onError?: (reason: string) => void;
  /** Called periodically with real video.currentTime so UI clock matches actual footage */
  onTimeProgress?: (videoCurrentTime: number) => void;
  /** Called periodically with seconds buffered ahead of currentTime (for playback speed detection) */
  onBufferAhead?: (aheadSec: number) => void;
}

const CANDIDATE_VIDEO_CODECS = [
  'avc1.640029', // H.264 High 4.1
  'avc1.64002A', // H.264 High 4.2
  'avc1.640033', // H.264 High 5.1
  'avc1.64001F', // H.264 High 3.1
  'avc1.4D4029', // H.264 Main 4.1
  'avc1.4D401F', // H.264 Main 3.1
  'avc1.42E01E', // H.264 Baseline 3.0
  'hvc1.1.6.L153.B0', // H.265 / HEVC Main 5.1
];

const CANDIDATE_AUDIO_CODECS = [
  'mp4a.40.2', // AAC-LC
  'mp4a.40.5', // HE-AAC
  'flac',
  'opus',
];

function getSupportedCodecsString(includeAudio = false): string {
  if (typeof MediaSource === 'undefined' || typeof MediaSource.isTypeSupported !== 'function') {
    return 'avc1.640029,avc1.64002A,avc1.640033,avc1.4D401F,avc1.42E01E';
  }
  const list = includeAudio ? [...CANDIDATE_VIDEO_CODECS, ...CANDIDATE_AUDIO_CODECS] : CANDIDATE_VIDEO_CODECS;
  const supported = list.filter((c) => {
    try {
      return MediaSource.isTypeSupported(`video/mp4; codecs="${c}"`);
    } catch {
      return false;
    }
  });
  return supported.length > 0 ? supported.join(',') : 'avc1.640029,avc1.64002A,avc1.4D401F';
}

/**
 * Lightweight, zero-iframe native MSE WebSocket player for go2rtc.
 * - Zero scrollbars, zero native controls, zero "MSE" badge
 * - Full-bleed edge-to-edge video (object-fill) with no black bars
 * - Automatic live-edge chase and SourceBuffer trimming for low RAM / low latency
 * - Auto-reconnect with backoff on transient DVR hiccups
 */
export const Go2RtcPlayer: React.FC<Go2RtcPlayerProps> = ({
  streamName,
  port = 1984,
  host = '127.0.0.1',
  paused = false,
  muted = true,
  playbackRate = 1,
  className = '',
  style,
  onVideoRef,
  onPlaying,
  onError,
  onTimeProgress,
  onBufferAhead,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const playbackRateRef = useRef(Math.max(0.25, Math.min(16, Math.abs(playbackRate) || 1)));
  playbackRateRef.current = Math.max(0.25, Math.min(16, Math.abs(playbackRate) || 1));
  const [hasFrame, setHasFrame] = useState(false);

  const onPlayingRef = useRef(onPlaying);
  const onErrorRef = useRef(onError);
  const onTimeProgressRef = useRef(onTimeProgress);
  const onBufferAheadRef = useRef(onBufferAhead);
  const lastProgressSentRef = useRef(0);
  onPlayingRef.current = onPlaying;
  onErrorRef.current = onError;
  onTimeProgressRef.current = onTimeProgress;
  onBufferAheadRef.current = onBufferAhead;

  const applyPlaybackRate = (el: HTMLVideoElement | null) => {
    if (!el) return;
    const rate = playbackRateRef.current;
    try {
      el.defaultPlaybackRate = rate;
      if (el.playbackRate !== rate) el.playbackRate = rate;
    } catch {
      // ignore unsupported rate
    }
  };

  useEffect(() => {
    onVideoRef?.(videoRef.current);
    return () => onVideoRef?.(null);
  }, [onVideoRef]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    try {
      v.muted = muted;
    } catch {
      // ignore
    }
  }, [muted]);

  useEffect(() => {
    applyPlaybackRate(videoRef.current);
  }, [playbackRate]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (paused) {
      v.pause();
    } else if (v.readyState >= 2) {
      v.play().catch(() => {});
    }
  }, [paused]);

  useEffect(() => {
    if (!streamName || typeof MediaSource === 'undefined') {
      if (typeof MediaSource === 'undefined') {
        onErrorRef.current?.('MSE não suportado neste navegador.');
      }
      return;
    }

    let disposed = false;
    let ws: WebSocket | null = null;
    let mediaSource: MediaSource | null = null;
    let objectUrl: string | null = null;
    let sourceBuffer: SourceBuffer | null = null;
    let reconnectTimer: number | null = null;
    let retryCount = 0;
    let queue: Uint8Array[] = [];
    let isAppending = false;
    let lastTrimTime = 0;
    let lastChaseTime = 0;
    let hasKickedPlay = false;
    let hasActiveSession = false;
    const isPlaybackStream = streamName.includes('_pb_') || streamName.includes('_pbs_');
    const isScaledPlayback = streamName.includes('_pbs_');

    const cleanupSession = () => {
      if (ws) {
        try {
          ws.onopen = null;
          ws.onmessage = null;
          ws.onerror = null;
          ws.onclose = null;
          ws.close();
        } catch {
          // ignore
        }
        ws = null;
      }
      queue = [];
      isAppending = false;
      hasKickedPlay = false;
      sourceBuffer = null;
      if (mediaSource) {
        try {
          if (mediaSource.readyState === 'open') mediaSource.endOfStream();
        } catch {
          // ignore
        }
        mediaSource = null;
      }
      if (hasActiveSession) {
        const v = videoRef.current;
        if (v) {
          try {
            v.pause();
            v.removeAttribute('src');
            v.load();
          } catch {
            // ignore
          }
        }
        hasActiveSession = false;
      }
      if (objectUrl) {
        try {
          URL.revokeObjectURL(objectUrl);
        } catch {
          // ignore
        }
        objectUrl = null;
      }
    };

    const scheduleReconnect = () => {
      if (disposed) return;
      retryCount = Math.min(retryCount + 1, 6);
      const delayMs = Math.min(8000, 900 * retryCount);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      reconnectTimer = window.setTimeout(() => {
        if (!disposed) connect();
      }, delayMs);
    };

    const flushQueue = () => {
      if (disposed || isAppending || !sourceBuffer || !mediaSource || mediaSource.readyState !== 'open') {
        return;
      }
      if (sourceBuffer.updating) return;

      // Keep memory tiny during 24/7 monitoring by trimming old buffered media
      const now = performance.now();
      const v = videoRef.current;
      if (
        !isPlaybackStream &&
        v &&
        now - lastTrimTime > 4000 &&
        sourceBuffer.buffered.length > 0
      ) {
        const start = sourceBuffer.buffered.start(0);
        const end = sourceBuffer.buffered.end(sourceBuffer.buffered.length - 1);
        const trimTo = end - 6;
        if (trimTo > start + 2) {
          try {
            isAppending = true;
            lastTrimTime = now;
            sourceBuffer.remove(start, trimTo);
            return;
          } catch {
            isAppending = false;
          }
        }
      } else if (
        isPlaybackStream &&
        v &&
        now - lastTrimTime > 5000 &&
        sourceBuffer.buffered.length > 0
      ) {
        // Trim ONLY already-watched frames far behind playhead so forward fast-forward buffer stays full!
        const start = sourceBuffer.buffered.start(0);
        const end = sourceBuffer.buffered.end(sourceBuffer.buffered.length - 1);
        const trimTo = v.currentTime - 10;
        if (end - start > 120 && trimTo > start + 4) {
          try {
            isAppending = true;
            lastTrimTime = now;
            sourceBuffer.remove(start, trimTo);
            return;
          } catch {
            isAppending = false;
          }
        }
      }

      if (queue.length === 0) return;

      // Merge queued chunks into a single appendBuffer call to reduce overhead
      let payload: Uint8Array;
      if (queue.length === 1) {
        payload = queue.shift()!;
      } else {
        const total = queue.reduce((acc, c) => acc + c.byteLength, 0);
        payload = new Uint8Array(total);
        let offset = 0;
        for (const chunk of queue) {
          payload.set(chunk, offset);
          offset += chunk.byteLength;
        }
        queue = [];
      }

      try {
        isAppending = true;
        // Pass exact sliced ArrayBuffer copy so byteOffset/byteLength can never mismatch
        const exact = payload.byteOffset === 0 && payload.byteLength === payload.buffer.byteLength
          ? (payload.buffer as ArrayBuffer)
          : payload.slice().buffer;
        sourceBuffer.appendBuffer(exact);
      } catch (err) {
        isAppending = false;
        // Handle QuotaExceededError cleanly by dropping old buffer & restarting
        if (err instanceof DOMException && err.name === 'QuotaExceededError') {
          try {
            if (sourceBuffer.buffered.length > 0) {
              const s = sourceBuffer.buffered.start(0);
              const e = sourceBuffer.buffered.end(sourceBuffer.buffered.length - 1);
              if (e > s + 2) {
                isAppending = true;
                sourceBuffer.remove(s, e - 1);
                return;
              }
            }
          } catch {
            isAppending = false;
          }
        }
        cleanupSession();
        scheduleReconnect();
        return;
      }

      // Auto-chase live edge so latency stays under ~1s without freezing
      if (!isPlaybackStream && v && now - lastChaseTime > 1500 && sourceBuffer.buffered.length > 0) {
        const end = sourceBuffer.buffered.end(sourceBuffer.buffered.length - 1);
        const drift = end - v.currentTime;
        if (drift > 2.2) {
          lastChaseTime = now;
          try {
            v.currentTime = Math.max(0, end - 0.35);
          } catch {
            // ignore
          }
        }
      }
    };

    const connect = () => {
      if (disposed) return;
      cleanupSession();
      setHasFrame(false);

      const v = videoRef.current;
      if (!v) return;

      const wsUrl = `ws://${host}:${port}/api/ws?src=${encodeURIComponent(streamName)}`;
      try {
        ws = new WebSocket(wsUrl);
      } catch (err) {
        onErrorRef.current?.(err instanceof Error ? err.message : 'Erro WebSocket go2rtc');
        scheduleReconnect();
        return;
      }
      ws.binaryType = 'arraybuffer';

      ws.onopen = () => {
        if (disposed || !ws) return;
        const codecs = getSupportedCodecsString(!muted && !isScaledPlayback);
        ws.send(JSON.stringify({ type: 'mse', value: codecs }));
      };

      ws.onmessage = (ev) => {
        if (disposed) return;
        if (typeof ev.data === 'string') {
          const rawText = ev.data.trim();
          if (rawText.startsWith('mse:')) {
            onErrorRef.current?.(rawText.slice(4).trim() || 'Erro ao abrir stream RTSP');
            cleanupSession();
            if (!isPlaybackStream || retryCount < 2) scheduleReconnect();
            return;
          }
          try {
            const msg = JSON.parse(rawText);
            if (msg.type === 'mse' && msg.value) {
              const mime = String(msg.value);
              if (!MediaSource.isTypeSupported(mime)) {
                onErrorRef.current?.(`Codec não suportado: ${mime}`);
                cleanupSession();
                return;
              }
              mediaSource = new MediaSource();
              objectUrl = URL.createObjectURL(mediaSource);
              hasActiveSession = true;
              v.src = objectUrl;

              mediaSource.addEventListener(
                'sourceopen',
                () => {
                  if (disposed || !mediaSource || mediaSource.readyState !== 'open') return;
                  try {
                    sourceBuffer = mediaSource.addSourceBuffer(mime);
                    sourceBuffer.mode = 'segments';
                    sourceBuffer.addEventListener('updateend', () => {
                      isAppending = false;
                      // Kick playback immediately once the first chunk lands in the buffer
                      if (!hasKickedPlay && !pausedRef.current && sourceBuffer && sourceBuffer.buffered.length > 0) {
                        hasKickedPlay = true;
                        const end = sourceBuffer.buffered.end(sourceBuffer.buffered.length - 1);
                        if (!isPlaybackStream && end > 0.5) {
                          try { v.currentTime = Math.max(0, end - 0.25); } catch { /* ignore */ }
                        }
                        applyPlaybackRate(v);
                        v.play().catch(() => {});
                      }
                      flushQueue();
                    });
                    flushQueue();
                  } catch (sbErr) {
                    onErrorRef.current?.(sbErr instanceof Error ? sbErr.message : 'Erro SourceBuffer');
                    cleanupSession();
                    scheduleReconnect();
                  }
                },
                { once: true }
              );
            } else if (msg.type === 'error') {
              const errMsg = String(msg.value || 'Erro no stream go2rtc');
              onErrorRef.current?.(errMsg);
              cleanupSession();
              const isFatalPb = isPlaybackStream && /describe|not found|user\/pass|401|404|454|500|codec/i.test(errMsg);
              if (!isFatalPb || retryCount < 1) {
                scheduleReconnect();
              }
            }
          } catch {
            // ignore non-json string
          }
          return;
        }

        // Binary fMP4 chunk
        if (ev.data instanceof ArrayBuffer && ev.data.byteLength > 0) {
          queue.push(new Uint8Array(ev.data));
          // Prevent runaway queue if tab is temporarily suspended (larger burst headroom for Rate-Control: no)
          const maxQueue = isPlaybackStream ? 240 : 60;
          if (queue.length > maxQueue) {
            queue.splice(0, queue.length - (isPlaybackStream ? 120 : 20));
          }
          flushQueue();
        }
      };

      ws.onerror = () => {
        if (!disposed) {
          onErrorRef.current?.('Falha na conexão com o go2rtc.');
        }
      };

      ws.onclose = () => {
        if (!disposed) {
          scheduleReconnect();
        }
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      cleanupSession();
    };
  }, [streamName, host, port]);

  return (
    <video
      ref={videoRef}
      autoPlay={!paused}
      muted={muted}
      playsInline
      preload="auto"
      disablePictureInPicture
      controls={false}
      onPlaying={() => {
        applyPlaybackRate(videoRef.current);
        setHasFrame(true);
        onPlayingRef.current?.();
      }}
      onLoadedData={() => {
        applyPlaybackRate(videoRef.current);
        if (!pausedRef.current) {
          videoRef.current?.play().catch(() => {});
        }
      }}
      onTimeUpdate={(e) => {
        const now = performance.now();
        if (now - lastProgressSentRef.current >= 220) {
          lastProgressSentRef.current = now;
          const el = e.currentTarget;
          onTimeProgressRef.current?.(el.currentTime);
          if (onBufferAheadRef.current && el.buffered.length > 0) {
            const ahead = Math.max(0, el.buffered.end(el.buffered.length - 1) - el.currentTime);
            onBufferAheadRef.current(ahead);
          }
        }
      }}
      className={`w-full h-full block bg-black object-fill select-none ${
        hasFrame ? 'opacity-100' : 'opacity-95'
      } ${className}`}
      style={style}
    />
  );
};
