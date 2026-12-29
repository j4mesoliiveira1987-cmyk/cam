import React, { memo, useEffect, useRef } from 'react';
import { Camera, Maximize2, Minimize2, PlayCircle, X } from 'lucide-react';
import { Channel, PtzTransform } from '../types/vms';
import { Go2RtcPlayer } from './Go2RtcPlayer';

interface CameraFeedTileProps {
  slotIndex: number;
  channel: Channel | null;
  deviceName?: string;
  isSelected: boolean;
  isMaximized?: boolean;
  compact: boolean;
  showOsd: boolean;
  showBitrate: boolean;
  timestampText?: string;
  ptz?: PtzTransform;
  mode?: 'live' | 'playback';
  playbackTimeSec?: number;
  isPlaying?: boolean;
  playbackSpeed?: number;
  isMuted?: boolean;
  videoUrlOverride?: string;
  streamIframeUrl?: string;
  go2rtcStreamName?: string;
  hdStreamName?: string;
  go2rtcPort?: number;
  playbackStatusText?: string;
  liveSnapshotUrl?: string;
  isDesktop?: boolean;
  isCloudDevice?: boolean;
  onSelect: (slotIndex: number) => void;
  onDoubleClick: (slotIndex: number) => void;
  onCloseSlot?: (slotIndex: number) => void;
  onSnapshot?: (slotIndex: number, videoEl: HTMLVideoElement | null) => void;
  onInstantReplay?: (channel: Channel) => void;
  onDropChannel?: (slotIndex: number, channelId: string) => void;
  onDropFile?: (slotIndex: number, file: File) => void;
  onOpenUpdates?: () => void;
  onStreamPlaying?: (slotIndex: number) => void;
  onStreamError?: (slotIndex: number, reason: string) => void;
  onStreamTimeProgress?: (slotIndex: number, videoCurrentTime: number) => void;
  onStreamBufferAhead?: (slotIndex: number, aheadSec: number) => void;
  playbackReady?: boolean;
  holdFrameUrl?: string | null;
  onVideoElement?: (slotIndex: number, el: HTMLVideoElement | null) => void;
}

