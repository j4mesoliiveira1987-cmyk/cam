import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bell,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  FolderPlus,
  Grid,
  Minus,
  Play,
  Plus,
  RotateCcw,
  Search,
  Server,
  Square,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import {
  AlarmEvent,
  Channel,
  Device,
  DeviceGroup,
  FavoriteLayout,
  GridSplit,
  PtzTransform,
  SystemSettings,
} from '../types/vms';
import { findChannelById } from '../data/seedData';
import { captureChannelSnapshot, downloadDataUrl, getLocalNowSec, getLocalTodayIso } from '../utils/formatters';
import {
  DesktopGatewayStatus,
  getDesktopBridge,
  getGo2RtcStreamName,
} from '../utils/desktopBridge';
import { CameraFeedTile } from './CameraFeedTile';

interface LiveViewTabProps {
  devices: Device[];
  groups: DeviceGroup[];
  setGroups: React.Dispatch<React.SetStateAction<DeviceGroup[]>>;
  liveSlots: (string | null)[];
  setLiveSlots: React.Dispatch<React.SetStateAction<(string | null)[]>>;
  split: GridSplit;
  setSplit: (s: GridSplit) => void;
  favorites: FavoriteLayout[];
  onSaveFavorite: (name: string, mode: 'view' | 'tour', split: GridSplit, slots: (string | null)[]) => void;
  settings: SystemSettings;
  sidebarVisible: boolean;
  alarms: AlarmEvent[];
  onOpenPlayback: (channelId: string, timeSec?: number, date?: string) => void;
  onOpenAlarms?: () => void;
  onOpenUpdates?: () => void;
  onAddSnapshotMedia: (title: string, channelName: string, dataUrl: string) => void;
  onDeleteDevice?: (device: Device) => void;
  onNotify: (msg: string) => void;
  onActiveTileCountChange?: (count: number) => void;
  isTabActive?: boolean;
}

const SPLIT_OPTIONS: GridSplit[] = [1, 4, 6, 8, 9, 16, 25, 36, 49, 64];

