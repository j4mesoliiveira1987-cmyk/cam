import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  FastForward,
  FolderOpen,
  Link2,
  Pause,
  Play,
  Plus,
  Rewind,
  Save,
  Scissors,
  Search,
  Server,
  SkipBack,
  SkipForward,
  Unlink,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Device, LocalVideoAsset, RecordingType, SystemSettings } from '../types/vms';
import { buildRecordingSegments, findChannelById, INITIAL_DATE } from '../data/seedData';
import {
  captureChannelSnapshot,
  downloadDataUrl,
  formatDateBR,
  formatDuration,
  formatTimeSec,
  getLocalNowSec,
  getLocalTodayIso,
} from '../utils/formatters';
import { RecordingSegment } from '../types/vms';
import {
  fetchRecordedDaysSmart,
  fetchRecordingsSmart,
  getDesktopBridge,
  registerGo2RtcPlaybackDirect,
  removeGo2RtcStreamDirect,
} from '../utils/desktopBridge';
import { CameraFeedTile } from './CameraFeedTile';
import { DvrCalendarPicker } from './DvrCalendarPicker';
import { Timeline24h } from './Timeline24h';

interface PlaybackTabProps {
  devices: Device[];
  settings: SystemSettings;
  sidebarVisible: boolean;
  initialChannelId?: string;
  initialTimeSec?: number;
  initialDate?: string;
  localVideos: LocalVideoAsset[];
  onAddLocalVideo: (asset: LocalVideoAsset) => void;
  onAddMediaClip: (clip: {
    title: string;
    channelName: string;
    kind: 'snapshot' | 'clip';
    durationSec?: number;
    sizeLabel: string;
    thumbnailUrl?: string;
    videoUrl?: string;
  }) => void;
  onNotify: (msg: string) => void;
}

const SPEEDS = [0.25, 0.5, 1, 2, 4, 8, 16];
const ZOOM_OPTIONS: Array<{ label: string; hours: number }> = [
  { label: '24h', hours: 24 },
  { label: '6h', hours: 6 },
  { label: '1h', hours: 1 },
  { label: '15m', hours: 0.25 },
  { label: '5m', hours: 0.0833 },
  { label: '1m', hours: 0.0167 },
];