export const CameraFeedTile = memo<CameraFeedTileProps>(
  ({
    slotIndex,
    channel,
    deviceName,
    isSelected,
    isMaximized = false,
    compact,
    showOsd,
    showBitrate,
    ptz,
    mode = 'live',
    playbackTimeSec = 0,
    isPlaying = false,
    playbackSpeed = 1,
    isMuted = true,
    videoUrlOverride,
    streamIframeUrl,
    go2rtcStreamName,
    hdStreamName,
    go2rtcPort = 1984,
    playbackStatusText,
    liveSnapshotUrl,
    isDesktop = false,
    isCloudDevice = false,
    onSelect,
    onDoubleClick,
    onCloseSlot,
    onSnapshot,
    onInstantReplay,
    onDropChannel,
    onDropFile,
    onOpenUpdates,
    onStreamPlaying,
    onStreamError,
    onStreamTimeProgress,
    onStreamBufferAhead,
    playbackReady = false,
    holdFrameUrl = null,
    onVideoElement,
  }) => {
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const hdVideoRef = useRef<HTMLVideoElement | null>(null);
    const [hdReady, setHdReady] = React.useState(false);
    const seekRafRef = useRef<number | null>(null);
    const pendingTimeRef = useRef<number | null>(null);

    useEffect(() => {
      setHdReady(false);
    }, [hdStreamName]);

    const activeVideoUrl = videoUrlOverride || channel?.streamUrl;

    // Coalesced ultra-smooth seeking: never floods decoder when user drags timeline quickly!
    useEffect(() => {
      const video = videoRef.current;
      if (!video || !activeVideoUrl || mode !== 'playback') return;

      const targetRate = Math.max(0.25, Math.min(16, Math.abs(playbackSpeed)));
      if (video.playbackRate !== targetRate) {
        try {
          video.playbackRate = targetRate;
        } catch {
          // ignore unsupported rate
        }
      }

      if (isPlaying && playbackSpeed > 0) {
        if (video.paused) {
          video.play().catch(() => {});
        }
      } else {
        if (!video.paused) {
          video.pause();
        }
      }
    }, [activeVideoUrl, mode, isPlaying, playbackSpeed]);

    useEffect(() => {
      const video = videoRef.current;
      if (!video || !activeVideoUrl || mode !== 'playback') return;
      if (!Number.isFinite(video.duration) || video.duration <= 0) return;

      const target = ((playbackTimeSec % video.duration) + video.duration) % video.duration;
      const drift = Math.abs(video.currentTime - target);
      if (drift < (isPlaying ? 0.35 : 0.04)) return;

      pendingTimeRef.current = target;
      if (seekRafRef.current === null) {
        seekRafRef.current = window.requestAnimationFrame(() => {
          seekRafRef.current = null;
          const v = videoRef.current;
          const t = pendingTimeRef.current;
          if (!v || t === null) return;
          if (typeof (v as HTMLVideoElement & { fastSeek?: (n: number) => void }).fastSeek === 'function' && Math.abs(playbackSpeed) >= 2) {
            try {
              (v as HTMLVideoElement & { fastSeek: (n: number) => void }).fastSeek(t);
              return;
            } catch {
              // fallback to currentTime
            }
          }
          try {
            v.currentTime = t;
          } catch {
            // ignore seek error before metadata
          }
        });
      }
    }, [playbackTimeSec, activeVideoUrl, mode, isPlaying, playbackSpeed]);

    useEffect(() => {
      return () => {
        if (seekRafRef.current !== null) {
          window.cancelAnimationFrame(seekRafRef.current);
        }
      };
    }, []);

    const handleDragOver = (e: React.DragEvent) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    };

    const handleDrop = (e: React.DragEvent) => {
      e.preventDefault();
      const channelId = e.dataTransfer.getData('text/channel-id');
      if (channelId && onDropChannel) {
        onDropChannel(slotIndex, channelId);
        return;
      }
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0 && onDropFile) {
        const file = e.dataTransfer.files[0];
        if (file.type.startsWith('video/')) {
          onDropFile(slotIndex, file);
        }
      }
    };

    // Subtle simulated playback light/motion pulse tied deterministically to playbackTimeSec
    const playbackPanShift =
      mode === 'playback' && channel?.status === 'online'
        ? Math.sin(playbackTimeSec * 0.12 + slotIndex) * 1.4
        : 0;
    const playbackBrightness =
      mode === 'playback' && channel?.status === 'online'
        ? 0.85 + 0.18 * Math.sin(((playbackTimeSec / 86400) * Math.PI))
        : 1;

    const baseScale = channel?.imageScale ?? 1;
    const zoom = ptz?.zoom ?? 1;
    const panX = (ptz?.panX ?? 0) + playbackPanShift;
    const panY = ptz?.panY ?? 0;
    const flipX = channel?.imageFlip ? -1 : 1;

    const transformStyle: React.CSSProperties = {
      transform: `scale(${baseScale * zoom}) scaleX(${flipX}) translate3d(${panX}%, ${panY}%, 0)`,
      filter: `${channel?.imageFilter || ''} brightness(${playbackBrightness.toFixed(2)})`.trim() || undefined,
    };

    const liveSnapshotStyle: React.CSSProperties =
      zoom !== 1 || panX !== 0 || panY !== 0
        ? { transform: `scale(${zoom}) translate3d(${panX}%, ${panY}%, 0)` }
        : {};

    return (
      <div
        onClick={() => onSelect(slotIndex)}
        onDoubleClick={() => onDoubleClick(slotIndex)}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        className={`group relative w-full h-full overflow-hidden border border-[#4a5562] select-none transition-none ${
          !channel
            ? 'bg-[#62707e]'
            : channel.status === 'searching'
            ? 'bg-[#62707e]'
            : 'bg-black'
        } ${isSelected ? 'tile-selected z-10' : ''}`}
      >
        {/* Empty Slate Cell */}
        {!channel && !activeVideoUrl && !go2rtcStreamName && !streamIframeUrl && !liveSnapshotUrl && (
          <div className="w-full h-full" />
        )}

        {/* Zero-iframe Native go2rtc MSE Live & Playback Stream (full-bleed, no scrollbars, no controls, no badge) */}
        {go2rtcStreamName && (
          <div className="relative w-full h-full bg-black overflow-hidden">
            <Go2RtcPlayer
              streamName={go2rtcStreamName}
              port={go2rtcPort}
              paused={mode === 'playback' ? !isPlaying : false}
              muted={isMuted}
              playbackRate={mode === 'playback' ? playbackSpeed : 1}
              style={liveSnapshotStyle}
              onPlaying={() => onStreamPlaying?.(slotIndex)}
              onError={(reason) => onStreamError?.(slotIndex, reason)}
              onTimeProgress={(vt) => onStreamTimeProgress?.(slotIndex, vt)}
              onBufferAhead={(ahead) => onStreamBufferAhead?.(slotIndex, ahead)}
              onVideoRef={(el) => {
                videoRef.current = el;
                onVideoElement?.(slotIndex, el);
              }}
            />
            {mode === 'playback' && !playbackReady && holdFrameUrl && (
              <img
                src={holdFrameUrl}
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 w-full h-full object-fill"
              />
            )}
            {mode === 'playback' && !playbackReady && !holdFrameUrl && playbackStatusText && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-black/70 px-3 text-center gap-1">
                <span className={`text-white font-semibold ${compact ? 'text-[9px]' : 'text-[12px]'}`}>
                  {playbackStatusText}
                </span>
                {!compact && (
                  <span className="text-[10px] text-white/75 leading-tight max-w-[280px]">
                    Escolha outro horário na linha do tempo ou abra Vídeo Local (.mp4)
                  </span>
                )}
              </div>
            )}
            {/* Seamless HD upgrade layer: stays hidden until first HD frame is decoded (0ms, zero black screen!) */}
            {hdStreamName && hdStreamName !== go2rtcStreamName && (
              <div
                className={`absolute inset-0 ${hdReady ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
              >
                <Go2RtcPlayer
                  streamName={hdStreamName}
                  port={go2rtcPort}
                  muted={isMuted}
                  style={liveSnapshotStyle}
                  onPlaying={() => setHdReady(true)}
                  onVideoRef={(el) => {
                    hdVideoRef.current = el;
                  }}
                />
              </div>
            )}
          </div>
        )}

        {/* Legacy iframe fallback (only if explicitly provided) */}
        {!go2rtcStreamName && streamIframeUrl && mode === 'live' && (
          <iframe
            src={streamIframeUrl}
            title={channel?.name || 'Câmera ao vivo'}
            allow="autoplay; fullscreen"
            scrolling="no"
            className="w-full h-full border-0 bg-black pointer-events-none overflow-hidden"
          />
        )}

        {/* Real HTTP Digest CGI Snapshot Stream (Desktop fallback when go2rtc is stopped) */}
        {!go2rtcStreamName && !streamIframeUrl && liveSnapshotUrl && mode === 'live' && (
          <img
            src={liveSnapshotUrl}
            alt={channel?.name || 'Câmera'}
            draggable={false}
            className="w-full h-full bg-black object-fill"
            style={liveSnapshotStyle}
          />
        )}

        {/* Searching / Honest Diagnostic State (never misreports Desktop mode as browser!) */}
        {channel && channel.status === 'searching' && !activeVideoUrl && !go2rtcStreamName && !streamIframeUrl && !liveSnapshotUrl && (
          <div className="w-full h-full flex flex-col items-center justify-center bg-[#5a6774] px-2 text-center gap-1">
            {isCloudDevice ? (
              <>
                <span className={`text-white font-semibold ${compact ? 'text-[8.5px]' : 'text-[11.5px]'}`}>
                  {compact ? 'P2P Cloud' : 'Intelbras Cloud (P2P)'}
                </span>
                {!compact && (
                  <span className="text-[10px] text-white/80 leading-tight max-w-[180px]">
                    Requer túnel proprietário ou IP/RTSP local
                  </span>
                )}
              </>
            ) : mode === 'playback' && isDesktop ? (
              <>
                <span className={`text-white font-semibold ${compact ? 'text-[9px]' : 'text-[12px]'}`}>
                  {playbackStatusText || 'Pronto para reproduzir'}
                </span>
                {!compact && (
                  <span className="text-[10px] text-white/75 leading-tight max-w-[260px]">
                    Clique em Play ou escolha um horário na linha do tempo (ou abra Vídeo Local .mp4)
                  </span>
                )}
              </>
            ) : !isDesktop ? (
              <>
                <span className={`text-white font-semibold ${compact ? 'text-[8.5px]' : 'text-[11.5px]'}`}>
                  {compact ? 'Use o .EXE' : 'Abra no Desktop (.EXE)'}
                </span>
                {!compact && (
                  <>
                    <span className="text-[9.5px] text-white/80 leading-tight max-w-[180px]">
                      Navegador bloqueia porta 37777 / RTSP 554
                    </span>
                    {onOpenUpdates && slotIndex === 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenUpdates();
                        }}
                        className="mt-1 px-2 py-0.5 bg-[#009944] hover:bg-[#007a37] text-white text-[9.5px] font-semibold rounded-[2px] cursor-pointer"
                      >
                        Baixar .EXE (go2rtc)
                      </button>
                    )}
                  </>
                )}
              </>
            ) : (
              <>
                <span
                  className={`text-white font-medium tracking-wide drop-shadow-sm ${
                    compact ? 'text-[9px]' : 'text-[12px]'
                  }`}
                >
                  Procurando vídeo...
                </span>
                {!compact && (
                  <span className="text-[9.5px] text-white/70 font-mono">
                    {deviceName ? `${deviceName} · CH${channel.number}` : `CH${channel.number}`}
                  </span>
                )}
              </>
            )}
          </div>
        )}

        {/* Free / Black Channel */}
        {channel && channel.status === 'free' && !activeVideoUrl && !go2rtcStreamName && (
          <div className="w-full h-full bg-black relative flex flex-col justify-between p-1">
            <div className="flex items-start justify-between">
              <span className={`text-white/30 font-semibold tracking-tight ${compact ? 'text-[8px]' : 'text-[11px]'}`}>
                {compact ? '' : 'MVideo'}
              </span>
            </div>
            <div className="flex items-end justify-between">
              <span className={`font-mono text-white/60 tracking-wide ${compact ? 'text-[7px]' : 'text-[10px]'}`}>
                CANAL LIVRE
              </span>
            </div>
          </div>
        )}

        {/* Real HTML5 Video (Local MP4/WebM or stream URL) */}
        {activeVideoUrl && (
          <video
            ref={videoRef}
            src={activeVideoUrl}
            muted={isMuted}
            playsInline
            autoPlay={mode === 'live'}
            loop={mode === 'playback'}
            preload="auto"
            className="w-full h-full object-cover will-change-transform"
            style={{
              transform: `scale(${zoom}) translate3d(${panX}%, ${panY}%, 0)`,
            }}
          />
        )}

        {/* Active Photorealistic CCTV Stream */}
        {channel && channel.status === 'online' && !activeVideoUrl && channel.imageUrl && (
          <>
            <img
              src={channel.imageUrl}
              alt={channel.name}
              draggable={false}
              referrerPolicy="no-referrer"
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover will-change-transform transition-transform duration-150 ease-out"
              style={transformStyle}
            />
            {/* Simulated moving indicator dot during playback so time-scrubbing feels unmistakably alive */}
            {mode === 'playback' && !compact && (
              <div
                className="pointer-events-none absolute top-[18%] left-0 w-full h-full overflow-hidden"
                aria-hidden="true"
              >
                <div
                  className="absolute w-3 h-3 rounded-full border border-emerald-400/50 bg-emerald-400/15"
                  style={{
                    left: `${((playbackTimeSec * 4 + slotIndex * 23) % 86) + 7}%`,
                    top: `${32 + Math.sin(playbackTimeSec * 0.2 + slotIndex) * 14}%`,
                  }}
                />
              </div>
            )}
          </>
        )}

        {/* Crisp OSD Overlays — never draw external date/time clock; use the DVR original burned-in clock */}
        {showOsd && (channel?.status === 'online' || activeVideoUrl || go2rtcStreamName || streamIframeUrl || liveSnapshotUrl) && (
          <>
            <div className="pointer-events-none absolute bottom-0.5 left-1 right-1 flex items-center justify-between gap-1">
              <span
                className={`px-1 py-[1px] bg-black/55 text-white/95 font-mono truncate max-w-[78%] leading-none rounded-[1px] ${
                  compact ? 'text-[7px]' : 'text-[10px]'
                }`}
              >
                {compact ? channel?.osdName || 'VÍDEO' : channel?.osdName || 'LOCAL'}
              </span>
              {showBitrate && !compact && channel && !go2rtcStreamName && (
                <span className="px-1 py-[1px] bg-black/55 text-[#7ee787] font-mono tabular-nums text-[9px] leading-none rounded-[1px]">
                  {channel.fps}fps · {channel.bitrateKbps}k
                </span>
              )}
            </div>
          </>
        )}

        {/* Motion frame highlight (subtle corner mark only when non-compact) */}
        {channel?.hasMotion && !compact && mode === 'live' && (
          <div
            className="pointer-events-none absolute top-1 left-1 w-2 h-2 rounded-full bg-[#f59e0b] shadow"
            title="Movimento detectado"
          />
        )}

        {/* Hover Quick Controls */}
        {(channel || activeVideoUrl) && (
          <div
            className={`absolute top-1 left-1 flex items-center gap-0.5 bg-black/75 rounded-[2px] px-1 py-0.5 opacity-0 group-hover:opacity-100 transition-opacity duration-150 ${
              compact ? 'scale-90 origin-top-left' : ''
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            {mode === 'live' && channel && (channel.status === 'online' || go2rtcStreamName || liveSnapshotUrl) && onInstantReplay && (
              <button
                type="button"
                onClick={() => onInstantReplay(channel)}
                className="p-0.5 text-white/85 hover:text-[#5ad67c] cursor-pointer"
                title="Replay instantâneo (Reprodução)"
              >
                <PlayCircle className="w-3.5 h-3.5" />
              </button>
            )}
            {onSnapshot && (channel?.status === 'online' || activeVideoUrl || go2rtcStreamName || liveSnapshotUrl) && (
              <button
                type="button"
                onClick={() => onSnapshot(slotIndex, (hdReady && hdVideoRef.current) ? hdVideoRef.current : videoRef.current)}
                className="p-0.5 text-white/85 hover:text-white cursor-pointer"
                title="Capturar foto (Snapshot PNG)"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onDoubleClick(slotIndex)}
              className="p-0.5 text-white/85 hover:text-white cursor-pointer"
              title={isMaximized ? 'Restaurar grade' : 'Maximizar canal'}
            >
              {isMaximized ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
            {onCloseSlot && (
              <button
                type="button"
                onClick={() => onCloseSlot(slotIndex)}
                className="p-0.5 text-white/85 hover:text-red-400 cursor-pointer"
                title="Fechar canal"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>
    );
  }
);

CameraFeedTile.displayName = 'CameraFeedTile';
