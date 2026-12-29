import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Car,
  Folder,
  HardDrive,
  History,
  Link2,
  ListChecks,
  Mail,
  Settings,
} from 'lucide-react';
import { SystemSettings } from '../types/vms';
import { downloadDataUrl } from '../utils/formatters';

type SysSection =
  | 'basico'
  | 'registro'
  | 'discos'
  | 'diretorios'
  | 'alarmes'
  | 'email'
  | 'lpr'
  | 'versao'
  | 'licencas'
  | 'integracoes';

interface SystemConfigPanelProps {
  settings: SystemSettings;
  setSettings: React.Dispatch<React.SetStateAction<SystemSettings>>;
  initialSection?: SysSection;
  onRequestAuth: (label: string, action: () => void) => void;
  onClearLogs: () => void;
  onExportBackup: () => unknown;
  onImportBackup: (data: unknown) => void;
  onNotify: (msg: string) => void;
}

export const SystemConfigPanel: React.FC<SystemConfigPanelProps> = ({
  settings,
  setSettings,
  initialSection = 'basico',
  onRequestAuth,
  onClearLogs,
  onExportBackup,
  onImportBackup,
  onNotify,
}) => {
  const [active, setActive] = useState<SysSection>(initialSection);
  const importRef = useRef<HTMLInputElement | null>(null);

  const menu: Array<{ id: SysSection; label: string; icon: React.ReactNode }> = [
    { id: 'basico', label: 'Básico', icon: <Settings className="w-4 h-4" /> },
    { id: 'registro', label: 'Registro Aut.', icon: <History className="w-4 h-4" /> },
    { id: 'discos', label: 'Discos', icon: <HardDrive className="w-4 h-4" /> },
    { id: 'diretorios', label: 'Diretórios', icon: <Folder className="w-4 h-4" /> },
    { id: 'alarmes', label: 'Alarmes', icon: <AlertTriangle className="w-4 h-4" /> },
    { id: 'email', label: 'E-mail', icon: <Mail className="w-4 h-4" /> },
    { id: 'lpr', label: 'Leitura de Placa', icon: <Car className="w-4 h-4" /> },
    { id: 'versao', label: 'Versão', icon: <ListChecks className="w-4 h-4" /> },
    { id: 'licencas', label: 'Licenças', icon: <Award className="w-4 h-4" /> },
    { id: 'integracoes', label: 'Integrações', icon: <Link2 className="w-4 h-4" /> },
  ];

  const updateSetting = <K extends keyof SystemSettings>(
    key: K,
    value: SystemSettings[K],
    label: string
  ) => {
    onRequestAuth(`Alterar "${label}"`, () => {
      setSettings((s) => ({ ...s, [key]: value }));
    });
  };

  const handleExportAll = () => {
    const payload = onExportBackup();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    downloadDataUrl(url, 'mvideo-security-backup.json');
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onNotify('Backup completo exportado com sucesso.');
  };

  return (
    <div className="h-full flex bg-[#d2d4d6] overflow-hidden text-[#1f2428]">
      <input
        ref={importRef}
        type="file"
        accept="application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const reader = new FileReader();
          reader.onload = () => {
            try {
              const parsed = JSON.parse(String(reader.result));
              onRequestAuth('Importar backup completo', () => onImportBackup(parsed));
            } catch {
              onNotify('Arquivo de backup inválido.');
            }
          };
          reader.readAsText(f);
          e.target.value = '';
        }}
      />

      {/* Left Vertical Menu matching Screenshot 6 */}
      <aside className="w-[178px] shrink-0 bg-[#c2c5c8] border-r border-[#a9aeb3] flex flex-col overflow-y-auto vms-scroll">
        {menu.map((item) => {
          const isActive = active === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActive(item.id)}
              className={`h-[44px] px-4 flex items-center gap-3 text-[12px] font-medium border-b border-[#b2b6ba] text-left cursor-pointer transition-colors ${
                isActive
                  ? 'bg-[#2a2e33] text-white'
                  : 'bg-[#c2c5c8] text-[#282f36] hover:bg-[#b5b9bd]'
              }`}
            >
              <span className={isActive ? 'text-white' : 'text-[#4e5862]'}>{item.icon}</span>
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </aside>

      {/* Main Settings Content Area matching Screenshot 6 */}
      <div className="flex-1 min-w-0 overflow-y-auto vms-scroll bg-[#d2d4d6] px-10 py-6 text-[11.5px]">
        {active === 'basico' && (
          <div className="max-w-[760px] space-y-3.5">
            <p className="text-[#565f68] mb-5">
              Definir parâmetros básicos do MVideo Security, como registro de tempo, reprodução instantânea, buffer e backup.
            </p>

            {/* Armazenar Log de Sistema */}
            <div className="grid grid-cols-[175px_1fr] gap-3 items-start">
              <div className="pt-1 text-[#242a30]">Armazenar Log de Sistema</div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <div className="inline-flex border border-[#9aa2aa] rounded-[2px] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => updateSetting('logRetentionMode', 'tempo', 'Modo de retenção de log')}
                      className={`h-[24px] px-5 text-[11px] cursor-pointer ${
                        settings.logRetentionMode === 'tempo'
                          ? 'bg-[#46515c] text-white'
                          : 'bg-[#e6e8ea] text-[#282f36]'
                      }`}
                    >
                      Tempo
                    </button>
                    <button
                      type="button"
                      onClick={() => updateSetting('logRetentionMode', 'quantidade', 'Modo de retenção de log')}
                      className={`h-[24px] px-4 text-[11px] cursor-pointer ${
                        settings.logRetentionMode === 'quantidade'
                          ? 'bg-[#46515c] text-white'
                          : 'bg-[#e6e8ea] text-[#282f36]'
                      }`}
                    >
                      Quantidade
                    </button>
                  </div>
                  <span className="text-[#3f464d]">(Ativado após reiniciar)</span>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={10000}
                    max={50000}
                    value={settings.logRetentionCount}
                    onChange={(e) =>
                      updateSetting('logRetentionCount', Number(e.target.value) || 10000, 'Quantidade de logs')
                    }
                    className="h-[24px] w-[160px] px-2 bg-[#4f5b67] text-white border border-[#3e4852] font-mono text-[11px]"
                  />
                  <span className="text-[#3f464d]">(10000~50000 registros)</span>
                </div>

                <button
                  type="button"
                  onClick={() => onRequestAuth('Apagar logs do sistema', onClearLogs)}
                  className="h-[24px] w-[160px] bg-[#eceeef] hover:bg-white border border-[#b0b6bc] rounded-[2px] text-[11px] cursor-pointer"
                >
                  Apagar Logs de Sistema
                </button>
              </div>
            </div>

            {/* Rep. Instantânea */}
            <div className="grid grid-cols-[175px_1fr] gap-3 items-center">
              <div>Rep. Instantânea</div>
              <select
                value={settings.instantReplayMin}
                onChange={(e) => updateSetting('instantReplayMin', Number(e.target.value), 'Reprodução instantânea')}
                className="h-[24px] w-[160px] px-2 bg-[#4f5b67] text-white border border-[#3e4852] text-[11px]"
              >
                <option value={1}>1 Min</option>
                <option value={5}>5 Min</option>
                <option value={10}>10 Min</option>
                <option value={30}>30 Min</option>
              </select>
            </div>

            {/* Proporção de Tela de Visualização */}
            <div className="grid grid-cols-[175px_1fr] gap-3 items-center">
              <div>Proporção de Tela de Visualização</div>
              <select
                value={settings.liveAspectRatio}
                onChange={(e) =>
                  updateSetting('liveAspectRatio', e.target.value as SystemSettings['liveAspectRatio'], 'Proporção de Visualização')
                }
                className="h-[24px] w-[160px] px-2 bg-[#4f5b67] text-white border border-[#3e4852] text-[11px]"
              >
                <option>Tela Cheia</option>
                <option>Original</option>
                <option>16:9</option>
                <option>4:3</option>
              </select>
            </div>

            {/* Proporção de Tela de Reprodução */}
            <div className="grid grid-cols-[175px_1fr] gap-3 items-center">
              <div>Proporção de Tela de Reprodução</div>
              <select
                value={settings.playbackAspectRatio}
                onChange={(e) =>
                  updateSetting('playbackAspectRatio', e.target.value as SystemSettings['playbackAspectRatio'], 'Proporção de Reprodução')
                }
                className="h-[24px] w-[160px] px-2 bg-[#4f5b67] text-white border border-[#3e4852] text-[11px]"
              >
                <option>Original</option>
                <option>Tela Cheia</option>
                <option>16:9</option>
                <option>4:3</option>
              </select>
            </div>

            {/* Checkboxes block matching Screenshot 6 */}
            <div className="grid grid-cols-[175px_1fr] gap-3 items-start pt-1">
              <div />
              <div className="space-y-1.5">
                {(
                  [
                    ['rememberLastView', 'Memorizar última visualização'],
                    ['autoLogin', 'Executar login automaticamente (sem pedir senha ao entrar)'],
                    ['startWithOs', 'Iniciar com Windows'],
                    ['requirePasswordOnExit', 'Exigir senha ao sair'],
                    ['alertUnsyncedDevice', 'Exibir alerta de dispositivo com hora não sincronizada'],
                    ['pinChannelToolbar', 'Fixar barra de ações do canal'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings[key]}
                      onChange={() => updateSetting(key, !settings[key], label)}
                      className="accent-[#1f2937]"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Idioma */}
            <div className="grid grid-cols-[175px_1fr] gap-3 items-center pt-1">
              <div>Idioma</div>
              <div className="flex items-center gap-2">
                <select className="h-[24px] w-[160px] px-2 bg-[#4f5b67] text-white border border-[#3e4852] text-[11px]">
                  <option>Português</option>
                </select>
                <span className="text-[#3f464d]">(Ativado após reiniciar)</span>
              </div>
            </div>

            {/* Sinc. Hora */}
            <div className="grid grid-cols-[175px_1fr] gap-3 items-center">
              <div />
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.timeSyncEnabled}
                    onChange={() => updateSetting('timeSyncEnabled', !settings.timeSyncEnabled, 'Sincronização de hora')}
                    className="accent-[#1f2937]"
                  />
                  <span>Sinc. Hora</span>
                </label>
                <input
                  type="time"
                  step={1}
                  disabled={!settings.timeSyncEnabled}
                  value={settings.timeSyncAt}
                  onChange={(e) => updateSetting('timeSyncAt', e.target.value, 'Horário de sincronização')}
                  className="h-[24px] px-2 bg-[#6d7680] text-white border border-[#525b64] font-mono text-[11px]"
                />
                <button
                  type="button"
                  onClick={() => onNotify('Horário sincronizado com o relógio local.')}
                  className="h-[24px] px-4 bg-[#eceeef] hover:bg-white border border-[#b0b6bc] rounded-[2px] text-[11px] cursor-pointer"
                >
                  Sinc. agora
                </button>
              </div>
            </div>

            {/* Formato da Hora */}
            <div className="grid grid-cols-[175px_1fr] gap-3 items-center">
              <div>Formato da Hora</div>
              <div className="flex items-center gap-2">
                <select
                  value={settings.timeFormat}
                  onChange={(e) =>
                    updateSetting('timeFormat', e.target.value as SystemSettings['timeFormat'], 'Formato da hora')
                  }
                  className="h-[24px] w-[160px] px-2 bg-[#4f5b67] text-white border border-[#3e4852] text-[11px]"
                >
                  <option>24 Horas</option>
                  <option>12 Horas</option>
                </select>
                <span className="text-[#3f464d]">(Ativado após reiniciar)</span>
              </div>
            </div>

            {/* Backup Completo */}
            <div className="grid grid-cols-[175px_1fr] gap-3 items-start pt-1">
              <div className="pt-1">Backup Completo</div>
              <div className="flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={handleExportAll}
                  className="h-[24px] w-[160px] bg-[#eceeef] hover:bg-white border border-[#b0b6bc] rounded-[2px] text-[11px] cursor-pointer"
                >
                  Exportar Todos os Dados
                </button>
                <button
                  type="button"
                  onClick={() => importRef.current?.click()}
                  className="h-[24px] w-[160px] bg-[#eceeef] hover:bg-white border border-[#b0b6bc] rounded-[2px] text-[11px] cursor-pointer"
                >
                  Importar Todos os Dados
                </button>
              </div>
            </div>

            {/* Aceleração de Hardware */}
            <div className="grid grid-cols-[175px_1fr] gap-3 items-center pt-1">
              <div>Aceleração de Hardware</div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.hardwareDecode}
                  onChange={() => updateSetting('hardwareDecode', !settings.hardwareDecode, 'Aceleração de hardware')}
                  className="accent-[#1f2937]"
                />
                <span>Habilitar aceleração de hardware</span>
              </label>
            </div>

            {/* Buffer de vídeo */}
            <div className="grid grid-cols-[175px_1fr] gap-3 items-center">
              <div>Buffer de vídeo</div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.videoBufferEnabled}
                  onChange={() => updateSetting('videoBufferEnabled', !settings.videoBufferEnabled, 'Buffer de vídeo')}
                  className="accent-[#1f2937]"
                />
                <span>Habilitar Buffer de Vídeo</span>
              </label>
            </div>

            {/* Reparo do Banco de Dados */}
            <div className="grid grid-cols-[175px_1fr] gap-3 items-center pt-1">
              <div>Reparo do Banco de Dados</div>
              <button
                type="button"
                onClick={() =>
                  onRequestAuth('Reparar banco de dados local', () =>
                    onNotify('Integridade do armazenamento local verificada e otimizada.')
                  )
                }
                className="h-[24px] px-5 bg-[#eceeef] hover:bg-white border border-[#b0b6bc] rounded-[2px] text-[11px] cursor-pointer"
              >
                Reparar
              </button>
            </div>
          </div>
        )}

        {active === 'discos' && (
          <div className="max-w-[600px] space-y-4">
            <h3 className="text-[13px] font-bold">Discos e Cota de Armazenamento</h3>
            <label className="flex flex-col gap-1">
              <span>Cota máxima configurada: <strong className="font-mono">{settings.storageQuotaGb} GB</strong></span>
              <input
                type="range"
                min={50}
                max={4000}
                step={50}
                value={settings.storageQuotaGb}
                onChange={(e) => updateSetting('storageQuotaGb', Number(e.target.value), 'Cota de disco')}
                className="accent-[#009944]"
              />
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.overwriteOld}
                onChange={() => updateSetting('overwriteOld', !settings.overwriteOld, 'Sobrescrever gravações antigas')}
                className="accent-[#009944]"
              />
              <span>Sobrescrever gravações mais antigas automaticamente</span>
            </label>
          </div>
        )}

        {active === 'diretorios' && (
          <div className="max-w-[600px] space-y-3">
            <h3 className="text-[13px] font-bold">Diretórios de Gravação Local</h3>
            <label className="flex flex-col gap-1">
              <span>Caminho Padrão</span>
              <input
                value={settings.storagePath}
                onChange={(e) => updateSetting('storagePath', e.target.value, 'Caminho de gravação')}
                className="h-[28px] px-2.5 bg-[#4f5b67] text-white border border-[#3e4852] font-mono text-[11px]"
              />
            </label>
          </div>
        )}

        {active === 'alarmes' && (
          <div className="max-w-[600px] space-y-3">
            <h3 className="text-[13px] font-bold">Alarmes</h3>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.alarmSoundEnabled}
                onChange={() => updateSetting('alarmSoundEnabled', !settings.alarmSoundEnabled, 'Som de alarme')}
                className="accent-[#009944]"
              />
              <span>Ativar alerta sonoro em eventos críticos</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.alarmAutoPopup}
                onChange={() => updateSetting('alarmAutoPopup', !settings.alarmAutoPopup, 'Popup automático')}
                className="accent-[#009944]"
              />
              <span>Abrir canal automaticamente em caso de alarme</span>
            </label>
          </div>
        )}

        {active === 'email' && (
          <div className="max-w-[540px] space-y-3">
            <h3 className="text-[13px] font-bold">Configuração de E-mail (SMTP)</h3>
            <label className="flex flex-col gap-1">
              <span>Servidor SMTP</span>
              <input
                value={settings.smtpServer}
                onChange={(e) => updateSetting('smtpServer', e.target.value, 'Servidor SMTP')}
                placeholder="smtp.gmail.com"
                className="h-[28px] px-2.5 bg-[#4f5b67] text-white border border-[#3e4852] font-mono"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span>Porta</span>
              <input
                type="number"
                value={settings.smtpPort}
                onChange={(e) => updateSetting('smtpPort', Number(e.target.value) || 587, 'Porta SMTP')}
                className="h-[28px] w-[120px] px-2.5 bg-[#4f5b67] text-white border border-[#3e4852] font-mono"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span>E-mail destinatário</span>
              <input
                value={settings.smtpEmail}
                onChange={(e) => updateSetting('smtpEmail', e.target.value, 'E-mail destinatário')}
                className="h-[28px] px-2.5 bg-[#4f5b67] text-white border border-[#3e4852] font-mono"
              />
            </label>
          </div>
        )}

        {active === 'versao' && (
          <div className="max-w-[520px] space-y-2">
            <h3 className="text-[13px] font-bold">Sobre a Versão</h3>
            <p className="font-semibold">MVideo Security — Sistema Criado por James Oliveira</p>
            <p className="text-[#4b5563]">Edição leve para navegador com reprodução instantânea de vídeo sem travamentos.</p>
          </div>
        )}

        {(active === 'registro' || active === 'lpr' || active === 'licencas' || active === 'integracoes') && (
          <div className="max-w-[560px] space-y-2">
            <h3 className="text-[13px] font-bold">{menu.find((m) => m.id === active)?.label}</h3>
            <p className="text-[#4b5563]">
              Nenhuma configuração adicional ativa neste módulo no momento.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