export const PlaybackTab: React.FC<PlaybackTabProps> = ({
  devices,
  settings,
  initialChannelId,
  initialTimeSec,
  initialDate,
  onAddLocalVideo,
  onAddMediaClip,
  onNotify,
}) => {
  const desktopBridge = useMemo(() => getDesktopBridge(), []);
  const isDesktop = Boolean(desktopBridge);
  const todayIso = useMemo(() => getLocalTodayIso(), []);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [go2rtcPort, setGo2rtcPort] = useState(1984);
  const [selectedDate, setSelectedDate] = useState(initialDate || todayIso || INITIAL_DATE);
  const [split, setSplit] = useState<1 | 4 | 9 | 16>(4);
  const [selectedSlot, setSelectedSlot] = useState(0);
  const [maximizedSlot, setMaximizedSlot] = useState<number | null>(null);
  const [slots, setSlots] = useState<(string | null)[]>(() => {
    const arr: (string | null)[] = Array(16).fill(null);
    if (initialChannelId) arr[0] = initialChannelId;
    return arr;
  });
  const [slotVideoOverrides, setSlotVideoOverrides] = useState<Record<number, string>>({});
  const [slotPlaybackStreams, setSlotPlaybackStreams] = useState<Record<number, { streamName: string; port: number }>>({});
  const [slotPlaybackReady, setSlotPlaybackReady] = useState<Record<number, boolean>>({});
  const [slotPlaybackStatus, setSlotPlaybackStatus] = useState<Record<number, string>>({});
  const [holdFrameMap, setHoldFrameMap] = useState<Record<number, string | null>>({});
  const activeStreamsRef = useRef<Record<number, { streamName: string; port: number; proxied?: boolean; scale?: number }>>({});
  const streamStartSecRef = useRef<Record<number, number>>({});
  const streamScaleRef = useRef<Record<number, number>>({});
  const videoElsRef = useRef<Record<number, HTMLVideoElement | null>>({});
  const attemptedPlaybackRef = useRef<Record<number, string>>({});
  const lastSpeedAppliedRef = useRef<number>(1);
  const slotProxyTokenRef = useRef<Record<number, string>>({});
  const slotBufferAheadRef = useRef<Record<number, number>>({});
  const [slotProxiedMap, setSlotProxiedMap] = useState<Record<number, boolean>>({});
  const [slotEchoScaleMap, setSlotEchoScaleMap] = useState<Record<number, number>>({});
  const [slotSpeedMode, setSlotSpeedMode] = useState<Record<number, 'dvr' | 'buf' | 'lim' | 'old' | ''>>({});
  const [needsExeForSpeed, setNeedsExeForSpeed] = useState(false);
  const [realSegmentsMap, setRealSegmentsMap] = useState<Record<string, RecordingSegment[]>>({});
  const [needsExeForIndex, setNeedsExeForIndex] = useState(false);
  const [recordedDays, setRecordedDays] = useState<Set<string>>(() => new Set());
  const [loadingCalendarDays, setLoadingCalendarDays] = useState(false);
  const [calendarNotice, setCalendarNotice] = useState<string | null>(null);
  const calendarCacheRef = useRef<Record<string, string[]>>({});
  const [currentTimeSec, setCurrentTimeSec] = useState<number>(() =>
    typeof initialTimeSec === 'number' ? initialTimeSec : Math.max(0, getLocalNowSec() - 600)
  );
  const currentTimeRef = useRef(currentTimeSec);
  currentTimeRef.current = currentTimeSec;
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [syncEnabled, setSyncEnabled] = useState(true);
  const [muted, setMuted] = useState(settings.muteOnStart);
  const [zoomHours, setZoomHours] = useState(24);
  const [markInSec, setMarkInSec] = useState<number | null>(null);
  const [markOutSec, setMarkOutSec] = useState<number | null>(null);

  // Filter toggles matching Screenshot 1 bottom bar
  const [enabledTypes, setEnabledTypes] = useState<Record<RecordingType, boolean>>({
    regular: true,
    alarm: true,
    motion: true,
    smart: true,
    pos: true,
  });

  // 3-step Buscar Gravação Wizard modal state matching Screenshot 1
  const [showWizard, setShowWizard] = useState(!initialChannelId);
  const [wizardSearch, setWizardSearch] = useState('');
  const [wizardSelectedIds, setWizardSelectedIds] = useState<string[]>([]);
  const [wizardStartDate, setWizardStartDate] = useState(`${initialDate || todayIso}T00:00`);
  const [wizardEndDate, setWizardEndDate] = useState(`${initialDate || todayIso}T23:59`);
  const [wizardStream, setWizardStream] = useState<'both' | 'main' | 'extra'>('both');
  const [wizardExpandedDevs, setWizardExpandedDevs] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!desktopBridge) return;
    desktopBridge
      .getAppInfo()
      .then((info) => {
        if (info?.go2rtcPort) setGo2rtcPort(info.go2rtcPort);
      })
      .catch(() => {});
  }, [desktopBridge]);

  useEffect(() => {
    activeStreamsRef.current = slotPlaybackStreams;
  }, [slotPlaybackStreams]);

  // Clean up any temporary DVR playback streams registered in go2rtc when leaving PlaybackTab
  useEffect(() => {
    return () => {
      Object.values(activeStreamsRef.current).forEach((entry) => {
        if (entry?.streamName) {
          removeGo2RtcStreamDirect(entry.streamName, entry.port || 1984);
        }
      });
    };
  }, []);

  useEffect(() => {
    if (initialChannelId) {
      setSlots((prev) => {
        const copy = [...prev];
        copy[0] = initialChannelId;
        return copy;
      });
      setSelectedSlot(0);
      setSplit(1);
      setShowWizard(false);
      setSlotPlaybackStreams({});
      setSlotPlaybackReady({});
      setSlotPlaybackStatus({});
      attemptedPlaybackRef.current = {};
      if (isDesktop) setIsPlaying(true);
    }
    if (typeof initialTimeSec === 'number') setCurrentTimeSec(initialTimeSec);
    if (initialDate) setSelectedDate(initialDate);
  }, [initialChannelId, initialTimeSec, initialDate, isDesktop]);

  // Local-video / web-preview clock loop (Desktop DVR locks directly to continuous video.currentTime!)
  const hasDesktopRtspSlot = isDesktop && !slotVideoOverrides[selectedSlot] && Boolean(slots[selectedSlot]);

  useEffect(() => {
    if (!isPlaying || hasDesktopRtspSlot) return;
    let rafId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      setCurrentTimeSec((prev) => {
        const next = prev + dt * speed;
        if (next >= 86399) {
          setIsPlaying(false);
          return 86399;
        }
        if (next <= 0) {
          setIsPlaying(false);
          return 0;
        }
        return next;
      });
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, speed, hasDesktopRtspSlot]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showWizard) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setCurrentTimeSec((t) => Math.max(0, t - (e.shiftKey ? 30 : 5)));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setCurrentTimeSec((t) => Math.min(86399, t + (e.shiftKey ? 30 : 5)));
      } else if (e.key === ',') {
        e.preventDefault();
        setIsPlaying(false);
        setCurrentTimeSec((t) => Math.max(0, t - 1 / 25));
      } else if (e.key === '.') {
        e.preventDefault();
        setIsPlaying(false);
        setCurrentTimeSec((t) => Math.min(86399, t + 1 / 25));
      } else if (e.key === '[') {
        setSpeed((s) => {
          const idx = SPEEDS.indexOf(Math.abs(s));
          const mag = SPEEDS[Math.max(0, idx - 1)] || 1;
          return s < 0 ? -mag : mag;
        });
      } else if (e.key === ']') {
        setSpeed((s) => {
          const idx = SPEEDS.indexOf(Math.abs(s));
          const mag = SPEEDS[Math.min(SPEEDS.length - 1, idx + 1)] || 1;
          return s < 0 ? -mag : mag;
        });
      } else if (e.key.toLowerCase() === 'm') {
        setMuted((m) => !m);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showWizard]);

  const activeChannelIds = useMemo(
    () => slots.slice(0, split).filter(Boolean) as string[],
    [slots, split]
  );

  const allTypesEnabled = Object.values(enabledTypes).every(Boolean);

  // Fetch real recording segments from DVR via HTTP Digest mediaFileFind.cgi (Desktop .EXE, paginated + DM query)
  useEffect(() => {
    if (!desktopBridge || activeChannelIds.length === 0) return;
    let cancelled = false;
    activeChannelIds.slice(0, 4).forEach((chId) => {
      const entry = findChannelById(devices, chId);
      if (!entry || entry.device.connectionMode === 'cloud') return;
      const cacheKey = `${chId}_${selectedDate}`;
      fetchRecordingsSmart({
        ip: entry.device.connectionMode === 'alt_ip' && entry.device.altIp ? entry.device.altIp : entry.device.ip,
        webPort: entry.device.webPort || 80,
        username: entry.device.username || 'admin',
        password: entry.device.password || '',
        channel: entry.channel.number,
        date: selectedDate,
      })
        .then((res) => {
          if (cancelled) return;
          if (res.needsExeUpdate) {
            setNeedsExeForIndex(true);
            return;
          }
          if (!res.ok) return;
          setNeedsExeForIndex(false);
          setRealSegmentsMap((prev) => ({
            ...prev,
            [cacheKey]: res.segments.map((s, idx) => ({
              id: `${cacheKey}_${idx}`,
              channelId: chId,
              date: selectedDate,
              startSec: s.startSec,
              endSec: s.endSec,
              type: s.type,
            })),
          }));
        })
        .catch(() => {});
    });
    return () => {
      cancelled = true;
    };
  }, [desktopBridge, activeChannelIds, devices, selectedDate]);

  // Fetch real recorded calendar days for SIM Next green HDD calendar
  const loadCalendarMonthDays = useCallback(
    async (year: number, month: number) => {
      if (!isDesktop) {
        setCalendarNotice('No navegador web não é possível consultar o HD do DVR. Use o .EXE v1.3.9.');
        return;
      }
      const targetChId = wizardSelectedIds[0] || activeChannelIds[0] || devices[0]?.channels[0]?.id;
      const entry = findChannelById(devices, targetChId ?? null);
      if (!entry || entry.device.connectionMode === 'cloud') {
        setCalendarNotice('Selecione ao menos um canal IP no Passo 01.');
        return;
      }
      const cacheKey = `${entry.channel.id}_${year}-${String(month).padStart(2, '0')}`;
      if (calendarCacheRef.current[cacheKey]) {
        setRecordedDays(new Set(calendarCacheRef.current[cacheKey]));
        setCalendarNotice(null);
        return;
      }
      setLoadingCalendarDays(true);
      setCalendarNotice(null);
      try {
        const res = await fetchRecordedDaysSmart({
          ip: entry.device.connectionMode === 'alt_ip' && entry.device.altIp ? entry.device.altIp : entry.device.ip,
          webPort: entry.device.webPort || 80,
          username: entry.device.username || 'admin',
          password: entry.device.password || '',
          channel: entry.channel.number,
          year,
          month,
        });
        if (res.needsExeUpdate) {
          setNeedsExeForIndex(true);
          setCalendarNotice('Reinstale o .EXE v1.3.9 (8 MB) para ler os dias verdes reais do HD do DVR.');
          return;
        }
        if (res.ok) {
          calendarCacheRef.current[cacheKey] = res.days;
          setRecordedDays(new Set(res.days));
          if (res.days.length === 0) {
            setCalendarNotice('Nenhuma gravação encontrada neste mês no HD.');
          }
        } else {
          setCalendarNotice(res.error || 'Falha ao consultar o HD do DVR.');
        }
      } finally {
        setLoadingCalendarDays(false);
      }
    },
    [isDesktop, wizardSelectedIds, activeChannelIds, devices]
  );

  // Resolve active/next segment matching enabledTypes (strictly skips gaps when e.g. only DM is enabled!)
  const resolveFilteredWindow = useCallback(
    (chId: string, desiredSec: number, direction: 1 | -1 = 1) => {
      const cacheKey = `${chId}_${selectedDate}`;
      const real = realSegmentsMap[cacheKey] || [];
      if (allTypesEnabled || real.length === 0) {
        return { startSec: desiredSec, endSec: 86399, matchedSeg: null as RecordingSegment | null, noMatches: false };
      }
      const allowed = real.filter((s) => enabledTypes[s.type]).sort((a, b) => a.startSec - b.startSec);
      if (allowed.length === 0) {
        return { startSec: desiredSec, endSec: desiredSec + 60, matchedSeg: null as RecordingSegment | null, noMatches: true };
      }
      const inside = allowed.find((s) => desiredSec >= s.startSec && desiredSec < s.endSec - 1);
      if (inside) {
        return { startSec: desiredSec, endSec: inside.endSec, matchedSeg: inside, noMatches: false };
      }
      if (direction === 1) {
        const nextSeg = allowed.find((s) => s.startSec >= desiredSec);
        if (nextSeg) {
          return { startSec: nextSeg.startSec, endSec: nextSeg.endSec, matchedSeg: nextSeg, noMatches: false };
        }
        return { startSec: desiredSec, endSec: desiredSec + 60, matchedSeg: null as RecordingSegment | null, noMatches: true };
      } else {
        const prevSeg = [...allowed].reverse().find((s) => s.endSec <= desiredSec);
        if (prevSeg) {
          return { startSec: Math.max(prevSeg.startSec, prevSeg.endSec - 15), endSec: prevSeg.endSec, matchedSeg: prevSeg, noMatches: false };
        }
        return { startSec: desiredSec, endSec: desiredSec + 60, matchedSeg: null as RecordingSegment | null, noMatches: true };
      }
    },
    [realSegmentsMap, selectedDate, allTypesEnabled, enabledTypes]
  );

  const captureHoldFrame = useCallback((slotIdx: number) => {
    const v = videoElsRef.current[slotIdx];
    if (!v || v.readyState < 2 || v.videoWidth === 0) return;
    try {
      const c = document.createElement('canvas');
      c.width = Math.min(640, v.videoWidth);
      c.height = Math.round((c.width / v.videoWidth) * v.videoHeight);
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(v, 0, 0, c.width, c.height);
      setHoldFrameMap((prev) => ({ ...prev, [slotIdx]: c.toDataURL('image/jpeg', 0.65) }));
    } catch {
      // ignore tainted frame
    }
  }, []);

  const startRealPlaybackForSlot = useCallback(
    async (slotIdx: number, chId: string, timeSec: number, preserveFrame = false, requestedScale?: number) => {
      if (!desktopBridge) return;
      const entry = findChannelById(devices, chId);
      if (!entry || entry.device.connectionMode === 'cloud') return;

      const targetScale = typeof requestedScale === 'number' ? requestedScale : speed;
      const direction: 1 | -1 = targetScale < 0 ? -1 : 1;
      const win = resolveFilteredWindow(chId, timeSec, direction);
      if (win.noMatches) {
        setSlotPlaybackReady((prev) => ({ ...prev, [slotIdx]: false }));
        setHoldFrameMap((prev) => ({ ...prev, [slotIdx]: null }));
        setSlotPlaybackStatus((prev) => ({
          ...prev,
          [slotIdx]: 'Nenhuma gravação deste filtro encontrada a partir deste horário.',
        }));
        setIsPlaying(false);
        return;
      }

      if (preserveFrame) {
        captureHoldFrame(slotIdx);
      } else {
        setHoldFrameMap((prev) => ({ ...prev, [slotIdx]: null }));
      }

      // Release previous DVR playback stream on this slot so sessions never leak
      const previous = activeStreamsRef.current[slotIdx];
      if (previous?.streamName) {
        removeGo2RtcStreamDirect(previous.streamName, previous.port || go2rtcPort);
      }

      const startSec = win.startSec;
      const endSec = win.matchedSeg ? Math.max(startSec + 10, win.endSec) : 86399;
      streamStartSecRef.current[slotIdx] = startSec;
      streamScaleRef.current[slotIdx] = 1;
      if (slotIdx === selectedSlot && Math.abs(startSec - timeSec) > 2) {
        setCurrentTimeSec(startSec);
      }

      setSlotPlaybackReady((prev) => ({ ...prev, [slotIdx]: false }));
      setSlotPlaybackStatus((prev) => ({
        ...prev,
        [slotIdx]:
          targetScale >= 2 || targetScale < 0
            ? `Abrindo gravação contínua (${targetScale}x)...`
            : 'Abrindo gravação no DVR...',
      }));
      try {
        // Use IPC bridge (v1.3.8 includes native RTSP Scale proxy!), fallback directly to go2rtc on older .EXEs
        const res =
          typeof desktopBridge.startPlaybackStream === 'function'
            ? await desktopBridge.startPlaybackStream({
                device: entry.device,
                channelNumber: entry.channel.number,
                date: selectedDate,
                startTimeSec: startSec,
                endTimeSec: endSec,
                scale: targetScale,
              })
            : await registerGo2RtcPlaybackDirect({
                device: entry.device,
                channelNumber: entry.channel.number,
                date: selectedDate,
                startTimeSec: startSec,
                endTimeSec: endSec,
                subtype: wizardStream === 'extra' ? 1 : wizardStream === 'main' ? 0 : undefined,
                port: go2rtcPort,
              });

        if (res.ok && res.streamName) {
          const typedRes = res as { proxied?: boolean; proxyToken?: string; appliedScale?: number };
          const isProxied = Boolean(typedRes.proxied);
          const proxyToken = typedRes.proxyToken || '';
          const wantsAccel = targetScale >= 2 || targetScale < 0;

          slotProxyTokenRef.current[slotIdx] = proxyToken;
          slotBufferAheadRef.current[slotIdx] = 0;
          streamScaleRef.current[slotIdx] = 1;
          setSlotProxiedMap((prev) => ({ ...prev, [slotIdx]: isProxied }));
          setSlotEchoScaleMap((prev) => ({ ...prev, [slotIdx]: 1 }));

          if (wantsAccel && !isProxied) {
            setNeedsExeForSpeed(true);
            setSlotSpeedMode((prev) => ({ ...prev, [slotIdx]: 'old' }));
          } else {
            if (isProxied) setNeedsExeForSpeed(false);
            setSlotSpeedMode((prev) => ({ ...prev, [slotIdx]: isProxied ? 'buf' : '' }));
          }

          setSlotPlaybackStreams((prev) => ({
            ...prev,
            [slotIdx]: { streamName: res.streamName!, port: res.port || go2rtcPort },
          }));
          setSlotPlaybackStatus((prev) => ({ ...prev, [slotIdx]: 'Carregando vídeo contínuo...' }));
        } else {
          setHoldFrameMap((prev) => ({ ...prev, [slotIdx]: null }));
          setSlotPlaybackStatus((prev) => ({
            ...prev,
            [slotIdx]: res.error || 'DVR não retornou gravação neste horário.',
          }));
        }
      } catch {
        setHoldFrameMap((prev) => ({ ...prev, [slotIdx]: null }));
        setSlotPlaybackStatus((prev) => ({
          ...prev,
          [slotIdx]: 'Falha ao iniciar reprodução RTSP no DVR.',
        }));
      }
    },
    [desktopBridge, devices, selectedDate, go2rtcPort, wizardStream, resolveFilteredWindow, speed, selectedSlot, captureHoldFrame]
  );

  // Trigger real DVR RTSP playback ONCE per channel/date when user clicks Play on a Desktop DVR channel
  useEffect(() => {
    if (!isDesktop || !isPlaying) return;
    const activeSlots = slots.slice(0, split);
    activeSlots.forEach((chId, idx) => {
      if (!chId || slotVideoOverrides[idx] || slotPlaybackStreams[idx]) return;
      const attemptKey = `${chId}_${selectedDate}`;
      if (attemptedPlaybackRef.current[idx] === attemptKey) return;
      attemptedPlaybackRef.current[idx] = attemptKey;
      lastSpeedAppliedRef.current = speed;
      startRealPlaybackForSlot(idx, chId, currentTimeRef.current, false, speed);
    });
  }, [isDesktop, isPlaying, slots, split, selectedDate, slotVideoOverrides, slotPlaybackStreams, startRealPlaybackForSlot, speed]);

  // Smooth ONE-SHOT reconnect ONLY when user changes speed into/within/out of native RTSP Scale (no setInterval jump cuts!)
  useEffect(() => {
    if (!isDesktop || !isPlaying) {
      lastSpeedAppliedRef.current = speed;
      return;
    }
    const prevSpeed = lastSpeedAppliedRef.current;
    if (prevSpeed === speed) return;
    lastSpeedAppliedRef.current = speed;

    const chId = slots[selectedSlot];
    if (!chId || slotVideoOverrides[selectedSlot] || !slotPlaybackStreams[selectedSlot]) return;

    const needsProxyNow = speed >= 2 || speed < 0;
    const wasUsingProxy = Boolean(slotProxiedMap[selectedSlot]);
    // Switching between 0.25x / 0.5x / 1x on a direct stream requires ZERO reconnect (instant playbackRate)
    if (!needsProxyNow && !wasUsingProxy) return;

    startRealPlaybackForSlot(selectedSlot, chId, currentTimeRef.current, true, speed);
  }, [isDesktop, isPlaying, speed, slots, selectedSlot, slotVideoOverrides, slotPlaybackStreams, slotProxiedMap, startRealPlaybackForSlot]);

  const segmentsByChannel = useMemo(() => {
    return activeChannelIds.slice(0, 4).map((chId) => {
      const entry = findChannelById(devices, chId);
      const cacheKey = `${chId}_${selectedDate}`;
      const real = realSegmentsMap[cacheKey];
      return {
        channelId: chId,
        label: entry?.channel.osdName || chId,
        segments: real && real.length > 0 ? real : isDesktop ? [] : buildRecordingSegments(chId, selectedDate),
      };
    });
  }, [activeChannelIds, devices, selectedDate, realSegmentsMap, isDesktop]);

  const toggleAllTypes = () => {
    const next = !allTypesEnabled;
    setEnabledTypes({
      regular: next,
      alarm: next,
      motion: next,
      smart: next,
      pos: next,
    });
  };

  const handleLoadLocalFile = useCallback(
    (file: File, targetSlot = selectedSlot) => {
      const url = URL.createObjectURL(file);
      onAddLocalVideo({
        id: `vid-${Date.now()}`,
        name: file.name,
        url,
        durationSec: 0,
        sizeBytes: file.size,
        loadedAt: new Date().toLocaleTimeString('pt-BR'),
      });
      setSlotVideoOverrides((prev) => ({ ...prev, [targetSlot]: url }));
      setSplit(1);
      setMaximizedSlot(null);
      setSelectedSlot(targetSlot);
      setCurrentTimeSec(0);
      setIsPlaying(true);
      setShowWizard(false);
      onNotify(`Vídeo local carregado: ${file.name}`);
    },
    [selectedSlot, onAddLocalVideo, onNotify]
  );

  const handleSnapshot = useCallback(
    async (slotIdx: number, videoEl: HTMLVideoElement | null) => {
      const entry = findChannelById(devices, slots[slotIdx] ?? null);
      if (!entry && !slotVideoOverrides[slotIdx]) {
        onNotify('Nenhum canal carregado neste quadro.');
        return;
      }
      const label = entry ? `${entry.device.name} · ${entry.channel.osdName}` : 'Vídeo Local';
      const ts = `${formatDateBR(selectedDate)} ${formatTimeSec(currentTimeSec)}`;
      const res = await captureChannelSnapshot({
        cameraName: label,
        timestampText: ts,
        imageUrl: entry?.channel.imageUrl,
        imageFilter: entry?.channel.imageFilter,
        videoEl,
      });
      if (res) {
        downloadDataUrl(res.dataUrl, res.filename);
        onAddMediaClip({
          title: `Snapshot ${entry?.channel.osdName || 'Playback'}`,
          channelName: label,
          kind: 'snapshot',
          sizeLabel: '420 KB',
          thumbnailUrl: res.dataUrl,
        });
        onNotify(`Snapshot salvo em ${formatTimeSec(currentTimeSec)}`);
      }
    },
    [devices, slots, slotVideoOverrides, selectedDate, currentTimeSec, onAddMediaClip, onNotify]
  );

  const handleExportClip = () => {
    const start = markInSec ?? Math.max(0, currentTimeSec - 30);
    const end = markOutSec ?? Math.min(86399, currentTimeSec + 30);
    if (end <= start) {
      onNotify('Defina um ponto de saída posterior ao ponto de entrada.');
      return;
    }
    const entry = findChannelById(devices, slots[selectedSlot] ?? null);
    const dur = Math.round(end - start);
    onAddMediaClip({
      title: `Recorte ${entry?.channel.osdName || 'Canal'} (${formatTimeSec(start)}–${formatTimeSec(end)})`,
      channelName: entry ? `${entry.device.name} · ${entry.channel.osdName}` : 'Vídeo Local',
      kind: 'clip',
      durationSec: dur,
      sizeLabel: `${Math.max(1.2, dur * 0.14).toFixed(1)} MB`,
      thumbnailUrl: entry?.channel.imageUrl,
    });
    setMarkInSec(null);
    setMarkOutSec(null);
    onNotify(`Backup de mídia salvo (${formatDuration(dur)}) na aba Mídia.`);
  };

  const handleWizardSubmit = () => {
    if (wizardSelectedIds.length === 0) {
      onNotify('Selecione ao menos um canal no Passo 01.');
      return;
    }
    const [datePart, timePart] = wizardStartDate.split('T');
    if (datePart) setSelectedDate(datePart);
    let initialSec = 0;
    if (timePart) {
      const [hh, mm] = timePart.split(':').map((n) => Number(n) || 0);
      initialSec = hh * 3600 + mm * 60;
    }
    if (datePart === todayIso && initialSec === 0) {
      initialSec = Math.max(0, getLocalNowSec() - 600);
    }
    const nextSplit: 1 | 4 | 9 | 16 =
      wizardSelectedIds.length === 1 ? 1 : wizardSelectedIds.length <= 4 ? 4 : wizardSelectedIds.length <= 9 ? 9 : 16;
    Object.values(activeStreamsRef.current).forEach((entry) => {
      if (entry?.streamName) removeGo2RtcStreamDirect(entry.streamName, entry.port || go2rtcPort);
    });
    setSplit(nextSplit);
    setSlots(Array.from({ length: 16 }, (_, i) => wizardSelectedIds[i] ?? null));
    setMaximizedSlot(null);
    setSelectedSlot(0);
    setCurrentTimeSec(initialSec);
    setSlotPlaybackStreams({});
    setSlotPlaybackReady({});
    setSlotPlaybackStatus({});
    attemptedPlaybackRef.current = {};
    setShowWizard(false);
    if (isDesktop) setIsPlaying(true);
    onNotify(`Pesquisa concluída (${wizardSelectedIds.length} canal/canais · Stream: ${wizardStream}).`);
  };

  const toggleWizardChannel = (chId: string) => {
    setWizardSelectedIds((prev) =>
      prev.includes(chId) ? prev.filter((id) => id !== chId) : [...prev, chId]
    );
  };

  const toggleWizardDeviceAll = (dev: Device) => {
    const ids = dev.channels.map((c) => c.id);
    const allChecked = ids.every((id) => wizardSelectedIds.includes(id));
    setWizardSelectedIds((prev) =>
      allChecked ? prev.filter((id) => !ids.includes(id)) : Array.from(new Set([...prev, ...ids]))
    );
  };

  const filteredWizardDevices = useMemo(() => {
    const q = wizardSearch.trim().toLowerCase();
    if (!q) return devices;
    return devices.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.ip.toLowerCase().includes(q) ||
        d.channels.some((c) => c.name.toLowerCase().includes(q))
    );
  }, [devices, wizardSearch]);

  const gridColsClass =
    maximizedSlot !== null || split === 1
      ? 'grid-cols-1 grid-rows-1'
      : split === 4
      ? 'grid-cols-2 grid-rows-2'
      : split === 9
      ? 'grid-cols-3 grid-rows-3'
      : 'grid-cols-4 grid-rows-4';

  const visibleIndices = useMemo(() => Array.from({ length: split }, (_, i) => i), [split]);

  return (
    <div className="relative flex flex-col h-full w-full overflow-hidden bg-[#5c6876]">
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleLoadLocalFile(f, selectedSlot);
          e.target.value = '';
        }}
      />

      {/* Main Playback Video Wall (0ms instant maximize without unmounting streams) */}
      <div className={`relative flex-1 min-h-0 grid ${gridColsClass} gap-0 bg-[#4b5563] overflow-hidden`}>
        {visibleIndices.map((slotIdx) => {
          const chId = slots[slotIdx] ?? null;
          const entry = findChannelById(devices, chId);
          const offsetSec = syncEnabled ? 0 : slotIdx * 45;
          const pbStream = slotPlaybackStreams[slotIdx];
          const isMax = maximizedSlot === slotIdx;
          const isHiddenByMax = maximizedSlot !== null && !isMax;
          return (
            <div
              key={slotIdx}
              className={`${
                isMax
                  ? 'absolute inset-0 z-20 w-full h-full'
                  : isHiddenByMax
                  ? 'invisible pointer-events-none'
                  : 'w-full h-full min-w-0 min-h-0'
              } overflow-hidden`}
            >
              <CameraFeedTile
                slotIndex={slotIdx}
                channel={entry?.channel ?? null}
                deviceName={entry?.device.name}
                isSelected={selectedSlot === slotIdx}
                isMaximized={isMax}
                compact={maximizedSlot === null && split >= 16}
                showOsd={settings.showOsd}
                showBitrate={settings.showBitrateOnTile}
                mode="playback"
                playbackTimeSec={Math.max(0, currentTimeSec - offsetSec)}
                isPlaying={isPlaying}
                playbackSpeed={
                  isDesktop && slotProxiedMap[slotIdx] && Math.abs(slotEchoScaleMap[slotIdx] || 1) >= 1.5
                    ? 1
                    : speed
                }
                isMuted={muted}
                videoUrlOverride={slotVideoOverrides[slotIdx]}
                go2rtcStreamName={pbStream?.streamName}
                go2rtcPort={pbStream?.port || go2rtcPort}
                playbackStatusText={slotPlaybackStatus[slotIdx]}
                playbackReady={Boolean(slotPlaybackReady[slotIdx])}
                holdFrameUrl={holdFrameMap[slotIdx] || null}
                isDesktop={isDesktop}
                isCloudDevice={entry?.device.connectionMode === 'cloud'}
                onSelect={setSelectedSlot}
                onDoubleClick={(idx) => setMaximizedSlot((p) => (p === idx ? null : idx))}
                onVideoElement={(idx, el) => {
                  videoElsRef.current[idx] = el;
                }}
                onStreamPlaying={(idx) => {
                  setSlotPlaybackReady((p) => ({ ...p, [idx]: true }));
                  setHoldFrameMap((p) => ({ ...p, [idx]: null }));
                  setSlotPlaybackStatus((p) => ({ ...p, [idx]: '' }));

                  // Poll real DVR RTSP proxy telemetry so UI uses playbackRate=1 ONLY when DVR truly echoed Scale>=2!
                  const token = slotProxyTokenRef.current[idx];
                  if (isDesktop && token) {
                    const checkStats = async () => {
                      if (slotProxyTokenRef.current[idx] !== token) return;
                      let st: {
                        ok: boolean;
                        echoedScale?: number;
                        acceptedRateControl?: boolean;
                      } | null = null;
                      if (typeof desktopBridge?.getPlaybackStats === 'function') {
                        try { st = await desktopBridge.getPlaybackStats(token); } catch { /* ignore */ }
                      } else {
                        try {
                          const r = await fetch(`/api/playback/proxy-stats?token=${encodeURIComponent(token)}`, { cache: 'no-store' });
                          if (r.ok && (r.headers.get('content-type') || '').includes('json')) {
                            st = await r.json();
                          }
                        } catch { /* ignore */ }
                      }
                      if (!st || !st.ok || slotProxyTokenRef.current[idx] !== token) return;
                      const echo = Number(st.echoedScale) || 1;
                      if (Math.abs(echo) >= 1.5) {
                        streamScaleRef.current[idx] = echo;
                        setSlotEchoScaleMap((p) => ({ ...p, [idx]: echo }));
                        setSlotSpeedMode((p) => ({ ...p, [idx]: 'dvr' }));
                      } else if (st.acceptedRateControl || (slotBufferAheadRef.current[idx] || 0) >= 1.8) {
                        streamScaleRef.current[idx] = 1;
                        setSlotEchoScaleMap((p) => ({ ...p, [idx]: 1 }));
                        setSlotSpeedMode((p) => ({ ...p, [idx]: 'buf' }));
                      } else {
                        streamScaleRef.current[idx] = 1;
                        setSlotEchoScaleMap((p) => ({ ...p, [idx]: 1 }));
                        setSlotSpeedMode((p) => ({ ...p, [idx]: 'lim' }));
                      }
                    };
                    checkStats();
                    window.setTimeout(checkStats, 1200);
                    window.setTimeout(checkStats, 3000);
                  }
                }}
                onStreamBufferAhead={(idx, aheadSec) => {
                  slotBufferAheadRef.current[idx] = aheadSec;
                }}
                onStreamTimeProgress={(idx, videoTime) => {
                  if (idx !== selectedSlot || !isPlaying) return;
                  const baseStart = streamStartSecRef.current[idx] ?? currentTimeRef.current;
                  const echoScale = slotEchoScaleMap[idx] || 1;
                  const scaleFactor = slotProxiedMap[idx] && Math.abs(echoScale) >= 1.5 ? echoScale : 1;
                  const actualSec = Math.max(0, Math.min(86399, baseStart + videoTime * scaleFactor));
                  setCurrentTimeSec(actualSec);

                  // Strictly skip past non-matching gaps when only DM/Alarm/IVS is enabled!
                  const chAtSlot = slots[idx];
                  if (chAtSlot && !allTypesEnabled) {
                    const segs = realSegmentsMap[`${chAtSlot}_${selectedDate}`] || [];
                    const allowed = segs.filter((s) => enabledTypes[s.type]);
                    if (allowed.length > 0) {
                      const inside = allowed.find((s) => actualSec >= s.startSec - 1 && actualSec <= s.endSec + 0.5);
                      if (!inside) {
                        const nextSeg = scaleFactor < 0
                          ? [...allowed].reverse().find((s) => s.endSec < actualSec)
                          : allowed.find((s) => s.startSec > actualSec);
                        if (nextSeg) {
                          startRealPlaybackForSlot(idx, chAtSlot, scaleFactor < 0 ? nextSeg.endSec : nextSeg.startSec, true, speed);
                        } else {
                          setIsPlaying(false);
                        }
                      }
                    }
                  }
                }}
                onStreamError={(idx, reason) => {
                  setSlotPlaybackReady((p) => ({ ...p, [idx]: false }));
                  setHoldFrameMap((p) => ({ ...p, [idx]: null }));
                  setSlotPlaybackStatus((p) => ({
                    ...p,
                    [idx]: /describe|404|not found/i.test(reason)
                      ? 'Sem gravação encontrada neste horário do DVR'
                      : `Erro na gravação: ${reason}`,
                  }));
                }}
                onCloseSlot={(idx) => {
                  const prevStream = activeStreamsRef.current[idx];
                  if (prevStream?.streamName) {
                    removeGo2RtcStreamDirect(prevStream.streamName, prevStream.port || go2rtcPort);
                  }
                  setSlots((p) => {
                    const c = [...p];
                    c[idx] = null;
                    return c;
                  });
                  setSlotVideoOverrides((p) => {
                    const c = { ...p };
                    delete c[idx];
                    return c;
                  });
                  setSlotPlaybackStreams((p) => {
                    const c = { ...p };
                    delete c[idx];
                    return c;
                  });
                  setSlotPlaybackReady((p) => {
                    const c = { ...p };
                    delete c[idx];
                    return c;
                  });
                  setSlotPlaybackStatus((p) => {
                    const c = { ...p };
                    delete c[idx];
                    return c;
                  });
                }}
                onSnapshot={handleSnapshot}
                onDropFile={(idx, file) => handleLoadLocalFile(file, idx)}
              />
            </div>
          );
        })}
      </div>

      {/* Transport Strip (Play, Reverse, Step, Speed, Sync, Split, Snapshot) */}
      <div className="h-[38px] shrink-0 bg-[#2b3036] border-t border-[#424b56] px-2 flex items-center justify-between gap-2 text-white overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              setIsPlaying(true);
              setSpeed((s) => (s < 0 ? (s <= -4 ? -1 : s * 2) : -1));
            }}
            className={`h-[26px] px-2 rounded-[2px] flex items-center gap-1 text-[10.5px] cursor-pointer ${
              isPlaying && speed < 0 ? 'bg-[#d97706]' : 'bg-[#3b434d] hover:bg-[#4b5563]'
            }`}
            title="Reproduzir para trás"
          >
            <Rewind className="w-3.5 h-3.5" />
            {speed < 0 && <span className="font-mono">{speed}x</span>}
          </button>
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setCurrentTimeSec((t) => Math.max(0, t - 10));
            }}
            className="h-[26px] px-1.5 bg-[#3b434d] hover:bg-[#4b5563] rounded-[2px] text-[10px] font-mono cursor-pointer"
          >
            -10s
          </button>
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setCurrentTimeSec((t) => Math.max(0, t - 1 / 25));
            }}
            className="h-[26px] w-[26px] bg-[#3b434d] hover:bg-[#4b5563] rounded-[2px] flex items-center justify-center cursor-pointer"
            title="Frame anterior (,)"
          >
            <SkipBack className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (speed < 0 && !isPlaying) setSpeed(1);
              setIsPlaying((p) => !p);
            }}
            className="h-[28px] px-3 bg-[#009944] hover:bg-[#00b04e] rounded-[2px] flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
            title="Play / Pausar (Espaço)"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            <span>{isPlaying ? 'Pausar' : 'Play'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setCurrentTimeSec((t) => Math.min(86399, t + 1 / 25));
            }}
            className="h-[26px] w-[26px] bg-[#3b434d] hover:bg-[#4b5563] rounded-[2px] flex items-center justify-center cursor-pointer"
            title="Próximo frame (.)"
          >
            <SkipForward className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setCurrentTimeSec((t) => Math.min(86399, t + 10));
            }}
            className="h-[26px] px-1.5 bg-[#3b434d] hover:bg-[#4b5563] rounded-[2px] text-[10px] font-mono cursor-pointer"
          >
            +10s
          </button>
          <button
            type="button"
            onClick={() => {
              setIsPlaying(true);
              setSpeed((s) => (Math.abs(s) >= 16 ? 1 : Math.abs(s) < 1 ? 1 : Math.abs(s) * 2));
            }}
            className="h-[26px] px-2 bg-[#3b434d] hover:bg-[#4b5563] rounded-[2px] flex items-center cursor-pointer"
            title="Acelerar (])"
          >
            <FastForward className="w-3.5 h-3.5" />
          </button>
          <select
            value={Math.abs(speed)}
            onChange={(e) => {
              const mag = Number(e.target.value);
              setSpeed(speed < 0 ? -mag : mag);
            }}
            className="h-[26px] px-1 bg-[#1b1f24] border border-[#49525e] rounded-[2px] text-[10.5px] font-mono text-[#facc15] cursor-pointer"
          >
            {SPEEDS.map((s) => (
              <option key={s} value={s}>{speed < 0 ? `-${s}x` : `${s}x`}</option>
            ))}
          </select>
          {isDesktop && (speed >= 2 || speed < 0) && slotSpeedMode[selectedSlot] && (
            <span
              className={`h-[22px] px-1.5 rounded-[2px] text-[9px] font-mono font-bold flex items-center ${
                slotSpeedMode[selectedSlot] === 'dvr'
                  ? 'bg-[#14532d] text-[#86efac]'
                  : slotSpeedMode[selectedSlot] === 'buf'
                  ? 'bg-[#1e3a8a] text-[#93c5fd]'
                  : 'bg-[#78350f] text-[#fde68a]'
              }`}
              title={
                slotSpeedMode[selectedSlot] === 'dvr'
                  ? 'Velocidade nativa aceita pelo DVR (RTSP Scale)'
                  : slotSpeedMode[selectedSlot] === 'buf'
                  ? 'Buffer contínuo acelerado (Rate-Control: no)'
                  : slotSpeedMode[selectedSlot] === 'old'
                  ? 'Atualize o .EXE para v1.3.9 para ativar velocidade real 2x–16x'
                  : 'Este DVR limitou o RTSP a 1x; aplicando aceleração no player'
              }
            >
              {slotSpeedMode[selectedSlot] === 'dvr'
                ? 'DVR'
                : slotSpeedMode[selectedSlot] === 'buf'
                ? 'BUF'
                : slotSpeedMode[selectedSlot] === 'old'
                ? '.EXE'
                : 'MAX'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="h-[26px] px-2 bg-[#0078d7] hover:bg-[#0066ba] rounded-[2px] text-[10.5px] font-medium flex items-center gap-1 cursor-pointer"
            title="Abrir vídeo local (.mp4 / .webm)"
          >
            <FolderOpen className="w-3 h-3" /> Vídeo Local
          </button>
          <button
            type="button"
            onClick={() => setSyncEnabled((s) => !s)}
            className={`h-[26px] px-2 rounded-[2px] text-[10.5px] flex items-center gap-1 cursor-pointer ${
              syncEnabled ? 'bg-[#1c4d2b] text-[#7ee787]' : 'bg-[#3b434d] text-[#d1d5db]'
            }`}
          >
            {syncEnabled ? <Link2 className="w-3 h-3" /> : <Unlink className="w-3 h-3" />}
            Sync
          </button>
          <button
            type="button"
            onClick={() => setMarkInSec(currentTimeSec)}
            className={`h-[26px] px-1.5 rounded-[2px] text-[10px] font-mono cursor-pointer ${
              markInSec !== null ? 'bg-[#ca8a04]' : 'bg-[#3b434d] hover:bg-[#4b5563]'
            }`}
          >
            Início
          </button>
          <button
            type="button"
            onClick={() => setMarkOutSec(currentTimeSec)}
            className={`h-[26px] px-1.5 rounded-[2px] text-[10px] font-mono cursor-pointer ${
              markOutSec !== null ? 'bg-[#ca8a04]' : 'bg-[#3b434d] hover:bg-[#4b5563]'
            }`}
          >
            Fim
          </button>
          <button
            type="button"
            onClick={handleExportClip}
            className="h-[26px] px-2 bg-[#3b434d] hover:bg-[#009944] rounded-[2px] flex items-center gap-1 text-[10.5px] cursor-pointer"
          >
            <Scissors className="w-3 h-3" /> Recorte
          </button>
          <button
            type="button"
            onClick={() => handleSnapshot(selectedSlot, null)}
            className="h-[26px] w-[26px] bg-[#3b434d] hover:bg-[#4b5563] rounded-[2px] flex items-center justify-center cursor-pointer"
            title="Snapshot PNG"
          >
            <Camera className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className="h-[26px] w-[26px] bg-[#3b434d] hover:bg-[#4b5563] rounded-[2px] flex items-center justify-center cursor-pointer"
          >
            {muted ? <VolumeX className="w-3.5 h-3.5 text-[#f87171]" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
          <div className="flex bg-[#1b1f24] border border-[#49525e] rounded-[2px] overflow-hidden">
            {([1, 4, 9, 16] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setSplit(s);
                  setMaximizedSlot(null);
                }}
                className={`h-[24px] px-1.5 text-[10px] font-mono cursor-pointer ${
                  split === s ? 'bg-[#009944] text-white' : 'text-[#cbd5e1] hover:bg-white/10'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Exact Classic Light-Gray Bottom Toolbar matching Screenshot 1 */}
      <div className="h-[36px] shrink-0 bg-[#d5d8db] border-t border-[#adb3b8] px-2 flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowWizard(true)}
            className="h-[26px] px-3 bg-[#f3f4f5] hover:bg-white border border-[#b0b6bc] rounded-[2px] text-[11px] font-medium text-[#1f2428] flex items-center gap-1.5 cursor-pointer"
          >
            <Search className="w-3.5 h-3.5 text-[#374151]" />
            <span>Nova pesquisa</span>
          </button>
          <button
            type="button"
            onClick={handleExportClip}
            className="h-[26px] px-3 bg-[#f3f4f5] hover:bg-white border border-[#b0b6bc] rounded-[2px] text-[11px] font-medium text-[#1f2428] flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5 text-[#374151]" />
            <span>Fazer backup de mídia</span>
          </button>
          <button
            type="button"
            onClick={() => setShowWizard(true)}
            className="h-[26px] px-3 bg-[#f3f4f5] hover:bg-white border border-[#b0b6bc] rounded-[2px] text-[11px] font-medium text-[#1f2428] flex items-center gap-1.5 cursor-pointer"
          >
            <Search className="w-3.5 h-3.5 text-[#374151]" />
            <span>Busca avançada</span>
          </button>
        </div>

        {/* Toggle Pills matching Screenshot 1: Todos, Regular, Alarme, DM, IVS, POS */}
        <div className="flex items-center gap-3 shrink-0 text-[11px] font-medium text-[#1f2428]">
          <button type="button" onClick={toggleAllTypes} className="flex items-center gap-1.5 cursor-pointer">
            <span>Todos</span>
            <span
              className={`w-[32px] h-[16px] rounded-full p-[2px] flex items-center transition-colors ${
                allTypesEnabled ? 'bg-[#111827] justify-end' : 'bg-[#9ca3af] justify-start'
              }`}
            >
              <span className="w-[12px] h-[12px] rounded-full bg-white flex items-center justify-center">
                {allTypesEnabled && <Check className="w-2.5 h-2.5 text-[#111827]" strokeWidth={3} />}
              </span>
            </span>
          </button>

          {(
            [
              ['regular', 'Regular', '#16a34a'],
              ['alarm', 'Alarme', '#dc2626'],
              ['motion', 'DM', '#eab308'],
              ['smart', 'IVS', '#ea580c'],
              ['pos', 'POS', '#6366f1'],
            ] as const
          ).map(([key, label, color]) => {
            const on = enabledTypes[key];
            return (
              <button
                key={key}
                type="button"
                onClick={() => setEnabledTypes((p) => ({ ...p, [key]: !p[key] }))}
                className="flex items-center gap-1.5 cursor-pointer"
              >
                <span>{label}</span>
                <span
                  className="w-[32px] h-[16px] rounded-full p-[2px] flex items-center transition-colors"
                  style={{
                    backgroundColor: on ? color : '#9ca3af',
                    justifyContent: on ? 'flex-end' : 'flex-start',
                  }}
                >
                  <span className="w-[12px] h-[12px] rounded-full bg-white flex items-center justify-center">
                    {on && <Check className="w-2.5 h-2.5" style={{ color }} strokeWidth={3} />}
                  </span>
                </span>
              </button>
            );
          })}

          <div className="flex items-center gap-0.5 ml-2 pl-2 border-l border-[#b4b9be]">
            <button
              type="button"
              onClick={() => {
                const idx = ZOOM_OPTIONS.findIndex((z) => z.hours === zoomHours);
                setZoomHours(ZOOM_OPTIONS[Math.max(0, (idx < 0 ? 0 : idx) - 1)].hours);
              }}
              className="p-0.5 hover:bg-black/10 rounded cursor-pointer"
              title="Afastar linha do tempo"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                const idx = ZOOM_OPTIONS.findIndex((z) => z.hours === zoomHours);
                setZoomHours(ZOOM_OPTIONS[Math.min(ZOOM_OPTIONS.length - 1, (idx < 0 ? 0 : idx) + 1)].hours);
              }}
              className="p-0.5 hover:bg-black/10 rounded cursor-pointer"
              title="Aproximar linha do tempo"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={() => setCurrentTimeSec((t) => Math.max(0, t - 60))} className="p-0.5 hover:bg-black/10 rounded cursor-pointer"><ChevronLeft className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => setCurrentTimeSec((t) => Math.min(86399, t + 60))} className="p-0.5 hover:bg-black/10 rounded cursor-pointer"><ChevronRight className="w-3.5 h-3.5" /></button>
          </div>
        </div>
      </div>

      {/* Honest banner when older .EXE build lacks recordings index, calendar, or v1.3.9 speed proxy */}
      {isDesktop && (needsExeForIndex || needsExeForSpeed) && (
        <div className="shrink-0 px-3 py-1 bg-[#78350f] text-[#fef3c7] border-t border-[#92400e] text-[10.5px] font-medium flex items-center justify-between gap-2">
          <span>
            {needsExeForSpeed
              ? <>Para acelerar gravações em <strong>2x–16x reais</strong>, baixe e gere o novo <strong>.EXE v1.3.9</strong> (pacote completo 8,4 MB).</>
              : <>Para ler as <strong>barras amarelas reais de DM</strong>, os <strong>dias verdes do HD</strong> e a <strong>velocidade contínua (2x–16x)</strong>, gere o novo <strong>.EXE v1.3.9</strong> (pacote completo 8,4 MB).</>}
          </span>
        </div>
      )}

      {/* High-DPI 24h Canvas Timeline */}
      <Timeline24h
        currentTimeSec={currentTimeSec}
        segmentsByChannel={segmentsByChannel}
        enabledTypes={enabledTypes}
        zoomHours={zoomHours}
        onZoomChange={setZoomHours}
        onSeek={(sec, isScrubbing) => {
          setCurrentTimeSec(sec);
          if (isScrubbing) return;
          if (isDesktop) {
            const activeCh = slots[selectedSlot];
            if (activeCh && !slotVideoOverrides[selectedSlot]) {
              delete attemptedPlaybackRef.current[selectedSlot];
              setSlotPlaybackStreams((p) => {
                const c = { ...p };
                delete c[selectedSlot];
                return c;
              });
              if (isPlaying) {
                attemptedPlaybackRef.current[selectedSlot] = `${activeCh}_${selectedDate}`;
                startRealPlaybackForSlot(selectedSlot, activeCh, sec, true, speed);
              }
            }
          }
        }}
        markInSec={markInSec}
        markOutSec={markOutSec}
      />

      {/* Exact 3-Step Buscar Gravação Modal matching Screenshot 1 */}
      {showWizard && (
        <div className="absolute inset-0 z-40 bg-black/25 flex items-center justify-center p-4">
          <div className="w-full max-w-[660px] bg-[#d4d6d8] border border-[#7c848d] rounded-[4px] shadow-2xl overflow-visible text-[#20262b]">
            {/* Modal Title Bar */}
            <div className="h-[30px] bg-[#3f444a] border-b-[2px] border-[#009944] rounded-t-[3px] px-3 flex items-center justify-between text-white">
              <div className="w-4" />
              <span className="text-[12px] font-semibold">Buscar Gravação</span>
              <button
                type="button"
                onClick={() => setShowWizard(false)}
                className="text-white/75 hover:text-white cursor-pointer"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 3 Steps Columns */}
            <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#b4b8bc] px-4 py-5 bg-[#d4d6d8]">
              {/* Passo 01 */}
              <div className="flex flex-col items-center px-3 pb-4 md:pb-0">
                <div className="w-[74px] h-[74px] rounded-full border-[5px] border-[#eef0f2] flex flex-col items-center justify-center text-white bg-[#cfd2d5] mb-2">
                  <span className="text-[10px] font-semibold leading-none text-[#f4f6f8]">Passo</span>
                  <span className="text-[24px] font-bold leading-none mt-0.5">01</span>
                </div>
                <div className="text-[12.5px] font-semibold text-[#3f464d] mb-3 text-center">
                  Canais Desejados
                </div>
                <div className="w-full flex items-center bg-[#636b72] h-[24px] mb-1">
                  <input
                    type="text"
                    value={wizardSearch}
                    onChange={(e) => setWizardSearch(e.target.value)}
                    placeholder="Buscar"
                    className="flex-1 min-w-0 bg-transparent px-2 text-[11px] text-white placeholder:text-white/75 focus:outline-none"
                  />
                  <Search className="w-3.5 h-3.5 text-white mr-1.5" />
                </div>
                <div className="w-full h-[210px] overflow-y-auto vms-scroll bg-white border border-[#9fa6ad] p-1.5 text-[11px]">
                  <div className="flex items-center gap-1.5 font-semibold text-[#22272c] mb-1">
                    <span className="w-3 h-3 border border-[#6b7280] inline-block bg-white" />
                    <span>Grupo Padrão</span>
                  </div>
                  {filteredWizardDevices.length === 0 ? (
                    <div className="p-3 text-center text-[10.5px] text-[#6b7280]">
                      Nenhum dispositivo cadastrado ainda. Adicione um DVR/NVR na aba Dispositivos.
                    </div>
                  ) : (
                    filteredWizardDevices.map((dev) => {
                      const isExp = !!wizardExpandedDevs[dev.id];
                      const allChecked =
                        dev.channels.length > 0 &&
                        dev.channels.every((c) => wizardSelectedIds.includes(c.id));
                      return (
                        <div key={dev.id} className="pl-2">
                          <div className="flex items-center gap-1 py-[2px]">
                            <button
                              type="button"
                              onClick={() => setWizardExpandedDevs((p) => ({ ...p, [dev.id]: !p[dev.id] }))}
                              className="w-3 text-[#4b5563] cursor-pointer"
                            >
                              {isExp ? '−' : '+'}
                            </button>
                            <input
                              type="checkbox"
                              checked={allChecked}
                              onChange={() => toggleWizardDeviceAll(dev)}
                              className="accent-[#009944]"
                            />
                            <Server className="w-3 h-3 text-[#6b7280] shrink-0" />
                            <span className="truncate">{dev.name}</span>
                          </div>
                          {isExp && (
                            <div className="pl-5">
                              {dev.channels.map((ch) => (
                                <label key={ch.id} className="flex items-center gap-1.5 py-[1.5px] cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={wizardSelectedIds.includes(ch.id)}
                                    onChange={() => toggleWizardChannel(ch.id)}
                                    className="accent-[#009944]"
                                  />
                                  <span className="truncate">{ch.name}</span>
                                </label>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Passo 02 */}
              <div className="flex flex-col items-center px-3 py-4 md:py-0">
                <div className="w-[74px] h-[74px] rounded-full border-[5px] border-[#eef0f2] flex flex-col items-center justify-center text-white bg-[#cfd2d5] mb-2">
                  <span className="text-[10px] font-semibold leading-none text-[#f4f6f8]">Passo</span>
                  <span className="text-[24px] font-bold leading-none mt-0.5">02</span>
                </div>
                <div className="text-[12.5px] font-semibold text-[#3f464d] mb-3 text-center">
                  Definir origem, data e hora desejada
                </div>
                <div className="w-full space-y-3 text-[11px]">
                  <div className="space-y-1">
                    <div className="font-semibold text-[#3f464d]">Origem da gravação</div>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="rec-origin"
                        checked
                        readOnly
                        className="accent-[#1f2937]"
                      />
                      <span>Dispositivo</span>
                    </label>
                  </div>

                  <div className="flex flex-col gap-1">
                    <span className="font-semibold text-[#3f464d]">Horário de início</span>
                    <DvrCalendarPicker
                      value={wizardStartDate}
                      onChange={setWizardStartDate}
                      recordedDays={recordedDays}
                      loadingDays={loadingCalendarDays}
                      statusNotice={calendarNotice}
                      onMonthChange={loadCalendarMonthDays}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="font-semibold text-[#3f464d]">Horário final</span>
                    <DvrCalendarPicker
                      value={wizardEndDate}
                      onChange={setWizardEndDate}
                      recordedDays={recordedDays}
                      loadingDays={loadingCalendarDays}
                      statusNotice={calendarNotice}
                      onMonthChange={loadCalendarMonthDays}
                    />
                  </div>
                </div>
              </div>

              {/* Passo 03 */}
              <div className="flex flex-col items-center px-3 pt-4 md:pt-0">
                <div className="w-[74px] h-[74px] rounded-full border-[5px] border-[#eef0f2] flex flex-col items-center justify-center text-white bg-[#cfd2d5] mb-2">
                  <span className="text-[10px] font-semibold leading-none text-[#f4f6f8]">Passo</span>
                  <span className="text-[24px] font-bold leading-none mt-0.5">03</span>
                </div>
                <div className="text-[12.5px] font-semibold text-[#3f464d] mb-3 text-center">
                  Definir tipo de gravação e qualidade de imagem
                </div>

                <div className="w-full space-y-3 text-[11px]">
                  <div className="space-y-1">
                    <div className="font-semibold text-[#3f464d]">Tipo de gravação</div>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input type="checkbox" checked={allTypesEnabled} onChange={toggleAllTypes} className="accent-[#009944]" />
                      <span className="w-2.5 h-2.5 rounded-full bg-black inline-block" />
                      <span>Todos</span>
                    </label>
                    {(
                      [
                        ['regular', 'Regular', '#16a34a'],
                        ['alarm', 'Alarme', '#dc2626'],
                        ['motion', 'Detecção de movimento', '#eab308'],
                        ['smart', 'Inteligências de vídeo', '#ea580c'],
                        ['pos', 'POS', '#6366f1'],
                      ] as const
                    ).map(([key, label, color]) => (
                      <label key={key} className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={enabledTypes[key]}
                          onChange={() => setEnabledTypes((p) => ({ ...p, [key]: !p[key] }))}
                          className="accent-[#009944]"
                        />
                        <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ backgroundColor: color }} />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>

                  <div className="space-y-1">
                    <div className="font-semibold text-[#3f464d]">Tipo de Stream</div>
                    {(
                      [
                        ['both', 'Ambos Streams'],
                        ['main', 'Stream Principal'],
                        ['extra', 'Stream Extra'],
                      ] as const
                    ).map(([val, label]) => (
                      <label key={val} className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="radio"
                          name="stream-type"
                          checked={wizardStream === val}
                          onChange={() => setWizardStream(val)}
                          className="accent-[#1f2937]"
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Footer buttons */}
            <div className="px-4 py-2.5 bg-[#cfd2d5] border-t border-[#b4b8bc] flex justify-end gap-2">
              <button
                type="button"
                onClick={handleWizardSubmit}
                className="px-5 py-1.5 bg-[#f4f5f6] hover:bg-white border border-[#9fa6ad] text-[11.5px] font-medium rounded-[2px] cursor-pointer"
              >
                Buscar
              </button>
              <button
                type="button"
                onClick={() => setShowWizard(false)}
                className="px-4 py-1.5 bg-[#e6e8ea] hover:bg-white border border-[#9fa6ad] text-[11.5px] font-medium rounded-[2px] cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
