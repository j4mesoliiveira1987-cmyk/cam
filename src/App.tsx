import { useCallback, useEffect, useState } from 'react';
import {
  AlarmEvent,
  Device,
  DeviceGroup,
  FavoriteLayout,
  GridSplit,
  LocalVideoAsset,
  LogEntry,
  MediaClip,
  OpenTab,
  ScheduleCellType,
  SystemSettings,
  TabType,
  UserAccount,
} from './types/vms';
import {
  createDefaultScheduleMatrix,
  INITIAL_ALARMS,
  INITIAL_DATE,
  INITIAL_DEVICES,
  INITIAL_FAVORITES,
  INITIAL_GROUPS,
  INITIAL_LIVE_SLOTS,
  INITIAL_LOGS,
  INITIAL_MEDIA,
  INITIAL_SETTINGS,
  INITIAL_USERS,
} from './data/seedData';
import { usePersistentState } from './hooks/usePersistentState';
import { TopBar } from './components/TopBar';
import { NewTabLauncher } from './components/NewTabLauncher';
import { LiveViewTab } from './components/LiveViewTab';
import { PlaybackTab } from './components/PlaybackTab';
import { AlarmsView, MediaView } from './components/AlarmsMediaViews';
import { DeviceConfigView, DevicesView } from './components/DevicesConfigViews';
import { SystemConfigPanel } from './components/SystemConfigView';
import { UpdateHistoryEntry, UpdateTab } from './components/UpdateTab';
import {
  AccountsView,
  EmapView,
  HelpView,
  IpUtilityView,
  LiveVideoFocusView,
  LogsView,
  PlansView,
} from './components/ManagementViews';
import {
  DeviceFormModal,
  DeviceFormPayload,
  LockScreenModal,
  PasswordGateModal,
  PerformanceModal,
} from './components/Overlays';

interface PendingAuthAction {
  label: string;
  action: () => void;
  forcePrompt?: boolean;
}