export const LiveViewTab: React.FC<LiveViewTabProps> = ({
  devices,
  groups,
  setGroups,
  liveSlots,
  setLiveSlots,
  split,
  setSplit,
  favorites,
  onSaveFavorite,
  settings,
  sidebarVisible,
  alarms,
  onOpenPlayback,
  onOpenAlarms,
  onOpenUpdates,
  onAddSnapshotMedia,
  onDeleteDevice,
  onNotify,
  onActiveTileCountChange,
  isTabActive = true,
}) => {
  const desktopBridge = useMemo(() => getDesktopBridge(), []);
  const isDesktop = Boolean(desktopBridge);
  const [gateway, setGateway] = useState<DesktopGatewayStatus | null>(null);
  const [startingGateway, setStartingGateway] = useState(false);
  const [snapshotMap, setSnapshotMap] = useState<Record<string, string>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('dev-adm-novo');
  const [expandedDeviceIds, setExpandedDeviceIds] = useState<Record<string, boolean>>({});
  const [selectedSlot, setSelectedSlot] = useState<number>(0);
  const [maximizedSlot, setMaximizedSlot] = useState<number | null>(null);
  const [favMode, setFavMode] = useState<'view' | 'tour'>('view');
  const [favIndex, setFavIndex] = useState<number>(0);
  const [tourRunning, setTourRunning] = useState(false);
  const [openOutputs, setOpenOutputs] = useState(false);
  const [openPtz, setOpenPtz] = useState(false);
  const [openFavs, setOpenFavs] = useState(true);
  const [showEventsDrawer, setShowEventsDrawer] = useState(false);
  const [ptzMap, setPtzMap] = useState<Record<string, PtzTransform>>({});
  const [ptzSpeed, setPtzSpeed] = useState(5);
  const [outputsState, setOutputsState] = useState<Record<string, boolean>>({
    'Saída 01 - Sirene Portaria': false,
    'Saída 02 - Iluminação Pátio': true,
    'Saída 03 - Cancela Doca': false,
  });
  const [newGroupModal, setNewGroupModal] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');

  useEffect(() => {
    const visibleSlots = liveSlots.slice(0, maximizedSlot !== null ? 1 : split).filter(Boolean).length;
    onActiveTileCountChange?.(visibleSlots);
  }, [liveSlots, split, maximizedSlot, onActiveTileCountChange]);

  // Sync DVRs to local go2rtc gateway when running inside Windows Desktop (.EXE)
  useEffect(() => {
    if (!desktopBridge) return;
    let cancelled = false;
    (async () => {
      try {
        const status = await desktopBridge.getGatewayStatus();
        if (!cancelled) setGateway(status);
        if (status.running && devices.length > 0) {
          await desktopBridge.syncGatewayStreams(devices);
        }
      } catch {
        // ignore if unavailable
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [desktopBridge, devices]);

  // Fast concurrent HTTP Digest snapshot fallback (used ONLY when go2rtc is unavailable)
  useEffect(() => {
    if (!isTabActive || !desktopBridge || gateway?.running || devices.length === 0) return;
    const visibleCount = maximizedSlot !== null ? 1 : split;
    const activeEntries = liveSlots
      .slice(0, visibleCount)
      .map((chId) => findChannelById(devices, chId))
      .filter((e): e is NonNullable<typeof e> => Boolean(e && e.device.connectionMode !== 'cloud'));

    if (activeEntries.length === 0) return;
    let stopped = false;
    let inFlight = false;
    const backoffUntil = new Map<string, number>();
    const failCount = new Map<string, number>();

    const fetchOne = async (entry: (typeof activeEntries)[number]) => {
      if (stopped) return;
      const chId = entry.channel.id;
      try {
        const res = await desktopBridge.fetchSnapshot({
          ip: entry.device.connectionMode === 'alt_ip' && entry.device.altIp ? entry.device.altIp : entry.device.ip,
          webPort: entry.device.webPort || 80,
          username: entry.device.username || 'admin',
          password: entry.device.password || '',
          channel: entry.channel.number,
        });
        if (stopped) return;
        if (res.ok && res.dataUrl) {
          failCount.set(chId, 0);
          backoffUntil.delete(chId);
          setSnapshotMap((prev) =>
            prev[chId] === res.dataUrl ? prev : { ...prev, [chId]: res.dataUrl! }
          );
        } else {
          const nextFails = (failCount.get(chId) || 0) + 1;
          failCount.set(chId, nextFails);
          // Backoff offline/empty channels (e.g., CAM11-CAM16) so active cameras stay fluid!
          backoffUntil.set(chId, Date.now() + Math.min(20000, 3500 * nextFails));
        }
      } catch {
        const nextFails = (failCount.get(chId) || 0) + 1;
        failCount.set(chId, nextFails);
        backoffUntil.set(chId, Date.now() + Math.min(20000, 3500 * nextFails));
      }
    };

    const pollOnce = async () => {
      if (stopped || inFlight) return;
      inFlight = true;
      try {
        const now = Date.now();
        const ready = activeEntries
          .slice(0, 25)
          .filter((entry) => (backoffUntil.get(entry.channel.id) || 0) <= now);
        let cursor = 0;
        const workerCount = Math.min(4, ready.length);
        await Promise.all(
          Array.from({ length: workerCount }, async () => {
            while (!stopped && cursor < ready.length) {
              const target = ready[cursor++];
              if (target) await fetchOne(target);
            }
          })
        );
      } finally {
        inFlight = false;
      }
    };

    pollOnce();
    const timer = window.setInterval(pollOnce, 550);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [isTabActive, desktopBridge, gateway?.running, devices, liveSlots, split, maximizedSlot]);

  const handleStartGateway = async () => {
    if (!desktopBridge || startingGateway) return;
    setStartingGateway(true);
    try {
      const shouldInstall = !gateway?.exeFound && typeof desktopBridge.installGateway === 'function';
      if (shouldInstall) {
        onNotify('Baixando motor go2rtc oficial para vídeo em tempo real...');
      }
      const res = shouldInstall
        ? await desktopBridge.installGateway!(devices)
        : await desktopBridge.startGateway(devices);
      const nextStatus = await desktopBridge.getGatewayStatus();
      setGateway(nextStatus);
      if (nextStatus.running) {
        onNotify('Vídeo em tempo real ativado! Conectando câmeras via RTSP/MSE...');
      } else {
        onNotify(res.message || 'Baixe o MVideo-Security-Completo.zip atualizado para ativar o go2rtc automático.');
      }
    } finally {
      setStartingGateway(false);
    }
  };

  const filteredFavorites = useMemo(
    () => favorites.filter((f) => f.mode === favMode),
    [favorites, favMode]
  );

  const currentFavorite = filteredFavorites[favIndex % Math.max(1, filteredFavorites.length)] || null;

  // Tour cycling timer
  useEffect(() => {
    if (!tourRunning || favMode !== 'tour' || !currentFavorite) return;
    const intervalMs = (currentFavorite.tourIntervalSec || 6) * 1000;
    const pool = currentFavorite.slots.filter(Boolean) as string[];
    if (pool.length === 0) return;

    let offset = 0;
    const timer = window.setInterval(() => {
      offset = (offset + split) % pool.length;
      const next: (string | null)[] = Array.from({ length: 64 }, (_, i) => {
        if (i < split) {
          return pool[(offset + i) % pool.length] ?? null;
        }
        return liveSlots[i] ?? null;
      });
      setLiveSlots(next);
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [tourRunning, favMode, currentFavorite, split, setLiveSlots, liveSlots]);

  const filteredDevices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return devices;
    return devices.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.ip.toLowerCase().includes(q) ||
        d.channels.some((c) => c.name.toLowerCase().includes(q))
    );
  }, [devices, searchQuery]);

  const selectedChannelEntry = useMemo(
    () => findChannelById(devices, liveSlots[selectedSlot] ?? null),
    [devices, liveSlots, selectedSlot]
  );

  const applyFavorite = useCallback(
    (fav: FavoriteLayout) => {
      setSplit(fav.split);
      setMaximizedSlot(null);
      const padded = Array.from({ length: 64 }, (_, i) => fav.slots[i] ?? null);
      setLiveSlots(padded);
      onNotify(`Favorito carregado: ${fav.name}`);
    },
    [setSplit, setLiveSlots, onNotify]
  );

  const handleCycleFavorite = (dir: -1 | 1) => {
    if (filteredFavorites.length === 0) return;
    const nextIdx = (favIndex + dir + filteredFavorites.length) % filteredFavorites.length;
    setFavIndex(nextIdx);
    applyFavorite(filteredFavorites[nextIdx]);
  };

  const handleSaveCurrentLayout = () => {
    const name = `${favMode === 'tour' ? 'Tour' : 'Mosaico'} ${split} cams (${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })})`;
    onSaveFavorite(name, favMode, split, liveSlots.slice(0, Math.max(split, 16)));
  };

  const handleDeviceDoubleClick = (device: Device) => {
    // Load device's channels into grid starting from selectedSlot or slot 0
    const next = [...liveSlots];
    const targetSplit: GridSplit =
      device.channels.length > 16
        ? 25
        : device.channels.length > 9
        ? 16
        : device.channels.length > 4
        ? 9
        : split;
    if (device.channels.length > split) {
      setSplit(targetSplit);
    }
    device.channels.forEach((ch, idx) => {
      if (idx < 64) next[idx] = ch.id;
    });
    for (let i = device.channels.length; i < Math.min(next.length, targetSplit); i++) {
      next[i] = null;
    }
    setLiveSlots(next);
    setMaximizedSlot(null);
    setSelectedSlot(0);
    onNotify(`${device.name} aberto (${device.channels.length} canais)`);
  };

  const handleChannelDoubleClick = (channel: Channel) => {
    const next = [...liveSlots];
    next[selectedSlot] = channel.id;
    setLiveSlots(next);
    setSelectedSlot((prev) => (prev + 1) % split);
  };

  const handleSelectSlot = useCallback((idx: number) => {
    setSelectedSlot(idx);
  }, []);

  const handleDoubleClickSlot = useCallback((idx: number) => {
    setMaximizedSlot((prev) => (prev === idx ? null : idx));
  }, []);

  const handleCloseSlot = useCallback(
    (idx: number) => {
      setLiveSlots((prev) => {
        const copy = [...prev];
        copy[idx] = null;
        return copy;
      });
      if (maximizedSlot === idx) setMaximizedSlot(null);
    },
    [setLiveSlots, maximizedSlot]
  );

  const handleDropChannel = useCallback(
    (slotIdx: number, channelId: string) => {
      setLiveSlots((prev) => {
        const copy = [...prev];
        copy[slotIdx] = channelId;
        return copy;
      });
      setSelectedSlot(slotIdx);
    },
    [setLiveSlots]
  );

  const handleSnapshot = useCallback(
    async (slotIdx: number, videoEl: HTMLVideoElement | null) => {
      const entry = findChannelById(devices, liveSlots[slotIdx] ?? null);
      if (!entry) return;
      const now = new Date();
      const ts = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()} ${now.toLocaleTimeString('pt-BR', { hour12: false })}`;
      const res = await captureChannelSnapshot({
        cameraName: `${entry.device.name} · ${entry.channel.osdName}`,
        timestampText: ts,
        imageUrl: entry.channel.imageUrl,
        imageFilter: entry.channel.imageFilter,
        videoEl,
      });
      if (res) {
        downloadDataUrl(res.dataUrl, res.filename);
        onAddSnapshotMedia(`Snapshot ${entry.channel.osdName}`, `${entry.device.name} · ${entry.channel.osdName}`, res.dataUrl);
        onNotify(`Snapshot salvo: ${entry.channel.osdName}`);
      }
    },
    [devices, liveSlots, onAddSnapshotMedia, onNotify]
  );

  const handleInstantReplay = useCallback(
    (channel: Channel) => {
      const today = getLocalTodayIso();
      const targetSec = Math.max(0, getLocalNowSec() - 600);
      onOpenPlayback(channel.id, targetSec, today);
    },
    [onOpenPlayback]
  );

  const adjustPtz = (dx: number, dy: number, dz: number) => {
    const chId = liveSlots[selectedSlot];
    if (!chId) {
      onNotify('Selecione uma câmera ativa para controlar o PTZ.');
      return;
    }
    const step = ptzSpeed * 1.4;
    setPtzMap((prev) => {
      const cur = prev[chId] || { zoom: 1, panX: 0, panY: 0 };
      const nextZoom = Math.max(1, Math.min(3.5, cur.zoom + dz * 0.25));
      const maxPan = (nextZoom - 1) * 32;
      return {
        ...prev,
        [chId]: {
          zoom: Number(nextZoom.toFixed(2)),
          panX: Math.max(-maxPan, Math.min(maxPan, cur.panX + dx * step)),
          panY: Math.max(-maxPan, Math.min(maxPan, cur.panY + dy * step)),
        },
      };
    });
  };

  const resetPtz = () => {
    const chId = liveSlots[selectedSlot];
    if (!chId) return;
    setPtzMap((prev) => ({ ...prev, [chId]: { zoom: 1, panX: 0, panY: 0 } }));
  };

  const handleCreateGroup = () => {
    const trimmed = newGroupName.trim();
    if (!trimmed) return;
    setGroups((prev) => [...prev, { id: `grp-${Date.now()}`, name: trimmed, expanded: true }]);
    setNewGroupName('');
    setNewGroupModal(false);
    onNotify(`Grupo "${trimmed}" criado.`);
  };

  const getGridClass = (s: GridSplit): string => {
    if (maximizedSlot !== null) return 'grid-cols-1 grid-rows-1';
    switch (s) {
      case 1:
        return 'grid-cols-1 grid-rows-1';
      case 4:
        return 'grid-cols-2 grid-rows-2';
      case 6:
        return 'grid-cols-3 grid-rows-3';
      case 8:
        return 'grid-cols-4 grid-rows-4';
      case 9:
        return 'grid-cols-3 grid-rows-3';
      case 16:
        return 'grid-cols-4 grid-rows-4';
      case 25:
        return 'grid-cols-5 grid-rows-5';
      case 36:
        return 'grid-cols-6 grid-rows-6';
      case 49:
        return 'grid-cols-7 grid-rows-7';
      case 64:
        return 'grid-cols-8 grid-rows-8';
    }
  };

  const indices = useMemo(() => {
    return Array.from({ length: split }, (_, i) => i);
  }, [split]);

  return (
    <div className="flex h-full w-full overflow-hidden bg-[#4d5661]">
      {/* Left Sidebar — exact light-gray classic SIM Next look */}
      {sidebarVisible && (
        <aside className="w-[214px] shrink-0 bg-[#dcdedf] border-r border-[#aeb3b8] flex flex-col h-full overflow-hidden text-[#1f2428]">
          {/* Dispositivos Header */}
          <div className="px-2.5 py-1.5 bg-[#d0d3d5] border-b border-[#b7bcc0] flex items-center justify-between shrink-0">
            <span className="text-[12px] font-bold text-[#1d2226]">Dispositivos</span>
            <span className="text-[10px] font-mono tabular-nums text-[#525a61]">{devices.length}</span>
          </div>

          {/* Search box matching screenshot */}
          <div className="p-1.5 bg-[#e6e8e9] border-b border-[#c5c9cd] shrink-0">
            <div className="flex items-center bg-[#686e73] rounded-[1px] overflow-hidden h-[24px]">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar"
                className="flex-1 min-w-0 bg-transparent px-2 text-[11px] text-white placeholder:text-white/75 focus:outline-none"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="px-1.5 text-white/80 hover:text-white cursor-pointer"
                  aria-label="Limpar busca"
                >
                  <X className="w-3 h-3" />
                </button>
              ) : (
                <Search className="w-3.5 h-3.5 text-white/90 mr-1.5 shrink-0" />
              )}
            </div>
          </div>

          {/* Device Tree */}
          <div className="flex-1 min-h-0 overflow-y-auto vms-scroll bg-[#f7f8f8] border-b border-[#b9bec2] py-1">
            {groups.map((grp) => {
              const grpDevices = filteredDevices.filter((d) => d.groupId === grp.id);
              return (
                <div key={grp.id}>
                  <button
                    type="button"
                    onClick={() =>
                      setGroups((prev) =>
                        prev.map((g) => (g.id === grp.id ? { ...g, expanded: !g.expanded } : g))
                      )
                    }
                    className="w-full flex items-center gap-1 px-1.5 py-[3px] text-left text-[11px] font-medium text-[#20262b] hover:bg-[#e7eaed] cursor-pointer"
                  >
                    {grp.expanded ? (
                      <ChevronDown className="w-3 h-3 text-[#5c646c] shrink-0" />
                    ) : (
                      <ChevronRight className="w-3 h-3 text-[#5c646c] shrink-0" />
                    )}
                    <span className="truncate">{grp.name}</span>
                  </button>

                  {grp.expanded && (
                    <div className="pl-2">
                      {grpDevices.map((dev) => {
                        const isSelected = dev.id === selectedDeviceId;
                        const isExpanded = !!expandedDeviceIds[dev.id];
                        return (
                          <div key={dev.id}>
                            <div
                              onClick={() => setSelectedDeviceId(dev.id)}
                              onDoubleClick={() => handleDeviceDoubleClick(dev)}
                              draggable
                              onDragStart={(e) => {
                                if (dev.channels[0]) {
                                  e.dataTransfer.setData('text/channel-id', dev.channels[0].id);
                                }
                              }}
                              title={`${dev.name} (${dev.ip}) · Duplo clique para abrir todos os canais`}
                              className={`flex items-center gap-1 px-1.5 py-[2.5px] text-[11px] cursor-pointer select-none ${
                                isSelected
                                  ? 'bg-[#0078d7] text-white'
                                  : 'text-[#24292e] hover:bg-[#e3eef8]'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setExpandedDeviceIds((prev) => ({ ...prev, [dev.id]: !prev[dev.id] }));
                                }}
                                className="shrink-0 opacity-75 hover:opacity-100"
                                aria-label="Expandir canais"
                              >
                                {isExpanded ? (
                                  <ChevronDown className="w-2.5 h-2.5" />
                                ) : (
                                  <ChevronRight className="w-2.5 h-2.5" />
                                )}
                              </button>
                              <Server
                                className={`w-3 h-3 shrink-0 ${
                                  isSelected ? 'text-white' : 'text-[#5b646c]'
                                }`}
                              />
                              <span className="truncate font-normal flex-1 min-w-0">{dev.name}</span>
                              {onDeleteDevice && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onDeleteDevice(dev);
                                  }}
                                  onDoubleClick={(e) => e.stopPropagation()}
                                  title={`Excluir ${dev.name} (exige senha)`}
                                  aria-label={`Excluir ${dev.name}`}
                                  className={`shrink-0 p-0.5 rounded-[2px] cursor-pointer transition-opacity ${
                                    isSelected
                                      ? 'text-white/90 hover:text-white hover:bg-white/20 opacity-100'
                                      : 'text-[#b91c1c] hover:bg-red-100 opacity-70 hover:opacity-100'
                                  }`}
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>

                            {isExpanded && (
                              <div className="pl-5">
                                {dev.channels.map((ch) => (
                                  <div
                                    key={ch.id}
                                    draggable
                                    onDragStart={(e) => e.dataTransfer.setData('text/channel-id', ch.id)}
                                    onDoubleClick={() => handleChannelDoubleClick(ch)}
                                    className="flex items-center gap-1.5 px-1.5 py-[2px] text-[10.5px] text-[#353d44] hover:bg-[#dcebfa] cursor-pointer truncate"
                                    title="Arraste para a grade ou dê duplo clique"
                                  >
                                    <Video
                                      className={`w-3 h-3 shrink-0 ${
                                        ch.status === 'online'
                                          ? 'text-[#008f3d]'
                                          : ch.status === 'searching'
                                          ? 'text-[#b45309]'
                                          : 'text-[#6b7280]'
                                      }`}
                                    />
                                    <span className="truncate">{ch.name}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                      {grpDevices.length === 0 && (
                        <div className="px-4 py-2 text-[10px] text-[#6b7280]">Nenhum dispositivo</div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {/* + Novo Grupo button */}
            <button
              type="button"
              onClick={() => setNewGroupModal(true)}
              className="w-full flex items-center gap-1.5 px-2 py-1 mt-1 text-[11px] text-[#2a3137] hover:bg-[#e5e8eb] cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5 text-[#4b5563]" />
              <span>Novo Grupo</span>
            </button>
          </div>

          {/* Favoritos Panel */}
          <div className="border-b border-[#adb2b7] bg-[#e2e4e6] shrink-0">
            <button
              type="button"
              onClick={() => setOpenFavs((v) => !v)}
              className="w-full px-2.5 py-1 flex items-center justify-between bg-[#d0d3d5] hover:bg-[#c6cacd] text-[11px] font-bold text-[#1f2428] cursor-pointer"
            >
              <span>Favoritos</span>
              {openFavs ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            {openFavs && (
              <div className="p-1.5 flex flex-col gap-1.5">
                <div className="grid grid-cols-2 rounded-[2px] overflow-hidden border border-[#b4b9be]">
                  <button
                    type="button"
                    onClick={() => {
                      setFavMode('view');
                      setTourRunning(false);
                      setFavIndex(0);
                    }}
                    className={`py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                      favMode === 'view'
                        ? 'bg-[#469835] text-white'
                        : 'bg-[#e6e8ea] text-[#3a4148] hover:bg-[#d8dcdf]'
                    }`}
                  >
                    Visualização
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFavMode('tour');
                      setFavIndex(0);
                    }}
                    className={`py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                      favMode === 'tour'
                        ? 'bg-[#469835] text-white'
                        : 'bg-[#e6e8ea] text-[#3a4148] hover:bg-[#d8dcdf]'
                    }`}
                  >
                    Tour
                  </button>
                </div>

                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={handleSaveCurrentLayout}
                    className="flex-1 py-1 bg-[#f4f5f6] hover:bg-white border border-[#b7bcc1] text-[11px] font-medium text-[#24292e] rounded-[2px] cursor-pointer"
                  >
                    Salvar
                  </button>
                  {favMode === 'tour' && (
                    <button
                      type="button"
                      onClick={() => setTourRunning((r) => !r)}
                      className={`px-2 py-1 border text-[11px] font-medium rounded-[2px] cursor-pointer flex items-center gap-1 ${
                        tourRunning
                          ? 'bg-[#dc2626] text-white border-[#b91c1c]'
                          : 'bg-[#009944] text-white border-[#007a37]'
                      }`}
                      title={tourRunning ? 'Parar tour' : 'Iniciar tour'}
                    >
                      {tourRunning ? <Square className="w-2.5 h-2.5 fill-current" /> : <Play className="w-2.5 h-2.5 fill-current" />}
                      <span>{tourRunning ? 'Parar' : 'Play'}</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between text-[11px] text-[#2a3137] px-0.5">
                  <span className="truncate max-w-[140px]" title={currentFavorite?.name || ''}>
                    Atual: <strong className="font-semibold">{currentFavorite?.name || '—'}</strong>
                  </span>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCycleFavorite(-1)}
                      className="p-0.5 rounded hover:bg-[#c8cdd1] cursor-pointer"
                      aria-label="Favorito anterior"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCycleFavorite(1)}
                      className="p-0.5 rounded hover:bg-[#c8cdd1] cursor-pointer"
                      aria-label="Próximo favorito"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Saídas Favoritas */}
          <div className="border-b border-[#adb2b7] bg-[#e2e4e6] shrink-0">
            <button
              type="button"
              onClick={() => setOpenOutputs((v) => !v)}
              className="w-full px-2.5 py-1 flex items-center justify-between bg-[#d0d3d5] hover:bg-[#c6cacd] text-[11px] font-bold text-[#1f2428] cursor-pointer"
            >
              <span>Saídas Favoritas</span>
              {openOutputs ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
            {openOutputs && (
              <div className="p-1.5 flex flex-col gap-1">
                {Object.entries(outputsState).map(([label, active]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => {
                      setOutputsState((prev) => ({ ...prev, [label]: !prev[label] }));
                      onNotify(`${label}: ${active ? 'Desligada' : 'Acionada'}`);
                    }}
                    className="flex items-center justify-between px-2 py-1 text-[10.5px] bg-[#f4f5f6] border border-[#c0c5ca] hover:bg-white rounded-[2px] cursor-pointer"
                  >
                    <span className="truncate">{label}</span>
                    <span className={`font-semibold text-[10px] ${active ? 'text-[#008f3d]' : 'text-[#6b7280]'}`}>
                      {active ? 'ON' : 'OFF'}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* PTZ Panel */}
          <div className="border-b border-[#adb2b7] bg-[#e2e4e6] shrink-0">
            <button
              type="button"
              onClick={() => setOpenPtz((v) => !v)}
              className="w-full px-2.5 py-1 flex items-center justify-between bg-[#d0d3d5] hover:bg-[#c6cacd] text-[11px] font-bold text-[#1f2428] cursor-pointer"
            >
              <span>PTZ</span>
              {openPtz ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
            {openPtz && (
              <div className="p-2 flex flex-col items-center gap-2">
                <div className="text-[10px] text-[#4b5563] truncate w-full text-center">
                  {selectedChannelEntry ? selectedChannelEntry.channel.osdName : 'Selecione um canal'}
                </div>
                <div className="grid grid-cols-3 gap-1">
                  <div />
                  <button type="button" onClick={() => adjustPtz(0, 1, 0)} className="w-7 h-7 bg-[#f4f5f6] hover:bg-white border border-[#b4b9be] rounded-[2px] flex items-center justify-center cursor-pointer" title="Mover para cima"><ArrowUp className="w-3.5 h-3.5" /></button>
                  <div />
                  <button type="button" onClick={() => adjustPtz(1, 0, 0)} className="w-7 h-7 bg-[#f4f5f6] hover:bg-white border border-[#b4b9be] rounded-[2px] flex items-center justify-center cursor-pointer" title="Mover esquerda"><ArrowLeft className="w-3.5 h-3.5" /></button>
                  <button type="button" onClick={resetPtz} className="w-7 h-7 bg-[#dfe3e6] hover:bg-white border border-[#b4b9be] rounded-[2px] flex items-center justify-center cursor-pointer" title="Centralizar / Resetar PTZ"><RotateCcw className="w-3 h-3" /></button>
                  <button type="button" onClick={() => adjustPtz(-1, 0, 0)} className="w-7 h-7 bg-[#f4f5f6] hover:bg-white border border-[#b4b9be] rounded-[2px] flex items-center justify-center cursor-pointer" title="Mover direita"><ArrowRight className="w-3.5 h-3.5" /></button>
                  <div />
                  <button type="button" onClick={() => adjustPtz(0, -1, 0)} className="w-7 h-7 bg-[#f4f5f6] hover:bg-white border border-[#b4b9be] rounded-[2px] flex items-center justify-center cursor-pointer" title="Mover para baixo"><ArrowDown className="w-3.5 h-3.5" /></button>
                  <div />
                </div>
                <div className="flex items-center gap-1 w-full">
                  <button type="button" onClick={() => adjustPtz(0, 0, -1)} className="flex-1 py-1 bg-[#f4f5f6] hover:bg-white border border-[#b4b9be] rounded-[2px] text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer"><Minus className="w-3 h-3" />Zoom</button>
                  <button type="button" onClick={() => adjustPtz(0, 0, 1)} className="flex-1 py-1 bg-[#f4f5f6] hover:bg-white border border-[#b4b9be] rounded-[2px] text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer"><Plus className="w-3 h-3" />Zoom</button>
                </div>
                <div className="flex items-center gap-2 w-full text-[10px] text-[#4b5563]">
                  <span>Vel.</span>
                  <input type="range" min={1} max={10} value={ptzSpeed} onChange={(e) => setPtzSpeed(Number(e.target.value))} className="flex-1 accent-[#009944]" />
                  <span className="font-mono tabular-nums w-3 text-right">{ptzSpeed}</span>
                </div>
              </div>
            )}
          </div>

          {/* Eventos ao vivo button */}
          <div className="p-1.5 bg-[#dfe2e4] border-b border-[#b9bec2] shrink-0">
            <button
              type="button"
              onClick={() => setShowEventsDrawer((v) => !v)}
              className={`w-full py-1.5 px-2 flex items-center justify-center gap-1.5 text-[11px] font-semibold rounded-[2px] border cursor-pointer transition-colors ${
                showEventsDrawer
                  ? 'bg-[#2b2f33] text-white border-[#1b1e21]'
                  : 'bg-[#f4f5f6] hover:bg-white text-[#1f2428] border-[#b7bcc1]'
              }`}
            >
              <Bell className="w-3.5 h-3.5" />
              <span>Eventos ao vivo</span>
              {alarms.filter((a) => a.status === 'pendente').length > 0 && (
                <span className="font-mono tabular-nums text-[10px] text-[#dc2626]">
                  ({alarms.filter((a) => a.status === 'pendente').length})
                </span>
              )}
            </button>
          </div>

          {/* Bottom Split Selector matching Screenshot 1 */}
          <div className="p-1.5 bg-[#d4d7da] shrink-0">
            <div className="relative flex items-center bg-[#f4f5f6] border border-[#9fa6ad] rounded-[2px] h-[28px] px-2">
              <Grid className="w-3.5 h-3.5 text-[#3b444d] shrink-0 mr-2" />
              <select
                value={split}
                onChange={(e) => {
                  const val = Number(e.target.value) as GridSplit;
                  setSplit(val);
                  setMaximizedSlot(null);
                }}
                aria-label="Divisão da grade"
                className="flex-1 bg-transparent text-[12px] font-semibold text-[#1f2428] tabular-nums focus:outline-none cursor-pointer"
              >
                {SPLIT_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </aside>
      )}

      {/* Main Video Wall Area */}
      <div className="flex-1 min-w-0 flex flex-col h-full overflow-hidden">
        {/* Compact honest diagnostic banner only when user has DVRs configured without live gateway */}
        {devices.length > 0 && (!isDesktop || !gateway?.running) && (
          <div className="px-3 py-1.5 bg-[#252b31] border-b border-[#009944] text-white flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
            <span className="text-white/90">
              {!isDesktop
                ? 'Modo navegador: o Chrome não conecta direto na porta 37777/554 do DVR. Para ver vídeo real das câmeras, use o aplicativo Windows (.EXE) com motor go2rtc.'
                : gateway?.exeFound
                ? 'Motor de vídeo fluido (go2rtc) parado. Clique para ativar vídeo RTSP/MSE em tempo real.'
                : typeof desktopBridge?.installGateway === 'function'
                ? 'Modo foto (snapshot CGI): clique no botão ao lado para ativar o motor go2rtc em tempo real.'
                : 'Este .EXE ainda não tem o go2rtc.exe! Baixe o novo MVideo-Security-Completo.zip (já vem com go2rtc.exe embutido) e rode o GERAR-EXE.bat.'}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {isDesktop && !gateway?.exeFound && (
                <button
                  type="button"
                  onClick={() => desktopBridge?.openFolder('go2rtc')}
                  className="px-2 py-0.5 bg-[#3c444d] hover:bg-[#4e5863] text-white font-medium rounded-[2px] cursor-pointer"
                >
                  Abrir pasta go2rtc
                </button>
              )}
              {!isDesktop ? (
                onOpenUpdates && (
                  <button
                    type="button"
                    onClick={onOpenUpdates}
                    className="px-2.5 py-0.5 bg-[#009944] hover:bg-[#007a37] text-white font-semibold rounded-[2px] cursor-pointer"
                  >
                    Baixar .EXE com go2rtc
                  </button>
                )
              ) : (
                <button
                  type="button"
                  onClick={handleStartGateway}
                  disabled={startingGateway}
                  className="px-2.5 py-0.5 bg-[#009944] hover:bg-[#007a37] disabled:opacity-60 text-white font-semibold rounded-[2px] cursor-pointer"
                >
                  {startingGateway
                    ? gateway?.exeFound
                      ? 'Iniciando...'
                      : 'Ativando go2rtc...'
                    : gateway?.exeFound
                    ? 'Iniciar go2rtc'
                    : typeof desktopBridge?.installGateway === 'function'
                    ? 'Baixar e Ativar Vídeo Real'
                    : 'Verificar go2rtc'}
                </button>
              )}
            </div>
          </div>
        )}

        <div className={`relative flex-1 min-h-0 grid ${getGridClass(split)} gap-0 bg-[#4a5562] overflow-hidden`}>
          {indices.map((slotIdx, renderOrder) => {
            const chId = liveSlots[slotIdx] ?? null;
            const entry = findChannelById(devices, chId);
            const isMax = maximizedSlot === slotIdx;
            const isHiddenByMax = maximizedSlot !== null && !isMax;

            // Keep base stream CONSTANT across maximize/restore (0ms instant switch, zero black screen!)
            // On 1-4 grids use Full HD _main directly; on 6+ grids keep _sub warm and seamlessly upgrade to _main ONLY while maximized.
            const isCloud = entry?.device.connectionMode === 'cloud';
            const baseQuality: 'main' | 'sub' = split <= 4 ? 'main' : 'sub';
            const go2rtcStreamName =
              entry && isDesktop && gateway?.running && !isCloud
                ? getGo2RtcStreamName(entry.device.id, entry.channel.number, baseQuality)
                : undefined;
            const hdStreamName =
              entry && isDesktop && gateway?.running && !isCloud && isMax && baseQuality === 'sub'
                ? getGo2RtcStreamName(entry.device.id, entry.channel.number, 'main')
                : undefined;

            const liveSnapshotUrl =
              entry && isDesktop && !gateway?.running && !isCloud
                ? snapshotMap[entry.channel.id]
                : undefined;

            // Asymmetric classic 6-split & 8-split main cell spans
            let spanCls = '';
            if (maximizedSlot === null && split === 6 && renderOrder === 0) {
              spanCls = 'col-span-2 row-span-2';
            } else if (maximizedSlot === null && split === 8 && renderOrder === 0) {
              spanCls = 'col-span-3 row-span-3';
            }

            return (
              <div
                key={slotIdx}
                className={`${
                  isMax
                    ? 'absolute inset-0 z-20 w-full h-full'
                    : isHiddenByMax
                    ? 'invisible pointer-events-none'
                    : `w-full h-full min-w-0 min-h-0 ${spanCls}`
                } overflow-hidden`}
              >
                <CameraFeedTile
                  slotIndex={slotIdx}
                  channel={entry?.channel ?? null}
                  deviceName={entry?.device.name}
                  isSelected={selectedSlot === slotIdx}
                  isMaximized={isMax}
                  compact={maximizedSlot === null && split >= 25}
                  showOsd={settings.showOsd}
                  showBitrate={settings.showBitrateOnTile}
                  timestampText=""
                  ptz={chId ? ptzMap[chId] : undefined}
                  mode="live"
                  go2rtcStreamName={go2rtcStreamName}
                  hdStreamName={hdStreamName}
                  go2rtcPort={gateway?.port || 1984}
                  liveSnapshotUrl={liveSnapshotUrl}
                  isDesktop={isDesktop}
                  isCloudDevice={isCloud}
                  onSelect={handleSelectSlot}
                  onDoubleClick={handleDoubleClickSlot}
                  onCloseSlot={handleCloseSlot}
                  onSnapshot={handleSnapshot}
                  onInstantReplay={handleInstantReplay}
                  onDropChannel={handleDropChannel}
                  onOpenUpdates={onOpenUpdates}
                />
              </div>
            );
          })}
        </div>

        {/* Collapsible Live Events Drawer */}
        {showEventsDrawer && (
          <div className="h-[148px] shrink-0 bg-[#f0f2f4] border-t-2 border-[#009944] flex flex-col">
            <div className="px-3 py-1 bg-[#d8dce0] border-b border-[#bfc4c9] flex items-center justify-between text-[11px] font-semibold text-[#1f2428]">
              <span>Eventos ao vivo recentes</span>
              <div className="flex items-center gap-2">
                {onOpenAlarms && (
                  <button
                    type="button"
                    onClick={onOpenAlarms}
                    className="text-[10.5px] font-medium text-[#007a37] hover:underline cursor-pointer"
                  >
                    Abrir Central de Alarmes
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowEventsDrawer(false)}
                  className="p-0.5 hover:bg-black/10 rounded cursor-pointer"
                  aria-label="Fechar eventos"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto vms-scroll">
              <table className="w-full text-[11px] border-collapse">
                <thead className="bg-[#e6e9ec] sticky top-0 text-left text-[#4b5563]">
                  <tr>
                    <th className="py-1 px-2.5 font-medium">Horário</th>
                    <th className="py-1 px-2.5 font-medium">Câmera</th>
                    <th className="py-1 px-2.5 font-medium">Evento</th>
                    <th className="py-1 px-2.5 font-medium text-right">Ação</th>
                  </tr>
                </thead>
                <tbody>
                  {alarms.slice(0, 12).map((alm) => (
                    <tr key={alm.id} className="border-b border-[#dcdfe3] hover:bg-[#e3eef8]">
                      <td className="py-1 px-2.5 font-mono tabular-nums whitespace-nowrap">{alm.timestamp}</td>
                      <td className="py-1 px-2.5 truncate max-w-[200px]">{alm.channelName}</td>
                      <td className="py-1 px-2.5">{alm.message}</td>
                      <td className="py-1 px-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenPlayback(alm.channelId, alm.timeSec, alm.date)}
                          className="text-[#007a37] hover:underline font-medium cursor-pointer"
                        >
                          Ver gravação
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Inline New Group Modal */}
      {newGroupModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-[#f4f5f6] border border-[#9fa6ad] rounded-[3px] shadow-lg w-full max-w-[320px] p-4">
            <h3 className="text-[13px] font-bold text-[#1f2428] mb-3">Novo Grupo de Dispositivos</h3>
            <input
              type="text"
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleCreateGroup()}
              placeholder="Ex.: Filial Norte"
              autoFocus
              className="w-full h-[30px] px-2.5 bg-white border border-[#b4b9be] rounded-[2px] text-[12px] mb-3 focus:outline-none focus:border-[#009944]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewGroupModal(false)}
                className="px-3 py-1.5 text-[11px] font-medium bg-[#e2e5e8] hover:bg-[#d5d9dd] border border-[#b4b9be] rounded-[2px] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleCreateGroup}
                className="px-3 py-1.5 text-[11px] font-medium bg-[#009944] hover:bg-[#007a37] text-white rounded-[2px] cursor-pointer"
              >
                Criar Grupo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
