import React from 'react';
import {
  Activity,
  Camera,
  Clock,
  Cpu,
  Download,
  Eye,
  FileText,
  Film,
  HardDrive,
  HelpCircle,
  Lock,
  MapPin,
  Maximize2,
  Minimize2,
  PanelLeft,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  Users,
  Video,
  X,
} from 'lucide-react';
import { OpenTab, TabType } from '../types/vms';

interface TopBarProps {
  tabs: OpenTab[];
  activeTabId: string;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onOpenNewTabLauncher: () => void;
  onOpenTabType: (type: TabType, title: string) => void;
  onTogglePerformance: () => void;
  onToggleLock: () => void;
  onToggleFullscreen: () => void;
  onToggleSidebar: () => void;
  isFullscreen: boolean;
  sidebarVisible: boolean;
  pendingAlarmsCount: number;
}

function getTabIcon(type: TabType) {
  const cls = 'w-3.5 h-3.5 shrink-0';
  switch (type) {
    case 'live_view':
      return <Eye className={cls} />;
    case 'playback':
      return <PlayCircle className={cls} />;
    case 'media':
      return <Film className={cls} />;
    case 'alarms':
      return <ShieldAlert className={cls} />;
    case 'emap':
      return <MapPin className={cls} />;
    case 'plans':
      return <RefreshCw className={cls} />;
    case 'live_video':
      return <Video className={cls} />;
    case 'devices':
      return <Camera className={cls} />;
    case 'device_config':
      return <Cpu className={cls} />;
    case 'local_recording':
      return <HardDrive className={cls} />;
    case 'alarm_config':
      return <Clock className={cls} />;
    case 'logs':
      return <FileText className={cls} />;
    case 'accounts':
      return <Users className={cls} />;
    case 'system_config':
      return <Settings className={cls} />;
    case 'ip_utility':
      return <Search className={cls} />;
    case 'updates':
      return <Download className={cls} />;
    case 'help':
      return <HelpCircle className={cls} />;
    default:
      return <Plus className={cls} />;
  }
}