export default function App() {
  // v2 storage keys: start clean without pre-seeded demo devices so user adds manually
  const [devices, setDevices] = usePersistentState<Device[]>('mvideo_devices_v2', INITIAL_DEVICES);
  const [groups, setGroups] = usePersistentState<DeviceGroup[]>('mvideo_groups_v2', INITIAL_GROUPS);
  const [liveSlots, setLiveSlots] = usePersistentState<(string | null)[]>('mvideo_live_slots_v2', INITIAL_LIVE_SLOTS);
  const [split, setSplit] = usePersistentState<GridSplit>('mvideo_split_v2', 49);
  const [favorites, setFavorites] = usePersistentState<FavoriteLayout[]>('mvideo_favorites_v2', INITIAL_FAVORITES);
  const [alarms, setAlarms] = usePersistentState<AlarmEvent[]>('mvideo_alarms_v2', INITIAL_ALARMS);
  const [media, setMedia] = usePersistentState<MediaClip[]>('mvideo_media_v2', INITIAL_MEDIA);
  const [logs, setLogs] = usePersistentState<LogEntry[]>('mvideo_logs_v2', INITIAL_LOGS);
  const [users, setUsers] = usePersistentState<UserAccount[]>('mvideo_users_v2', INITIAL_USERS);
  const [settings, setSettings] = usePersistentState<SystemSettings>('mvideo_settings_v2', INITIAL_SETTINGS);
  const [schedule, setSchedule] = usePersistentState<ScheduleCellType[][]>(
    'mvideo_schedule_v2',
    createDefaultScheduleMatrix()
  );

  const [localVideos, setLocalVideos] = useState<LocalVideoAsset[]>([]);
  const [appVersion, setAppVersion] = usePersistentState<string>('mvideo_version_v2', '1.3.9');
  const [updateHistory, setUpdateHistory] = usePersistentState<UpdateHistoryEntry[]>('mvideo_update_history_v2', []);

  const [tabs, setTabs] = useState<OpenTab[]>([
    { id: 'tab-new', type: 'new_tab', title: 'Nova Aba', closable: false },
    { id: 'tab-live', type: 'live_view', title: 'Visualização', closable: true },
  ]);
  const [activeTabId, setActiveTabId] = useState<string>('tab-live');

  const [sidebarVisible, setSidebarVisible] = useState(true);
  const [showPerf, setShowPerf] = useState(false);
  const [locked, setLocked] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [activeLiveTiles, setActiveLiveTiles] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [editingDevice, setEditingDevice] = useState<Device | null | undefined>(undefined);

  // Alteration password gate (default 1022 for gestaotimp@gmail.com; entering/exiting needs NO password)
  const [editUnlocked, setEditUnlocked] = useState(false);
  const [pendingAuth, setPendingAuth] = useState<PendingAuthAction | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(t);
  }, [toast]);

  const requestAuth = useCallback(
    (label: string, action: () => void, forcePrompt = false) => {
      if (!forcePrompt && editUnlocked) {
        action();
        return;
      }
      setPendingAuth({ label, action, forcePrompt });
    },
    [editUnlocked]
  );

  const appendLog = useCallback(
    (category: LogEntry['category'], action: string, detail: string) => {
      const ts = new Date().toLocaleString('pt-BR', { hour12: false });
      setLogs((prev) => [
        { id: `log-${Date.now()}`, timestamp: ts, user: 'gestaotimp@gmail.com', category, action, detail },
        ...prev.slice(0, 149),
      ]);
    },
    [setLogs]
  );

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  const openTabType = useCallback(
    (type: TabType, title: string, extra?: Partial<OpenTab>) => {
      const existing = tabs.find((t) => t.type === type);
      if (existing) {
        if (extra) {
          setTabs((prev) => prev.map((t) => (t.id === existing.id ? { ...t, ...extra } : t)));
        }
        setActiveTabId(existing.id);
        return;
      }
      const id = `tab-${type}-${Date.now()}`;
      const next: OpenTab = { id, type, title, closable: true, ...extra };
      setTabs((prev) => [...prev, next]);
      setActiveTabId(id);
    },
    [tabs]
  );

  const openPlaybackAt = useCallback(
    (channelId: string, timeSec?: number, date?: string) => {
      const existing = tabs.find((t) => t.type === 'playback');
      if (existing) {
        setTabs((prev) =>
          prev.map((t) =>
            t.id === existing.id
              ? { ...t, initialChannelId: channelId, initialTimeSec: timeSec, initialDate: date }
              : t
          )
        );
        setActiveTabId(existing.id);
      } else {
        const id = `tab-playback-${Date.now()}`;
        setTabs((prev) => [
          ...prev,
          {
            id,
            type: 'playback',
            title: 'Reprodução',
            closable: true,
            initialChannelId: channelId,
            initialTimeSec: timeSec,
            initialDate: date,
          },
        ]);
        setActiveTabId(id);
      }
      appendLog('Reprodução', 'Abertura rápida', `Canal ${channelId}`);
    },
    [tabs, appendLog]
  );

  const closeTab = useCallback(
    (id: string) => {
      setTabs((prev) => {
        const remaining = prev.filter((t) => t.id !== id);
        if (activeTabId === id) {
          const fallback = remaining[remaining.length - 1] || remaining[0];
          if (fallback) setActiveTabId(fallback.id);
        }
        return remaining;
      });
    },
    [activeTabId]
  );

  const handleSaveFavorite = useCallback(
    (name: string, mode: 'view' | 'tour', favSplit: GridSplit, slots: (string | null)[]) => {
      const newFav: FavoriteLayout = {
        id: `fav-${Date.now()}`,
        name,
        mode,
        split: favSplit,
        slots,
        tourIntervalSec: mode === 'tour' ? 6 : undefined,
      };
      setFavorites((prev) => [...prev, newFav]);
      appendLog('Usuário', 'Favorito salvo', name);
      notify(`Favorito salvo: ${name}`);
    },
    [setFavorites, appendLog, notify]
  );

  const handleSaveDevice = (data: DeviceFormPayload) => {
    if (data.id) {
      setDevices((prev) =>
        prev.map((d) =>
          d.id === data.id
            ? {
                ...d,
                name: data.name,
                ip: data.ip,
                port: data.port,
                rtspPort: data.rtspPort,
                username: data.username,
                password: data.password,
                type: data.type,
                model: data.model,
                serialNumber: data.serialNumber,
                connectionType: data.connectionType,
                connectionMode: data.connectionMode,
                autoRegisterId: data.autoRegisterId,
                ddnsDomain: data.ddnsDomain,
                altIp: data.altIp,
                cloudId: data.cloudId,
                webPort: data.webPort,
                autoConnect: data.autoConnect,
                compatibilityMode: data.compatibilityMode,
                preferredBrowser: data.preferredBrowser,
                protocol: data.protocol,
                groupId: data.groupId,
                channels: d.channels.map((c, idx) =>
                  idx === 0 ? { ...c, streamUrl: data.streamUrl || c.streamUrl } : c
                ),
              }
            : d
        )
      );
      appendLog('Dispositivo', 'Atualizado', `${data.name} (${data.ip})`);
      notify(`Dispositivo atualizado: ${data.name}`);
    } else {
      const devId = `dev-${Date.now()}`;
      const newDevice: Device = {
        id: devId,
        groupId: data.groupId,
        name: data.name,
        ip: data.ip,
        port: data.port,
        rtspPort: data.rtspPort,
        username: data.username,
        password: data.password,
        type: data.type,
        model: data.model,
        serialNumber: data.serialNumber,
        connectionType: data.connectionType,
        connectionMode: data.connectionMode,
        autoRegisterId: data.autoRegisterId,
        ddnsDomain: data.ddnsDomain,
        altIp: data.altIp,
        cloudId: data.cloudId,
        webPort: data.webPort,
        autoConnect: data.autoConnect,
        compatibilityMode: data.compatibilityMode,
        preferredBrowser: data.preferredBrowser,
        protocol: data.protocol,
        status: 'online',
        channels: Array.from({ length: data.channelsCount }, (_, idx) => ({
          id: `${devId}-ch-${idx + 1}`,
          deviceId: devId,
          number: idx + 1,
          name: `Câmera ${String(idx + 1).padStart(2, '0')}`,
          osdName: `CAM${String(idx + 1).padStart(2, '0')}`,
          status: idx === 0 && data.streamUrl ? 'online' : 'searching',
          streamUrl: idx === 0 && data.streamUrl ? data.streamUrl : undefined,
          resolution: '1280x720',
          fps: 15,
          bitrateKbps: 1024,
          codec: 'H.265',
          ptzEnabled: idx === 0,
          audioEnabled: idx === 0,
        })),
      };
      setDevices((prev) => [...prev, newDevice]);
      appendLog('Dispositivo', 'Cadastrado', `${data.name} (${data.ip})`);
      notify(`Dispositivo adicionado: ${data.name}`);
    }
    setEditingDevice(undefined);
  };

  const handleDeleteDevice = (devId: string) => {
    const dev = devices.find((d) => d.id === devId);
    setDevices((prev) => prev.filter((d) => d.id !== devId));
    setLiveSlots((prev) => prev.map((id) => (id && id.startsWith(devId) ? null : id)));
    if (dev) {
      appendLog('Dispositivo', 'Removido', dev.name);
      notify(`Dispositivo removido: ${dev.name}`);
    }
  };

  const handleAddMediaClip = useCallback(
    (clip: {
      title: string;
      channelName: string;
      kind: 'snapshot' | 'clip' | 'plate';
      durationSec?: number;
      sizeLabel: string;
      thumbnailUrl?: string;
      videoUrl?: string;
    }) => {
      setMedia((prev) => [
        {
          id: `med-${Date.now()}`,
          createdAt: new Date().toLocaleString('pt-BR', { hour12: false }),
          date: INITIAL_DATE,
          ...clip,
        },
        ...prev,
      ]);
    },
    [setMedia]
  );

  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];
  const pendingAlarmsCount = alarms.filter((a) => a.status === 'pendente').length;

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#2c3035]">
      <TopBar
        tabs={tabs}
        activeTabId={activeTabId}
        onSelectTab={setActiveTabId}
        onCloseTab={closeTab}
        onOpenNewTabLauncher={() => setActiveTabId('tab-new')}
        onOpenTabType={(type, title) => openTabType(type, title)}
        onTogglePerformance={() => setShowPerf((v) => !v)}
        onToggleLock={() => setLocked(true)}
        onToggleFullscreen={toggleFullscreen}
        onToggleSidebar={() => setSidebarVisible((v) => !v)}
        isFullscreen={isFullscreen}
        sidebarVisible={sidebarVisible}
        pendingAlarmsCount={pendingAlarmsCount}
      />

      <main className="flex-1 min-h-0 w-full relative overflow-hidden">
        {activeTab.type === 'new_tab' && (
          <NewTabLauncher
            onOpenModule={(type, title) => openTabType(type, title)}
            onNotify={notify}
          />
        )}

        {tabs
          .filter((t) => t.type === 'live_view')
          .map((liveTab) => {
            const isLiveActive = activeTab.id === liveTab.id;
            return (
              <div
                key={liveTab.id}
                className={
                  isLiveActive
                    ? 'relative z-10 w-full h-full'
                    : 'absolute inset-0 z-0 w-full h-full invisible pointer-events-none'
                }
              >
                <LiveViewTab
                  devices={devices}
                  groups={groups}
                  setGroups={setGroups}
                  liveSlots={liveSlots}
                  setLiveSlots={setLiveSlots}
                  split={split}
                  setSplit={setSplit}
                  favorites={favorites}
                  onSaveFavorite={handleSaveFavorite}
                  settings={settings}
                  sidebarVisible={sidebarVisible}
                  alarms={alarms}
                  onOpenPlayback={openPlaybackAt}
                  onOpenAlarms={() => openTabType('alarms', 'Alarme')}
                  onOpenUpdates={() => openTabType('updates', 'Atualizar')}
                  onAddSnapshotMedia={(title, channelName, dataUrl) =>
                    handleAddMediaClip({
                      title,
                      channelName,
                      kind: 'snapshot',
                      sizeLabel: '410 KB',
                      thumbnailUrl: dataUrl,
                    })
                  }
                  onDeleteDevice={(dev) =>
                    requestAuth(`Excluir o DVR "${dev.name}"`, () => handleDeleteDevice(dev.id), true)
                  }
                  onNotify={notify}
                  onActiveTileCountChange={setActiveLiveTiles}
                  isTabActive={isLiveActive}
                />
              </div>
            );
          })}

        {activeTab.type === 'playback' && (
          <PlaybackTab
            devices={devices}
            settings={settings}
            sidebarVisible={sidebarVisible}
            initialChannelId={activeTab.initialChannelId}
            initialTimeSec={activeTab.initialTimeSec}
            initialDate={activeTab.initialDate}
            localVideos={localVideos}
            onAddLocalVideo={(asset) => setLocalVideos((p) => [asset, ...p])}
            onAddMediaClip={handleAddMediaClip}
            onNotify={notify}
          />
        )}

        {activeTab.type === 'devices' && (
          <DevicesView
            devices={devices}
            settings={settings}
            onRequestAuth={requestAuth}
            onAddDevice={() => setEditingDevice(null)}
            onEditDevice={(dev) => setEditingDevice(dev)}
            onDeleteDevice={handleDeleteDevice}
            onSaveDefaultCreds={(user, pass) => {
              setSettings((s) => ({ ...s, defaultDeviceUser: user, defaultDevicePassword: pass }));
              notify('Credenciais padrão salvas.');
            }}
            onNotify={notify}
          />
        )}

        {activeTab.type === 'device_config' && (
          <DeviceConfigView
            devices={devices}
            groups={groups}
            setDevices={setDevices}
            onRequestAuth={requestAuth}
            onNotify={notify}
          />
        )}

        {activeTab.type === 'media' && (
          <MediaView
            media={media}
            onDeleteMedia={(id) =>
              requestAuth('Excluir item de mídia', () => {
                setMedia((prev) => prev.filter((m) => m.id !== id));
                notify('Item excluído.');
              })
            }
            onNotify={notify}
          />
        )}

        {activeTab.type === 'alarms' && (
          <AlarmsView
            alarms={alarms}
            devices={devices}
            onUpdateAlarm={(id, patch) =>
              setAlarms((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)))
            }
            onOpenPlayback={openPlaybackAt}
            onNotify={notify}
          />
        )}

        {activeTab.type === 'emap' && (
          <EmapView devices={devices} onOpenPlayback={(chId) => openPlaybackAt(chId)} />
        )}

        {activeTab.type === 'plans' && (
          <PlansView
            devices={devices}
            schedule={schedule}
            setSchedule={setSchedule}
            onNotify={notify}
          />
        )}

        {activeTab.type === 'live_video' && (
          <LiveVideoFocusView devices={devices} onOpenPlayback={(chId) => openPlaybackAt(chId)} />
        )}

        {activeTab.type === 'system_config' && (
          <SystemConfigPanel
            settings={settings}
            setSettings={setSettings}
            initialSection="basico"
            onRequestAuth={requestAuth}
            onClearLogs={() => {
              setLogs([]);
              notify('Logs do sistema apagados.');
            }}
            onExportBackup={() => ({ devices, groups, settings, users })}
            onImportBackup={(data) => {
              const obj = data as Partial<{
                devices: Device[];
                groups: DeviceGroup[];
                settings: SystemSettings;
                users: UserAccount[];
              }>;
              if (Array.isArray(obj.devices)) setDevices(obj.devices);
              if (Array.isArray(obj.groups)) setGroups(obj.groups);
              if (obj.settings) setSettings(obj.settings);
              if (Array.isArray(obj.users)) setUsers(obj.users);
              notify('Backup restaurado.');
            }}
            onNotify={notify}
          />
        )}

        {activeTab.type === 'local_recording' && (
          <SystemConfigPanel
            settings={settings}
            setSettings={setSettings}
            initialSection="diretorios"
            onRequestAuth={requestAuth}
            onClearLogs={() => setLogs([])}
            onExportBackup={() => ({ devices, groups, settings, users })}
            onImportBackup={() => {}}
            onNotify={notify}
          />
        )}

        {activeTab.type === 'alarm_config' && (
          <SystemConfigPanel
            settings={settings}
            setSettings={setSettings}
            initialSection="alarmes"
            onRequestAuth={requestAuth}
            onClearLogs={() => setLogs([])}
            onExportBackup={() => ({ devices, groups, settings, users })}
            onImportBackup={() => {}}
            onNotify={notify}
          />
        )}

        {activeTab.type === 'logs' && <LogsView logs={logs} onNotify={notify} />}

        {activeTab.type === 'accounts' && (
          <AccountsView
            users={users}
            adminPassword={settings.adminPassword}
            editUnlocked={editUnlocked}
            onLockEdits={() => {
              setEditUnlocked(false);
              notify('Alterações bloqueadas por senha.');
            }}
            onUnlockEdits={() =>
              requestAuth('Desbloquear alterações nesta sessão', () => {
                setEditUnlocked(true);
                notify('Alterações desbloqueadas.');
              })
            }
            onRequestAuth={requestAuth}
            onAddUser={(u) => {
              setUsers((prev) => [...prev, u]);
              appendLog('Usuário', 'Conta criada', u.email);
              notify(`Usuário ${u.email} criado.`);
            }}
            onToggleUser={(id) =>
              setUsers((prev) => prev.map((u) => (u.id === id ? { ...u, active: !u.active } : u)))
            }
            onChangePassword={(nextPassword) => {
              setSettings((s) => ({ ...s, adminPassword: nextPassword }));
              appendLog('Usuário', 'Senha alterada', 'gestaotimp@gmail.com');
              notify('Senha de alterações atualizada com sucesso.');
            }}
            onNotify={notify}
          />
        )}

        {activeTab.type === 'ip_utility' && (
          <IpUtilityView
            devices={devices}
            onQuickAdd={(ip, model) =>
              requestAuth(`Adicionar dispositivo ${ip}`, () => {
                handleSaveDevice({
                  name: `DISP_${ip.split('.').slice(-2).join('_')}`,
                  connectionMode: 'ip',
                  ip,
                  autoRegisterId: '',
                  ddnsDomain: '',
                  altIp: '',
                  cloudId: '',
                  port: 37777,
                  webPort: 34567,
                  rtspPort: 554,
                  username: settings.defaultDeviceUser || 'admin',
                  password: settings.defaultDevicePassword || '',
                  autoConnect: true,
                  compatibilityMode: false,
                  preferredBrowser: 'Internet Explorer',
                  type: 'DVR Inteligente',
                  model,
                  serialNumber: '',
                  connectionType: 'IP/Domínio',
                  protocol: 'Intelbras',
                  groupId: groups[0]?.id || 'grp-padrao',
                  channelsCount: 4,
                  streamUrl: '',
                });
              })
            }
            onNotify={notify}
          />
        )}

        {activeTab.type === 'updates' && (
          <UpdateTab
            currentVersion={appVersion}
            setCurrentVersion={setAppVersion}
            updateHistory={updateHistory}
            setUpdateHistory={setUpdateHistory}
            devices={devices}
            groups={groups}
            settings={settings}
            users={users}
            onApplyDataPatch={(patch) => {
              if (patch.devices) setDevices(patch.devices);
              if (patch.groups) setGroups(patch.groups);
              if (patch.settings) setSettings((s) => ({ ...s, ...patch.settings }));
              if (patch.users) setUsers(patch.users);
            }}
            onRequestAuth={requestAuth}
            onNotify={notify}
          />
        )}

        {activeTab.type === 'help' && <HelpView />}
      </main>

      {showPerf && (
        <PerformanceModal
          activeTiles={activeLiveTiles}
          deviceCount={devices.length}
          onClose={() => setShowPerf(false)}
        />
      )}

      {locked && <LockScreenModal onUnlock={() => setLocked(false)} />}

      {pendingAuth && (
        <PasswordGateModal
          actionLabel={pendingAuth.label}
          expectedPassword={settings.adminPassword}
          hideRememberOption={pendingAuth.forcePrompt}
          onConfirm={(rememberSession) => {
            const act = pendingAuth.action;
            const force = pendingAuth.forcePrompt;
            setPendingAuth(null);
            if (!force && rememberSession) setEditUnlocked(true);
            act();
          }}
          onCancel={() => setPendingAuth(null)}
        />
      )}

      {editingDevice !== undefined && (
        <DeviceFormModal
          device={editingDevice}
          groups={groups}
          defaultUser={settings.defaultDeviceUser}
          defaultPassword={settings.defaultDevicePassword}
          onSave={handleSaveDevice}
          onClose={() => setEditingDevice(undefined)}
        />
      )}

      {toast && (
        <div className="fixed bottom-4 right-4 z-50 px-3.5 py-2 bg-[#1f2428] text-white text-[11.5px] font-medium border border-[#009944] rounded-[2px] shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
