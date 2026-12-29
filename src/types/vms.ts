export type TabType =
  | 'new_tab'
  | 'live_view'
  | 'playback'
  | 'media'
  | 'alarms'
  | 'emap'
  | 'plans'
  | 'live_video'
  | 'devices'
  | 'device_config'
  | 'local_recording'
  | 'alarm_config'
  | 'logs'
  | 'accounts'
  | 'system_config'
  | 'ip_utility'
  | 'updates'
  | 'help';

export interface OpenTab {
  id: string;
  type: TabType;
  title: string;
  closable: boolean;
  initialDeviceId?: string;
  initialChannelId?: string;
  initialTimeSec?: number;
  initialDate?: string;
}

export type ChannelStatus = 'online' | 'searching' | 'free' | 'offline';

export interface Channel {
  id: string;
  deviceId: string;
  number: number;
  name: string;
  osdName: string;
  status: ChannelStatus;
  imageUrl?: string;
  imageFilter?: string;
  imageScale?: number;
  imageFlip?: boolean;
  streamUrl?: string;
  resolution: string;
  fps: number;
  bitrateKbps: number;
  codec: 'H.265' | 'H.264' | 'MJPEG';
  ptzEnabled: boolean;
  audioEnabled: boolean;
  hasMotion?: boolean;
  brightness?: number;
  contrast?: number;
  saturation?: number;
  ivsEnabled?: boolean;
  mapX?: number;
  mapY?: number;
}

export interface Device {
  id: string;
  groupId: string;
  name: string;
  ip: string;
  port: number;
  rtspPort: number;
  username: string;
  password?: string;
  type: 'DVR Inteligente' | 'DVR' | 'NVR' | 'Câmera IP';
  model: string;
  serialNumber: string;
  connectionType: 'IP/Domínio' | 'URL Direta' | 'Cloud';
  connectionMode?: 'ip' | 'auto_register' | 'domain' | 'alt_ip' | 'cloud';
  autoRegisterId?: string;
  ddnsDomain?: string;
  altIp?: string;
  cloudId?: string;
  webPort?: number;
  autoConnect?: boolean;
  compatibilityMode?: boolean;
  preferredBrowser?: 'Internet Explorer' | 'Google Chrome' | 'Microsoft Edge' | 'Mozilla Firefox';
  protocol: 'Intelbras' | 'ONVIF' | 'RTSP' | 'HTTP/MP4';
  status: 'online' | 'connecting' | 'offline';
  channels: Channel[];
}

export interface DeviceGroup {
  id: string;
  name: string;
  expanded: boolean;
}

export type GridSplit = 1 | 4 | 6 | 8 | 9 | 16 | 25 | 36 | 49 | 64;

export interface FavoriteLayout {
  id: string;
  name: string;
  mode: 'view' | 'tour';
  split: GridSplit;
  slots: (string | null)[];
  tourIntervalSec?: number;
}

export interface PtzTransform {
  zoom: number;
  panX: number;
  panY: number;
}

export type RecordingType = 'regular' | 'motion' | 'alarm' | 'smart' | 'pos';

export interface RecordingSegment {
  id: string;
  channelId: string;
  date: string;
  startSec: number;
  endSec: number;
  type: RecordingType;
}

export type AlarmWorkflowStatus = 'pendente' | 'ignorado' | 'em_analise' | 'verificado' | 'falso';

export interface AlarmEvent {
  id: string;
  number: number;
  timestamp: string;
  endTimestamp?: string;
  date: string;
  timeSec: number;
  deviceId: string;
  deviceName: string;
  channelId: string;
  channelName: string;
  alarmName: string;
  type: 'motion' | 'alarm' | 'offline' | 'line_cross' | 'tamper';
  severity: 'alta' | 'media' | 'baixa';
  message: string;
  status: AlarmWorkflowStatus;
  keep?: boolean;
  comments?: string;
  snapshotUrl?: string;
}

export interface MediaClip {
  id: string;
  title: string;
  channelName: string;
  kind: 'snapshot' | 'clip' | 'plate';
  createdAt: string;
  date: string;
  durationSec?: number;
  sizeLabel: string;
  thumbnailUrl?: string;
  videoUrl?: string;
}

export type ScheduleCellType = 'regular' | 'motion' | 'alarm' | 'smart' | 'none';

export interface LogEntry {
  id: string;
  timestamp: string;
  user: string;
  category: 'Sistema' | 'Reprodução' | 'Dispositivo' | 'Alarme' | 'Usuário';
  action: string;
  detail: string;
}

export interface UserAccount {
  id: string;
  username: string;
  name: string;
  role: 'Administrador' | 'Operador' | 'Visualizador';
  email: string;
  active: boolean;
  lastAccess: string;
}

export interface SystemSettings {
  streamPreference: 'extra' | 'main';
  hardwareDecode: boolean;
  videoBufferEnabled: boolean;
  lowRamMode: boolean;
  maxLiveFps: 15 | 25 | 30;
  preloadBufferSec: 1 | 2 | 4;
  storagePath: string;
  storageQuotaGb: number;
  overwriteOld: boolean;
  defaultSplit: GridSplit;
  autoReconnect: boolean;
  language: 'pt-BR';
  muteOnStart: boolean;
  showOsd: boolean;
  showBitrateOnTile: boolean;
  alarmSoundEnabled: boolean;
  alarmAutoPopup: boolean;
  // Classic SIM Next System Config fields
  logRetentionMode: 'tempo' | 'quantidade';
  logRetentionCount: number;
  instantReplayMin: number;
  liveAspectRatio: 'Tela Cheia' | 'Original' | '16:9' | '4:3';
  playbackAspectRatio: 'Original' | 'Tela Cheia' | '16:9' | '4:3';
  rememberLastView: boolean;
  autoLogin: boolean;
  startWithOs: boolean;
  requirePasswordOnExit: boolean;
  alertUnsyncedDevice: boolean;
  pinChannelToolbar: boolean;
  timeSyncEnabled: boolean;
  timeSyncAt: string;
  timeFormat: '24 Horas' | '12 Horas';
  defaultDeviceUser: string;
  defaultDevicePassword: string;
  adminPassword: string;
  smtpServer: string;
  smtpPort: number;
  smtpEmail: string;
}

export interface LocalVideoAsset {
  id: string;
  name: string;
  url: string;
  durationSec: number;
  sizeBytes: number;
  channelId?: string;
  loadedAt: string;
}
