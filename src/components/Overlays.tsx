import React, { useState } from 'react';
import { Activity, CheckCircle2, Eye, EyeOff, KeyRound, Lock, RefreshCw, Unlock, X } from 'lucide-react';
import { Device, DeviceGroup } from '../types/vms';
import { getDesktopBridge } from '../utils/desktopBridge';

/* ----------------------------- Lock Screen -------------------------------- */
export const LockScreenModal: React.FC<{ onUnlock: () => void }> = ({ onUnlock }) => {
  return (
    <div className="fixed inset-0 z-50 bg-[#1a1f24]/95 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-[340px] bg-[#2a2f35] border border-[#49525e] border-t-[3px] border-t-[#009944] rounded-[3px] p-6 text-white shadow-2xl">
        <div className="flex items-center gap-2.5 mb-3">
          <Lock className="w-5 h-5 text-[#5ad67c]" />
          <h2 className="text-[15px] font-bold">Tela em Pausa</h2>
        </div>
        <p className="text-[11.5px] text-[#cbd5e1] mb-4">
          Entrar e sair da visualização não exige senha. A senha só é solicitada para alterações de configuração.
        </p>
        <button
          type="button"
          onClick={onUnlock}
          className="w-full py-2 bg-[#009944] hover:bg-[#00b04e] text-white font-semibold text-[12px] rounded-[2px] flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Unlock className="w-4 h-4" /> Voltar ao Monitoramento
        </button>
      </div>
    </div>
  );
};

/* ----------------------- Password Gate for Alterations -------------------- */
export const PasswordGateModal: React.FC<{
  actionLabel: string;
  expectedPassword: string;
  hideRememberOption?: boolean;
  onConfirm: (unlockSession: boolean) => void;
  onCancel: () => void;
}> = ({ actionLabel, expectedPassword, hideRememberOption = false, onConfirm, onCancel }) => {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [rememberSession, setRememberSession] = useState(true);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (value === expectedPassword) {
      onConfirm(rememberSession);
      return;
    }
    setError('Senha incorreta. Tente novamente.');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[360px] bg-[#eceeef] border border-[#8c949c] rounded-[3px] shadow-2xl overflow-hidden text-[#1f2428]"
      >
        <div className="px-3.5 py-2 bg-[#2b2f33] text-white border-b-2 border-[#009944] flex items-center justify-between">
          <span className="flex items-center gap-2 text-[12.5px] font-bold">
            <KeyRound className="w-4 h-4 text-[#5ad67c]" /> Autorização de Alteração
          </span>
          <button type="button" onClick={onCancel} className="text-white/70 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-[12px]">
          <p className="text-[#353d44]">
            Informe a senha da conta <strong>gestaotimp@gmail.com</strong> para continuar:
            <br />
            <span className="text-[11px] text-[#5c646c]">{actionLabel}</span>
          </p>

          <div>
            <input
              type="password"
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                setError('');
              }}
              placeholder="Digite a senha"
              autoFocus
              className="w-full h-[32px] px-2.5 bg-[#4f5963] text-white placeholder:text-white/60 border border-[#3d454d] rounded-[2px] text-[12px] focus:outline-none focus:border-[#009944]"
            />
            {error && <div className="text-[11px] text-[#b91c1c] font-medium mt-1">{error}</div>}
          </div>

          {!hideRememberOption && (
            <label className="flex items-center gap-2 text-[11px] text-[#4b5563] cursor-pointer">
              <input
                type="checkbox"
                checked={rememberSession}
                onChange={(e) => setRememberSession(e.target.checked)}
                className="accent-[#009944]"
              />
              Manter desbloqueado para alterações nesta sessão
            </label>
          )}
        </div>

        <div className="px-4 py-2 bg-[#dfe3e6] border-t border-[#c4c9ce] flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 bg-[#f4f5f6] hover:bg-white border border-[#b4b9be] text-[11.5px] font-medium rounded-[2px] cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="px-4 py-1.5 bg-[#009944] hover:bg-[#007a37] text-white text-[11.5px] font-semibold rounded-[2px] cursor-pointer"
          >
            Confirmar
          </button>
        </div>
      </form>
    </div>
  );
};

