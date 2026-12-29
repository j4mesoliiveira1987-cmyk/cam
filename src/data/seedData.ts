import {
  AlarmEvent,
  Channel,
  Device,
  DeviceGroup,
  FavoriteLayout,
  LogEntry,
  MediaClip,
  RecordingSegment,
  ScheduleCellType,
  SystemSettings,
  UserAccount,
} from '../types/vms';

export const CCTV_IMAGES = {
  lobby: '/src/assets/images/cam_lobby_sofas_1798481390498.jpg',
  reception: '/src/assets/images/cam_reception_desk_1798481390999.jpg',
  meeting: '/src/assets/images/cam_meeting_room_1798481390939.jpg',
  warehouse: '/src/assets/images/cam_warehouse_pallets_1798481390744.jpg',
  factoryBw: '/src/assets/images/cam_factory_floor_bw_1798481392308.jpg',
  distribution: '/src/assets/images/cam_distribution_hall_1798481392874.jpg',
};

export const INITIAL_DATE = '2026-12-28';

// Clean initial setup: only Grupo Padrão exists, ready for manual device additions.
export const INITIAL_GROUPS: DeviceGroup[] = [
  { id: 'grp-padrao', name: 'Grupo Padrão', expanded: true },
];

export const INITIAL_DEVICES: Device[] = [];

export const INITIAL_LIVE_SLOTS: (string | null)[] = Array.from({ length: 64 }, () => null);

export const INITIAL_FAVORITES: FavoriteLayout[] = [];

export const INITIAL_ALARMS: AlarmEvent[] = [];

export const INITIAL_MEDIA: MediaClip[] = [];

export const INITIAL_LOGS: LogEntry[] = [];

// Default administrator account requested by user (password 1022 required only to modify settings)
export const INITIAL_USERS: UserAccount[] = [
  {
    id: 'usr-gestao-timp',
    username: 'gestaotimp@gmail.com',
    name: 'Gestão TIMP',
    role: 'Administrador',
    email: 'gestaotimp@gmail.com',
    active: true,
    lastAccess: 'Acesso direto',
  },
];

export const INITIAL_SETTINGS: SystemSettings = {
  streamPreference: 'extra',
  hardwareDecode: false,
  videoBufferEnabled: true,
  lowRamMode: true,
  maxLiveFps: 15,
  preloadBufferSec: 2,
  storagePath: 'C:\\MVideoSecurity\\gravacoes',
  storageQuotaGb: 500,
  overwriteOld: true,
  defaultSplit: 49,
  autoReconnect: true,
  language: 'pt-BR',
  muteOnStart: true,
  showOsd: true,
  showBitrateOnTile: false,
  alarmSoundEnabled: false,
  alarmAutoPopup: false,
  logRetentionMode: 'quantidade',
  logRetentionCount: 10000,
  instantReplayMin: 5,
  liveAspectRatio: 'Tela Cheia',
  playbackAspectRatio: 'Original',
  rememberLastView: false,
  autoLogin: true,
  startWithOs: false,
  requirePasswordOnExit: false,
  alertUnsyncedDevice: true,
  pinChannelToolbar: false,
  timeSyncEnabled: false,
  timeSyncAt: '08:00:00',
  timeFormat: '24 Horas',
  defaultDeviceUser: 'admin',
  defaultDevicePassword: '',
  adminPassword: '1022',
  smtpServer: '',
  smtpPort: 587,
  smtpEmail: 'gestaotimp@gmail.com',
};

export function createDefaultScheduleMatrix(): ScheduleCellType[][] {
  return Array.from({ length: 7 }, (_, day) =>
    Array.from({ length: 24 }, (_, hour) => {
      if (day >= 1 && day <= 5 && hour >= 7 && hour <= 18) return 'regular';
      return 'none';
    })
  );
}

/**
 * Deterministic 24h recording segments generator for channels once added.
 */
export function buildRecordingSegments(channelId: string, date: string): RecordingSegment[] {
  let seed = 0;
  const key = `${channelId}:${date}`;
  for (let i = 0; i < key.length; i++) {
    seed = (seed * 31 + key.charCodeAt(i)) >>> 0;
  }
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const segments: RecordingSegment[] = [];
  const gapStart = Math.floor(rand() * 3600) + 10800;
  segments.push({ id: `${key}-r1`, channelId, date, startSec: 0, endSec: gapStart, type: 'regular' });
  segments.push({ id: `${key}-r2`, channelId, date, startSec: gapStart + 360, endSec: 86400, type: 'regular' });

  for (let i = 0; i < 10; i++) {
    const start = Math.floor(21600 + rand() * 57600);
    const len = 180 + Math.floor(rand() * 720);
    segments.push({ id: `${key}-m-${i}`, channelId, date, startSec: start, endSec: Math.min(86400, start + len), type: 'motion' });
  }
  for (let i = 0; i < 3; i++) {
    const start = Math.floor(25200 + rand() * 50400);
    const len = 120 + Math.floor(rand() * 360);
    segments.push({ id: `${key}-s-${i}`, channelId, date, startSec: start, endSec: Math.min(86400, start + len), type: 'smart' });
  }
  for (let i = 0; i < 2; i++) {
    const start = Math.floor(28800 + rand() * 46800);
    const len = 90 + Math.floor(rand() * 240);
    segments.push({ id: `${key}-a-${i}`, channelId, date, startSec: start, endSec: Math.min(86400, start + len), type: 'alarm' });
  }
  for (let i = 0; i < 2; i++) {
    const start = Math.floor(32400 + rand() * 39600);
    const len = 90 + Math.floor(rand() * 180);
    segments.push({ id: `${key}-p-${i}`, channelId, date, startSec: start, endSec: Math.min(86400, start + len), type: 'pos' });
  }

  return segments.sort((a, b) => a.startSec - b.startSec);
}

export function findChannelById(devices: Device[], channelId: string | null): { device: Device; channel: Channel } | null {
  if (!channelId) return null;
  for (const device of devices) {
    const channel = device.channels.find((c) => c.id === channelId);
    if (channel) return { device, channel };
  }
  return null;
}

export function getAllChannels(devices: Device[]): Array<{ device: Device; channel: Channel }> {
  const result: Array<{ device: Device; channel: Channel }> = [];
  for (const device of devices) {
    for (const channel of device.channels) {
      result.push({ device, channel });
    }
  }
  return result;
}
