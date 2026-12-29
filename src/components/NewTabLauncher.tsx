import React from 'react';
import {
  BellRing,
  Camera,
  Cpu,
  Download,
  Eye,
  FileText,
  Film,
  HardDrive,
  Network,
  PlayCircle,
  Radio,
  Settings,
  User,
} from 'lucide-react';
import { TabType } from '../types/vms';

interface LauncherItem {
  label: string;
  type: TabType;
  icon: React.ReactNode;
  hint?: string;
}

interface NewTabLauncherProps {
  onOpenModule: (type: TabType, title: string) => void;
  onNotify?: (msg: string) => void;
}

export const NewTabLauncher: React.FC<NewTabLauncherProps> = ({ onOpenModule }) => {
  const iconCls = 'w-6 h-6 text-white';

  const sections: Array<{ title: string; items: LauncherItem[] }> = [
    {
      title: 'Vigilância',
      items: [
        { label: 'Visualização', type: 'live_view', icon: <Eye className={iconCls} /> },
        { label: 'Reprodução', type: 'playback', icon: <PlayCircle className={iconCls} />, hint: 'Player rápido sem travamentos' },
        { label: 'Mídia', type: 'media', icon: <Film className={iconCls} /> },
        { label: 'Vídeo ao Vivo', type: 'live_video', icon: <Radio className={iconCls} /> },
      ],
    },
    {
      title: 'Avançado',
      items: [
        { label: 'Dispositivos', type: 'devices', icon: <Camera className={iconCls} /> },
        { label: 'Configuração de Dispositivos', type: 'device_config', icon: <Cpu className={iconCls} /> },
        { label: 'Gravação Local', type: 'local_recording', icon: <HardDrive className={iconCls} /> },
        { label: 'Configuração de Alarme', type: 'alarm_config', icon: <BellRing className={iconCls} /> },
        { label: 'Log', type: 'logs', icon: <FileText className={iconCls} /> },
        { label: 'Contas', type: 'accounts', icon: <User className={iconCls} /> },
        { label: 'Configuração de Sistema', type: 'system_config', icon: <Settings className={iconCls} /> },
        { label: 'IP Utility', type: 'ip_utility', icon: <Network className={iconCls} /> },
        { label: 'Atualizar', type: 'updates', icon: <Download className={iconCls} />, hint: 'Atualizar arquivo sem reinstalar e gerar .exe' },
      ],
    },
  ];

  return (
    <div className="h-full w-full bg-[#e9ebed] overflow-y-auto vms-scroll p-2.5 flex flex-col gap-3">
      {sections.map((section) => (
        <section
          key={section.title}
          className="bg-[#f2f3f4] border border-[#cfd3d7] rounded-[2px] flex-1 min-h-[175px] flex flex-col"
        >
          <div className="px-3 py-1.5 bg-[#e2e5e8] border-b border-[#cfd3d7] text-[13px] font-medium text-[#5a636b]">
            {section.title}
          </div>
          <div className="px-5 py-6 flex flex-wrap gap-x-8 gap-y-6 items-start">
            {section.items.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => onOpenModule(item.type, item.label)}
                title={item.hint || item.label}
                className="group flex flex-col items-center gap-2 w-[82px] text-center transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#009944] rounded cursor-pointer hover:-translate-y-0.5"
              >
                <div className="w-[50px] h-[50px] rounded-[7px] flex items-center justify-center shadow-sm transition-colors bg-[#3d4d5c] group-hover:bg-[#007a37] group-active:bg-[#005f2b]">
                  {item.icon}
                </div>
                <span className="text-[11px] leading-tight text-[#2e353b] font-medium">
                  {item.label}
                </span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
};