/* ------------------------- Performance Monitor ---------------------------- */
export const PerformanceModal: React.FC<{
  activeTiles: number;
  deviceCount: number;
  onClose: () => void;
}> = ({ activeTiles, deviceCount, onClose }) => {
  const [fps, setFps] = useState(60);
  const [memMb, setMemMb] = useState<number | null>(null);

  React.useEffect(() => {
    let frames = 0;
    let last = performance.now();
    let raf = 0;
    const loop = (now: number) => {
      frames++;
      if (now - last >= 500) {
        setFps(Math.round((frames * 1000) / (now - last)));
        frames = 0;
        last = now;
        const mem = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
        if (mem) {
          setMemMb(Math.round(mem.usedJSHeapSize / (1024 * 1024)));
        }
      }
      raf = window.requestAnimationFrame(loop);
    };
    raf = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="fixed top-[54px] right-3 z-40 w-[268px] bg-[#252a30] border border-[#49525e] border-t-[2px] border-t-[#009944] rounded-[2px] shadow-xl text-white p-3">
      <div className="flex items-center justify-between mb-2.5">
        <span className="flex items-center gap-1.5 text-[12px] font-bold">
          <Activity className="w-3.5 h-3.5 text-[#5ad67c]" /> Desempenho da Interface
        </span>
        <button type="button" onClick={onClose} className="text-white/60 hover:text-white cursor-pointer">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2 text-[11px]">
        <div className="bg-[#1b1f24] p-2 rounded-[2px]">
          <div className="text-[#9ca3af] text-[10px]">Taxa de quadros</div>
          <div className="font-mono tabular-nums text-[16px] font-bold text-[#5ad67c]">{fps} FPS</div>
        </div>
        <div className="bg-[#1b1f24] p-2 rounded-[2px]">
          <div className="text-[#9ca3af] text-[10px]">Memória JS</div>
          <div className="font-mono tabular-nums text-[16px] font-bold text-white">
            {memMb !== null ? `${memMb} MB` : 'Leve'}
          </div>
        </div>
        <div className="bg-[#1b1f24] p-2 rounded-[2px]">
          <div className="text-[#9ca3af] text-[10px]">Canais ativos</div>
          <div className="font-mono tabular-nums text-[14px] font-semibold">{activeTiles}</div>
        </div>
        <div className="bg-[#1b1f24] p-2 rounded-[2px]">
          <div className="text-[#9ca3af] text-[10px]">Dispositivos</div>
          <div className="font-mono tabular-nums text-[14px] font-semibold">{deviceCount}</div>
        </div>
      </div>
    </div>
  );
};

/* ------------------------- Add / Edit Device Modal ------------------------ */

export interface DeviceFormPayload {
  id?: string;
  name: string;
  connectionMode: 'ip' | 'auto_register' | 'domain' | 'alt_ip' | 'cloud';
  ip: string;
  autoRegisterId: string;
  ddnsDomain: string;
  altIp: string;
  cloudId: string;
  port: number;
  webPort: number;
  rtspPort: number;
  username: string;
  password: string;
  groupId: string;
  autoConnect: boolean;
  compatibilityMode: boolean;
  preferredBrowser: 'Internet Explorer' | 'Google Chrome' | 'Microsoft Edge' | 'Mozilla Firefox';
  type: Device['type'];
  model: string;
  serialNumber: string;
  connectionType: Device['connectionType'];
  protocol: Device['protocol'];
  channelsCount: number;
  streamUrl: string;
}

const CONNECTION_TABS: Array<{
  id: DeviceFormPayload['connectionMode'];
  label: string;
}> = [
  { id: 'ip', label: 'IP' },
  { id: 'auto_register', label: 'Registro Aut.' },
  { id: 'domain', label: 'Domínio' },
  { id: 'alt_ip', label: 'IP Alternativo' },
  { id: 'cloud', label: 'Intelbras Cloud' },
];

export const DeviceFormModal: React.FC<{
  device: Device | null;
  groups: DeviceGroup[];
  defaultUser?: string;
  defaultPassword?: string;
  onSave: (data: DeviceFormPayload) => void;
  onClose: () => void;
}> = ({ device, groups, defaultUser = 'admin', defaultPassword = '', onSave, onClose }) => {
  const initialMode: DeviceFormPayload['connectionMode'] =
    device?.connectionMode ||
    (device?.connectionType === 'Cloud' ? 'cloud' : 'ip');

  const [mode, setMode] = useState<DeviceFormPayload['connectionMode']>(initialMode);
  const [name, setName] = useState(device?.name || '');
  const [ip, setIp] = useState(device?.ip || '');
  const [autoRegisterId, setAutoRegisterId] = useState(device?.autoRegisterId || '');
  const [ddnsDomain, setDdnsDomain] = useState(device?.ddnsDomain || '');
  const [altIp, setAltIp] = useState(device?.altIp || '');
  const [cloudId, setCloudId] = useState(device?.cloudId || device?.serialNumber || '');
  const [port, setPort] = useState(device?.port || 37777);
  const [webPort, setWebPort] = useState(device?.webPort || 34567);
  const [username, setUsername] = useState(device?.username || defaultUser);
  const [password, setPassword] = useState(device?.password || defaultPassword);
  const [showPassword, setShowPassword] = useState(false);
  const [groupId, setGroupId] = useState(device?.groupId || groups[0]?.id || 'grp-padrao');
  const [autoConnect, setAutoConnect] = useState(device?.autoConnect ?? true);
  const [compatibilityMode, setCompatibilityMode] = useState(device?.compatibilityMode ?? false);
  const [preferredBrowser, setPreferredBrowser] = useState<DeviceFormPayload['preferredBrowser']>(
    device?.preferredBrowser || 'Internet Explorer'
  );
  const [testFeedback, setTestFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);

  const getPrimaryAddress = () => {
    if (mode === 'ip') return ip.trim();
    if (mode === 'auto_register') return autoRegisterId.trim();
    if (mode === 'domain') return ddnsDomain.trim();
    if (mode === 'alt_ip') return altIp.trim();
    return cloudId.trim();
  };

  const handleTestConnection = async () => {
    const addr = getPrimaryAddress();
    if (!name.trim()) {
      setTestFeedback({ ok: false, text: 'Preencha o Nome do dispositivo.' });
      return;
    }
    if (!addr) {
      const label =
        mode === 'ip'
          ? 'IP Principal'
          : mode === 'auto_register'
          ? 'ID Registro Automático'
          : mode === 'domain'
          ? 'Domínio DDNS'
          : mode === 'alt_ip'
          ? 'IP Alternativo'
          : 'ID (Cloud)';
      setTestFeedback({ ok: false, text: `Preencha o campo ${label}.` });
      return;
    }
    if (!username.trim() || !password) {
      setTestFeedback({ ok: false, text: 'Informe Usuário e Senha do DVR.' });
      return;
    }

    const desktop = getDesktopBridge();
    if (desktop && mode !== 'cloud') {
      setTesting(true);
      setTestFeedback({ ok: true, text: `Testando portas em ${addr} (${port}, 554 RTSP, ${webPort || 80})...` });
      try {
        const res = await desktop.testDevice({
          ip: addr,
          port: Number(port) || 37777,
          rtspPort: device?.rtspPort || 554,
          webPort: Number(webPort) || 80,
        });
        const portSummary = res.ports
          ? Object.values(res.ports)
              .map((p) => `${p.port}:${p.open ? 'OK' : 'OFF'}`)
              .join(' · ')
          : '';
        setTestFeedback({
          ok: res.ok,
          text: `${res.message}${portSummary ? ` [${portSummary}]` : ''}`,
        });
      } catch (err) {
        setTestFeedback({
          ok: false,
          text: err instanceof Error ? err.message : 'Falha ao testar conexão TCP.',
        });
      } finally {
        setTesting(false);
      }
      return;
    }

    if (mode === 'cloud') {
      setTestFeedback({
        ok: false,
        text: 'Intelbras Cloud (P2P) usa túnel proprietário. Para vídeo no MVideo Security use IP/DDNS com RTSP (554).',
      });
      return;
    }

    setTestFeedback({
      ok: true,
      text: `Dados salvos (${addr}:${Number(port) || 37777}). Teste real TCP/RTSP roda no aplicativo Desktop (.EXE).`,
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const addr = getPrimaryAddress();
    if (!name.trim() || !addr || !username.trim()) {
      handleTestConnection();
      return;
    }

    const connectionType: Device['connectionType'] =
      mode === 'cloud' ? 'Cloud' : 'IP/Domínio';

    onSave({
      id: device?.id,
      name: name.trim(),
      connectionMode: mode,
      ip: mode === 'ip' ? ip.trim() : addr,
      autoRegisterId: autoRegisterId.trim(),
      ddnsDomain: ddnsDomain.trim(),
      altIp: altIp.trim(),
      cloudId: cloudId.trim(),
      port: Number(port) || 37777,
      webPort: Number(webPort) || 34567,
      rtspPort: device?.rtspPort || 554,
      username: username.trim(),
      password,
      groupId,
      autoConnect,
      compatibilityMode,
      preferredBrowser,
      type: device?.type || 'DVR Inteligente',
      model: device?.model || 'DVR',
      serialNumber: cloudId.trim() || device?.serialNumber || '',
      connectionType,
      protocol: device?.protocol || 'Intelbras',
      channelsCount: device?.channels.length || 16,
      streamUrl: device?.channels[0]?.streamUrl || '',
    });
  };

  const activeInputCls =
    'w-full h-[26px] px-2 bg-[#4e5964] text-white border border-[#3e4750] text-[12px] focus:outline-none focus:border-[#56a92e]';
  const disabledInputCls =
    'w-full h-[26px] px-2 bg-[#8f969e] text-white/90 border border-[#7c838b] text-[12px] cursor-not-allowed';
  const activeLabelCls =
    'w-[168px] shrink-0 px-2.5 h-[26px] flex items-center bg-[#d7dadc] border border-[#b8bec4] text-[11.5px] text-[#1f2428]';
  const disabledLabelCls =
    'w-[168px] shrink-0 px-2.5 h-[26px] flex items-center bg-[#d7dadc] border border-[#b8bec4] text-[11.5px] text-[#6d747b]';

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[540px] bg-[#d4d6d8] border border-[#8e959c] rounded-[2px] shadow-2xl overflow-hidden text-[#1f2428]"
      >
        {/* Title bar */}
        <div className="px-3.5 py-2 bg-[#2b2f33] text-white border-b-2 border-[#009944] flex items-center justify-between">
          <span className="text-[12.5px] font-bold">
            {device ? 'Editar Dispositivo' : 'Adicionar Dispositivo'}
          </span>
          <button type="button" onClick={onClose} className="text-white/75 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 5 Connection Mode Tabs matching SIM Next screenshot */}
        <div className="flex items-stretch bg-[#d4d6d8] border-b border-[#b0b6bc] gap-[2px] px-[2px] pt-[2px]">
          {CONNECTION_TABS.map((tab) => {
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setMode(tab.id);
                  setTestFeedback(null);
                }}
                className={`flex-1 h-[28px] px-1.5 text-[11.5px] font-semibold cursor-pointer transition-colors border-b-[3px] whitespace-nowrap ${
                  active
                    ? 'bg-[#c5d4b9] text-[#1f2428] border-[#5aa632]'
                    : 'bg-[#8d97a0] hover:bg-[#9aa4ad] text-[#1f2428] border-transparent'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Exact DVR Fields Table */}
        <div className="px-8 py-5 flex flex-col gap-[3px]">
          {/* Nome do dispositivo* */}
          <div className="flex items-center gap-[2px]">
            <label className={activeLabelCls}>Nome do dispositivo*</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: ADM_NOVO 1.35"
              className="flex-1 h-[26px] px-2 bg-[#798998] text-white placeholder:text-white/60 border border-[#5f6f7e] text-[12px] focus:outline-none focus:border-[#56a92e]"
            />
          </div>

          {/* IP Principal: */}
          <div className="flex items-center gap-[2px]">
            <label className={mode === 'ip' ? activeLabelCls : disabledLabelCls}>IP Principal:</label>
            <input
              disabled={mode !== 'ip'}
              required={mode === 'ip'}
              value={ip}
              onChange={(e) => setIp(e.target.value)}
              placeholder={mode === 'ip' ? '192.168.1.35' : ''}
              className={`flex-1 font-mono ${mode === 'ip' ? activeInputCls : disabledInputCls}`}
            />
          </div>

          {/* ID Registro Automático */}
          <div className="flex items-center gap-[2px] relative">
            <label className={mode === 'auto_register' ? activeLabelCls : disabledLabelCls}>
              ID Registro Automático
            </label>
            <input
              disabled={mode !== 'auto_register'}
              required={mode === 'auto_register'}
              value={autoRegisterId}
              onChange={(e) => setAutoRegisterId(e.target.value)}
              className={`flex-1 font-mono ${mode === 'auto_register' ? activeInputCls : disabledInputCls}`}
            />
            <button
              type="button"
              onClick={() => {
                if (mode === 'auto_register') {
                  setTestFeedback({ ok: true, text: 'Pronto para receber ID do Registro Automático.' });
                }
              }}
              title="Atualizar ID"
              className="absolute -right-6 p-0.5 text-[#4e5964] hover:text-[#1f2428] cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Domínio DDNS */}
          <div className="flex items-center gap-[2px]">
            <label className={mode === 'domain' ? activeLabelCls : disabledLabelCls}>Domínio DDNS</label>
            <input
              disabled={mode !== 'domain'}
              required={mode === 'domain'}
              value={ddnsDomain}
              onChange={(e) => setDdnsDomain(e.target.value)}
              placeholder={mode === 'domain' ? 'exemplo.ddns-intelbras.com.br' : ''}
              className={`flex-1 ${mode === 'domain' ? activeInputCls : disabledInputCls}`}
            />
          </div>

          {/* IP Alternativo */}
          <div className="flex items-center gap-[2px]">
            <label className={mode === 'alt_ip' ? activeLabelCls : disabledLabelCls}>IP Alternativo</label>
            <input
              disabled={mode !== 'alt_ip'}
              required={mode === 'alt_ip'}
              value={altIp}
              onChange={(e) => setAltIp(e.target.value)}
              placeholder={mode === 'alt_ip' ? '192.168.1.36' : ''}
              className={`flex-1 font-mono ${mode === 'alt_ip' ? activeInputCls : disabledInputCls}`}
            />
          </div>

          {/* ID (Cloud) */}
          <div className="flex items-center gap-[2px]">
            <label className={mode === 'cloud' ? activeLabelCls : disabledLabelCls}>ID (Cloud)</label>
            <input
              disabled={mode !== 'cloud'}
              required={mode === 'cloud'}
              value={cloudId}
              onChange={(e) => setCloudId(e.target.value)}
              placeholder={mode === 'cloud' ? 'Ex.: DGR0000000000' : ''}
              className={`flex-1 font-mono ${mode === 'cloud' ? activeInputCls : disabledInputCls}`}
            />
          </div>

          {/* Porta de Serviço* */}
          <div className="flex items-center gap-[2px]">
            <label className={activeLabelCls}>Porta de Serviço*</label>
            <input
              type="number"
              required
              value={port}
              onChange={(e) => setPort(Number(e.target.value))}
              className={`flex-1 font-mono ${activeInputCls}`}
            />
          </div>

          {/* Porta Web */}
          <div className="flex items-center gap-[2px]">
            <label className={activeLabelCls}>Porta Web</label>
            <input
              type="number"
              value={webPort}
              onChange={(e) => setWebPort(Number(e.target.value))}
              className={`flex-1 font-mono ${activeInputCls}`}
            />
          </div>

          {/* Usuário* */}
          <div className="flex items-center gap-[2px]">
            <label className={activeLabelCls}>Usuário*</label>
            <input
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className={`flex-1 ${activeInputCls}`}
            />
          </div>

          {/* Senha* */}
          <div className="flex items-center gap-[2px]">
            <label className={activeLabelCls}>Senha*</label>
            <div className="flex-1 relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={`${activeInputCls} pr-7`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-white/80 hover:text-white cursor-pointer"
                title={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
              >
                {showPassword ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          {/* Grupo */}
          <div className="flex items-center gap-[2px]">
            <label className={activeLabelCls}>Grupo</label>
            <select
              value={groupId}
              onChange={(e) => setGroupId(e.target.value)}
              className={`flex-1 ${activeInputCls}`}
            >
              {groups.map((g) => (
                <option key={g.id} value={g.id} className="bg-[#3d464f] text-white">
                  {g.name}
                </option>
              ))}
            </select>
          </div>

          {/* Conexão Automática */}
          <div className="flex items-center gap-[2px]">
            <label className={activeLabelCls}>Conexão Automática</label>
            <select
              value={autoConnect ? 'enabled' : 'disabled'}
              onChange={(e) => setAutoConnect(e.target.value === 'enabled')}
              className={`flex-1 ${activeInputCls}`}
            >
              <option value="enabled" className="bg-[#3d464f] text-white">Habilitado</option>
              <option value="disabled" className="bg-[#3d464f] text-white">Desabilitado</option>
            </select>
          </div>

          {/* Modo de Compatibilidade */}
          <div className="flex items-center gap-[2px]">
            <label className={activeLabelCls}>Modo de Compatibilidade</label>
            <select
              value={compatibilityMode ? 'enabled' : 'disabled'}
              onChange={(e) => setCompatibilityMode(e.target.value === 'enabled')}
              className={`flex-1 ${activeInputCls}`}
            >
              <option value="disabled" className="bg-[#3d464f] text-white">Desabilitado</option>
              <option value="enabled" className="bg-[#3d464f] text-white">Habilitado</option>
            </select>
          </div>

          {/* Navegador Favorito */}
          <div className="flex items-center gap-[2px]">
            <label className={activeLabelCls}>Navegador Favorito</label>
            <select
              value={preferredBrowser}
              onChange={(e) =>
                setPreferredBrowser(e.target.value as DeviceFormPayload['preferredBrowser'])
              }
              className={`flex-1 ${activeInputCls}`}
            >
              <option value="Internet Explorer" className="bg-[#3d464f] text-white">Internet Explorer</option>
              <option value="Google Chrome" className="bg-[#3d464f] text-white">Google Chrome</option>
              <option value="Microsoft Edge" className="bg-[#3d464f] text-white">Microsoft Edge</option>
              <option value="Mozilla Firefox" className="bg-[#3d464f] text-white">Mozilla Firefox</option>
            </select>
          </div>

          {testFeedback && (
            <div
              className={`mt-2 px-2.5 py-1.5 text-[11px] rounded-[2px] border flex items-center gap-1.5 ${
                testFeedback.ok
                  ? 'bg-[#f0fdf4] border-[#86efac] text-[#14532d]'
                  : 'bg-[#fef2f2] border-[#fca5a5] text-[#991b1b]'
              }`}
            >
              {testFeedback.ok && <CheckCircle2 className="w-3.5 h-3.5 text-[#16a34a] shrink-0" />}
              <span>{testFeedback.text}</span>
            </div>
          )}
        </div>

        {/* Bottom 3-button bar matching SIM Next screenshot */}
        <div className="px-2 pb-2 grid grid-cols-3 gap-1.5 bg-[#d4d6d8]">
          <button
            type="button"
            onClick={handleTestConnection}
            disabled={testing}
            className="h-[28px] bg-[#eceeef] hover:bg-white disabled:opacity-60 border border-[#b4b9be] rounded-[2px] text-[11.5px] font-medium text-[#1f2428] cursor-pointer"
          >
            {testing ? 'Testando...' : 'Testar Conexão'}
          </button>
          <button
            type="submit"
            className="h-[28px] bg-[#eceeef] hover:bg-white border border-[#b4b9be] rounded-[2px] text-[11.5px] font-medium text-[#1f2428] cursor-pointer"
          >
            Salvar
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-[28px] bg-[#eceeef] hover:bg-white border border-[#b4b9be] rounded-[2px] text-[11.5px] font-medium text-[#1f2428] cursor-pointer"
          >
            Cancelar
          </button>
        </div>
      </form>
    </div>
  );
};