export const TopBar: React.FC<TopBarProps> = ({
  tabs,
  activeTabId,
  onSelectTab,
  onCloseTab,
  onOpenNewTabLauncher,
  onOpenTabType,
  onTogglePerformance,
  onToggleLock,
  onToggleFullscreen,
  onToggleSidebar,
  isFullscreen,
  sidebarVisible,
  pendingAlarmsCount,
}) => {
  return (
    <header className="relative h-[46px] w-full bg-[#2b2f33] text-white flex items-center justify-between border-b-[3px] border-[#009944] shrink-0 select-none z-30">
      {/* Left: Brand + Tabs */}
      <div className="flex items-center h-full min-w-0 flex-1 overflow-x-auto no-scrollbar">
        {/* Brand lockup with custom icon, MVideo Security title and creator credit */}
        <div
          className="flex items-center gap-2.5 px-3 h-full shrink-0 border-r border-white/10"
          title="MVideo Security — Sistema Criado por James Oliveira"
        >
          <div className="w-[32px] h-[32px] rounded-[7px] overflow-hidden shrink-0 shadow-sm bg-[#1f2c3a]">
            <img
              src="/assets/aistudio/image_fc0a3554.png"
              alt="MVideo Security"
              className="w-full h-full object-cover scale-[1.18]"
              draggable={false}
            />
          </div>
          <div className="flex flex-col justify-center leading-none">
            <span className="text-[14px] font-bold tracking-tight text-white whitespace-nowrap">
              MVideo Security
            </span>
            <span className="text-[9.5px] font-normal text-[#cbd5e1] whitespace-nowrap mt-[3px]">
              Sistema Criado por James Oliveira
            </span>
          </div>
        </div>

        {/* + Nova Aba button */}
        <button
          type="button"
          onClick={onOpenNewTabLauncher}
          className={`flex items-center gap-1.5 px-3 h-full text-[12px] font-medium whitespace-nowrap shrink-0 border-r border-white/10 transition-colors cursor-pointer ${
            tabs.find((t) => t.id === activeTabId)?.type === 'new_tab'
              ? 'bg-gradient-to-b from-[#254f2d] to-[#17361c] text-white'
              : 'text-[#e2e5e8] hover:bg-white/10'
          }`}
          title="Abrir nova aba de módulo"
        >
          <span className="w-4 h-4 rounded-full border border-white/70 flex items-center justify-center shrink-0">
            <Plus className="w-2.5 h-2.5" strokeWidth={2.5} />
          </span>
          <span>Nova Aba</span>
        </button>

        {/* Open Workspace Tabs */}
        <div className="flex items-center h-full min-w-0">
          {tabs
            .filter((t) => t.type !== 'new_tab')
            .map((tab) => {
              const isActive = tab.id === activeTabId;
              return (
                <div
                  key={tab.id}
                  onClick={() => onSelectTab(tab.id)}
                  className={`group flex items-center gap-2 px-3 h-full text-[12px] font-medium border-r border-white/10 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-gradient-to-b from-[#26542e] via-[#1c4022] to-[#122b16] text-white shadow-inner'
                      : 'text-[#d4d8dc] hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {getTabIcon(tab.type)}
                  <span>{tab.title}</span>
                  {tab.type === 'alarms' && pendingAlarmsCount > 0 && (
                    <span className="text-[10px] font-mono tabular-nums text-[#fca5a5] ml-0.5">
                      ({pendingAlarmsCount})
                    </span>
                  )}
                  {tab.closable && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCloseTab(tab.id);
                      }}
                      className="ml-1 p-0.5 rounded hover:bg-white/20 text-white/60 hover:text-white transition-colors"
                      title="Fechar aba"
                      aria-label={`Fechar aba ${tab.title}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
        </div>
      </div>

      {/* Right utility icons matching screenshot */}
      <div className="flex items-center h-full px-1.5 gap-0.5 shrink-0 bg-[#2b2f33] border-l border-white/10">
        <button
          type="button"
          onClick={onTogglePerformance}
          className="h-[30px] w-[30px] flex items-center justify-center rounded-sm text-[#e5e7eb] hover:bg-white/12 transition-colors cursor-pointer"
          title="Desempenho e FPS em tempo real"
          aria-label="Desempenho"
        >
          <Activity className="w-[16px] h-[16px]" />
        </button>
        <button
          type="button"
          onClick={() => onOpenTabType('system_config', 'Configuração de Sistema')}
          className="h-[30px] w-[30px] flex items-center justify-center rounded-sm text-[#e5e7eb] hover:bg-white/12 transition-colors cursor-pointer"
          title="Configuração de Sistema"
          aria-label="Configuração de Sistema"
        >
          <Settings className="w-[16px] h-[16px]" />
        </button>
        <button
          type="button"
          onClick={onToggleSidebar}
          className={`h-[30px] w-[30px] flex items-center justify-center rounded-sm transition-colors cursor-pointer ${
            sidebarVisible ? 'text-[#e5e7eb] hover:bg-white/12' : 'text-[#5ad67c] bg-white/10'
          }`}
          title={sidebarVisible ? 'Ocultar painel lateral' : 'Mostrar painel lateral'}
          aria-label="Alternar painel lateral"
        >
          <PanelLeft className="w-[16px] h-[16px]" />
        </button>
        <button
          type="button"
          onClick={onToggleLock}
          className="h-[30px] w-[30px] flex items-center justify-center rounded-sm text-[#e5e7eb] hover:bg-white/12 transition-colors cursor-pointer"
          title="Bloquear tela"
          aria-label="Bloquear tela"
        >
          <Lock className="w-[15px] h-[15px]" />
        </button>
        <button
          type="button"
          onClick={() => onOpenTabType('accounts', 'Contas')}
          className="h-[30px] w-[30px] flex items-center justify-center rounded-sm text-[#e5e7eb] hover:bg-white/12 transition-colors cursor-pointer"
          title="Contas e Operadores"
          aria-label="Contas"
        >
          <Users className="w-[16px] h-[16px]" />
        </button>
        <button
          type="button"
          onClick={() => onOpenTabType('help', 'Ajuda')}
          className="h-[30px] w-[30px] flex items-center justify-center rounded-sm text-[#e5e7eb] hover:bg-white/12 transition-colors cursor-pointer"
          title="Ajuda e atalhos"
          aria-label="Ajuda"
        >
          <HelpCircle className="w-[16px] h-[16px]" />
        </button>
        <button
          type="button"
          onClick={onToggleFullscreen}
          className="h-[30px] w-[30px] flex items-center justify-center rounded-sm text-[#e5e7eb] hover:bg-white/12 transition-colors cursor-pointer"
          title={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
          aria-label="Tela cheia"
        >
          {isFullscreen ? (
            <Minimize2 className="w-[15px] h-[15px]" />
          ) : (
            <Maximize2 className="w-[15px] h-[15px]" />
          )}
        </button>
      </div>
    </header>
  );
};
