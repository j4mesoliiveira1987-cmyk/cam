import React, { useMemo, useState } from 'react';
import {
  Download,
  KeyRound,
  Lock,
  MapPin,
  PlayCircle,
  RefreshCw,
  UserPlus,
  CheckCircle2,
  Unlock,
} from 'lucide-react';
import {
  Device,
  LogEntry,
  ScheduleCellType,
  UserAccount,
} from '../types/vms';
import { getAllChannels } from '../data/seedData';
import { exportCsvFile } from '../utils/formatters';

const ViewHeader: React.FC<{ title: string; subtitle?: string; actions?: React.ReactNode }> = ({
  title,
  subtitle,
  actions,
}) => (
  <div className="px-4 py-2.5 bg-[#e1e4e7] border-b border-[#c1c6cb] flex items-center justify-between gap-4 shrink-0">
    <div className="min-w-0">
      <h2 className="text-[14px] font-bold text-[#1f2428] truncate">{title}</h2>
      {subtitle && <p className="text-[11px] text-[#576069] truncate">{subtitle}</p>}
    </div>
    {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
  </div>
);

/* ---------------------------------- E-map --------------------------------- */
export const EmapView: React.FC<{
  devices: Device[];
  onOpenPlayback: (channelId: string) => void;
}> = ({ devices, onOpenPlayback }) => {
  const mappedChannels = useMemo(
    () => getAllChannels(devices).filter(({ channel }) => channel.mapX !== undefined && channel.mapY !== undefined),
    [devices]
  );
  const [selectedId, setSelectedId] = useState<string | null>(mappedChannels[0]?.channel.id || null);
  const selected = mappedChannels.find((m) => m.channel.id === selectedId);

  return (
    <div className="h-full flex flex-col bg-[#eef0f2] overflow-hidden">
      <ViewHeader title="E-map — Planta Operacional" />
      <div className="flex-1 flex items-center justify-center bg-[#d7dce0] p-4">
        <div className="bg-white border border-[#9aa3ad] p-6 rounded-[2px] text-center text-[12px] text-[#525a62]">
          <MapPin className="w-6 h-6 mx-auto mb-2 opacity-50" />
          {selected ? (
            <button type="button" onClick={() => onOpenPlayback(selected.channel.id)} className="text-[#007a37] font-semibold hover:underline cursor-pointer">
              Abrir {selected.channel.name}
            </button>
          ) : (
            <span>Nenhum dispositivo mapeado.</span>
          )}
        </div>
      </div>
    </div>
  );
};

/* --------------------------------- Planos --------------------------------- */
const DAY_LABELS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const CELL_COLORS: Record<ScheduleCellType, string> = {
  regular: '#16a34a',
  motion: '#eab308',
  alarm: '#dc2626',
  smart: '#ea580c',
  none: '#e5e7eb',
};

export const PlansView: React.FC<{
  devices: Device[];
  schedule: ScheduleCellType[][];
  setSchedule: React.Dispatch<React.SetStateAction<ScheduleCellType[][]>>;
  onNotify: (msg: string) => void;
}> = ({ devices, schedule, setSchedule, onNotify }) => {
  const [brush, setBrush] = useState<ScheduleCellType>('regular');
  const [painting, setPainting] = useState(false);

  const paintCell = (day: number, hour: number) => {
    setSchedule((prev) =>
      prev.map((row, d) => (d === day ? row.map((cell, h) => (h === hour ? brush : cell)) : row))
    );
  };

  return (
    <div className="h-full flex flex-col bg-[#eef0f2] overflow-hidden" onMouseUp={() => setPainting(false)}>
      <ViewHeader
        title="Planos de Gravação (24×7)"
        actions={
          <button
            type="button"
            onClick={() => onNotify(`Plano salvo (${devices.length} dispositivo(s)).`)}
            className="px-3 py-1.5 bg-[#009944] text-white text-[11px] font-semibold rounded-[2px] cursor-pointer"
          >
            Salvar Plano
          </button>
        }
      />
      <div className="flex-1 overflow-auto vms-scroll p-4">
        <div className="mb-3 flex gap-1.5 text-[11px]">
          {(['regular', 'motion', 'alarm', 'smart', 'none'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setBrush(t)}
              className={`px-2.5 py-1 border rounded-[2px] cursor-pointer ${brush === t ? 'bg-white border-[#1f2428] font-semibold' : 'bg-[#e6e8ea] border-[#c5c9cd]'}`}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="bg-white border border-[#c6cbd0] rounded-[2px] p-4 max-w-[1000px]">
          {schedule.map((row, day) => (
            <div key={day} className="grid grid-cols-[54px_repeat(24,1fr)] gap-0.5 items-center mb-1">
              <div className="text-[11px] font-semibold">{DAY_LABELS[day]}</div>
              {row.map((cell, hour) => (
                <div
                  key={hour}
                  onMouseDown={() => {
                    setPainting(true);
                    paintCell(day, hour);
                  }}
                  onMouseEnter={() => painting && paintCell(day, hour)}
                  style={{ backgroundColor: CELL_COLORS[cell] }}
                  className="h-[24px] rounded-[1px] cursor-crosshair"
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

/* ----------------------------- Vídeo ao Vivo ------------------------------ */
export const LiveVideoFocusView: React.FC<{
  devices: Device[];
  onOpenPlayback: (channelId: string) => void;
}> = ({ devices, onOpenPlayback }) => {
  const onlineChannels = useMemo(
    () => getAllChannels(devices).filter(({ channel }) => channel.status === 'online'),
    [devices]
  );
  const [selectedId, setSelectedId] = useState(onlineChannels[0]?.channel.id || '');
  const active = onlineChannels.find((x) => x.channel.id === selectedId) || onlineChannels[0];

  return (
    <div className="h-full flex bg-[#1a1e23] overflow-hidden">
      <div className="w-[240px] shrink-0 bg-[#dfe1e3] border-r border-[#aeb3b8] flex flex-col">
        <div className="px-3 py-2 bg-[#d0d3d5] border-b border-[#b7bcc0] text-[12px] font-bold">
          Canais Disponíveis
        </div>
        <div className="flex-1 overflow-y-auto vms-scroll">
          {onlineChannels.length === 0 ? (
            <div className="p-4 text-[11px] text-[#5c646c] text-center">
              Nenhum dispositivo cadastrado ainda. Adicione suas câmeras na aba <strong>Dispositivos</strong>.
            </div>
          ) : (
            onlineChannels.map(({ device, channel }) => (
              <button
                key={channel.id}
                type="button"
                onClick={() => setSelectedId(channel.id)}
                className={`w-full px-2.5 py-2 text-left border-b border-[#d4d8dc] text-[11px] cursor-pointer ${
                  active?.channel.id === channel.id ? 'bg-[#0078d7] text-white' : 'hover:bg-[#eef1f3]'
                }`}
              >
                <div className="font-semibold truncate">{channel.name}</div>
                <div className={`text-[10px] font-mono ${active?.channel.id === channel.id ? 'text-white/80' : 'text-[#5c646c]'}`}>
                  {device.name} · {channel.resolution}
                </div>
              </button>
            ))
          )}
        </div>
      </div>

      <div className="flex-1 min-w-0 flex flex-col p-3 gap-2 items-center justify-center bg-[#5c6876] text-white">
        {active ? (
          <>
            <div className="w-full flex items-center justify-between text-[12px]">
              <span className="font-semibold">{active.device.name} · {active.channel.name}</span>
              <button
                type="button"
                onClick={() => onOpenPlayback(active.channel.id)}
                className="px-3 py-1 bg-[#009944] hover:bg-[#007a37] text-white text-[11px] font-semibold rounded-[2px] flex items-center gap-1.5 cursor-pointer"
              >
                <PlayCircle className="w-3.5 h-3.5" /> Abrir Gravações
              </button>
            </div>
            <div className="flex-1 w-full min-h-0 bg-black border border-[#3f4953] overflow-hidden relative flex items-center justify-center">
              {active.channel.streamUrl ? (
                <video src={active.channel.streamUrl} autoPlay muted playsInline controls className="w-full h-full object-contain" />
              ) : active.channel.imageUrl ? (
                <img src={active.channel.imageUrl} alt={active.channel.name} className="w-full h-full object-contain" />
              ) : (
                <span className="text-white/60 text-[12px]">Aguardando fluxo de vídeo</span>
              )}
            </div>
          </>
        ) : (
          <div className="text-[12.5px] text-white/85">
            Adicione um dispositivo para visualizar o vídeo ao vivo em tela dedicada.
          </div>
        )}
      </div>
    </div>
  );
};

/* ----------------------------------- Logs --------------------------------- */
export const LogsView: React.FC<{ logs: LogEntry[]; onNotify: (msg: string) => void }> = ({
  logs,
  onNotify,
}) => {
  const [cat, setCat] = useState<'Todos' | LogEntry['category']>('Todos');
  const [query, setQuery] = useState('');
  const filtered = logs.filter(
    (l) =>
      (cat === 'Todos' || l.category === cat) &&
      (!query.trim() ||
        l.action.toLowerCase().includes(query.toLowerCase()) ||
        l.detail.toLowerCase().includes(query.toLowerCase()))
  );

  return (
    <div className="h-full flex flex-col bg-[#eef0f2] overflow-hidden">
      <ViewHeader
        title="Registros de Log"
        subtitle="Histórico de operações, acessos e eventos"
        actions={
          <button
            type="button"
            onClick={() => {
              exportCsvFile(
                ['Data/Hora', 'Usuário', 'Categoria', 'Ação', 'Detalhe'],
                filtered.map((l) => [l.timestamp, l.user, l.category, l.action, l.detail]),
                'logs-mvideo-security.csv'
              );
              onNotify('Logs exportados em CSV.');
            }}
            className="px-3 py-1.5 bg-[#f6f7f8] hover:bg-white border border-[#b4b9be] text-[11px] font-medium rounded-[2px] flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Exportar CSV
          </button>
        }
      />
      <div className="px-4 py-2 bg-[#f5f6f7] border-b border-[#d0d5da] flex flex-wrap items-center gap-2">
        <select
          value={cat}
          onChange={(e) => setCat(e.target.value as 'Todos' | LogEntry['category'])}
          className="h-[28px] px-2 bg-white border border-[#bfc5ca] rounded-[2px] text-[11px]"
        >
          {['Todos', 'Sistema', 'Reprodução', 'Dispositivo', 'Alarme', 'Usuário'].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar nos logs..."
          className="h-[28px] px-2.5 bg-white border border-[#bfc5ca] rounded-[2px] text-[11px] w-[240px]"
        />
      </div>
      <div className="flex-1 overflow-auto vms-scroll p-3">
        <div className="bg-white border border-[#c6cbd0] rounded-[2px] overflow-x-auto">
          <table className="w-full text-[11.5px] border-collapse">
            <thead className="bg-[#e6e9ec] border-b border-[#c6cbd0] text-left">
              <tr>
                <th className="py-2 px-3">Data/Hora</th>
                <th className="py-2 px-3">Usuário</th>
                <th className="py-2 px-3">Categoria</th>
                <th className="py-2 px-3">Ação</th>
                <th className="py-2 px-3">Detalhe</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-[#6b7280]">
                    Nenhum registro de log ainda.
                  </td>
                </tr>
              ) : (
                filtered.map((l) => (
                  <tr key={l.id} className="border-b border-[#e4e7ea] hover:bg-[#f0f6fc]">
                    <td className="py-1.5 px-3 font-mono tabular-nums whitespace-nowrap">{l.timestamp}</td>
                    <td className="py-1.5 px-3 font-mono">{l.user}</td>
                    <td className="py-1.5 px-3">{l.category}</td>
                    <td className="py-1.5 px-3 font-semibold">{l.action}</td>
                    <td className="py-1.5 px-3 text-[#4b5563]">{l.detail}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* -------------------------------- 6. Contas ------------------------------- */
export const AccountsView: React.FC<{
  users: UserAccount[];
  adminPassword: string;
  editUnlocked: boolean;
  onLockEdits: () => void;
  onUnlockEdits: () => void;
  onRequestAuth: (label: string, action: () => void) => void;
  onAddUser: (u: UserAccount) => void;
  onToggleUser: (id: string) => void;
  onChangePassword: (nextPassword: string) => void;
  onNotify: (msg: string) => void;
}> = ({
  users,
  adminPassword,
  editUnlocked,
  onLockEdits,
  onUnlockEdits,
  onRequestAuth,
  onAddUser,
  onToggleUser,
  onChangePassword,
  onNotify,
}) => {
  const [adding, setAdding] = useState(false);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<UserAccount['role']>('Operador');

  const [curPass, setCurPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');

  const submitUser = () => {
    if (!email.trim() || !name.trim()) return;
    onRequestAuth('Cadastrar novo usuário', () => {
      onAddUser({
        id: `usr-${Date.now()}`,
        username: email.trim(),
        name: name.trim(),
        role,
        email: email.trim(),
        active: true,
        lastAccess: 'Nunca',
      });
      setEmail('');
      setName('');
      setAdding(false);
    });
  };

  const handlePasswordUpdate = (e: React.FormEvent) => {
    e.preventDefault();
    if (curPass !== adminPassword) {
      onNotify('Senha atual incorreta.');
      return;
    }
    if (!newPass.trim() || newPass !== confirmPass) {
      onNotify('A nova senha e a confirmação não coincidem.');
      return;
    }
    onChangePassword(newPass.trim());
    setCurPass('');
    setNewPass('');
    setConfirmPass('');
  };

  return (
    <div className="h-full flex flex-col bg-[#dfe2e5] overflow-hidden text-[#1f2428]">
      <ViewHeader
        title="Contas e Controle de Alterações"
        subtitle="Entrar e sair é livre (sem senha). A senha de administrador é exigida apenas para alterar configurações."
        actions={
          <>
            <button
              type="button"
              onClick={() => (editUnlocked ? onLockEdits() : onUnlockEdits())}
              className={`px-3 py-1.5 text-[11px] font-semibold rounded-[2px] border flex items-center gap-1.5 cursor-pointer ${
                editUnlocked
                  ? 'bg-[#fef3c7] border-[#d97706] text-[#92400e]'
                  : 'bg-[#f4f5f6] border-[#aeb4ba] text-[#1f2428]'
              }`}
            >
              {editUnlocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              <span>{editUnlocked ? 'Edições Desbloqueadas (Bloquear)' : 'Alterações Protegidas por Senha'}</span>
            </button>
            <button
              type="button"
              onClick={() => onRequestAuth('Abrir cadastro de usuário', () => setAdding((v) => !v))}
              className="px-3 py-1.5 bg-[#009944] hover:bg-[#007a37] text-white text-[11px] font-semibold rounded-[2px] flex items-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" /> Novo Usuário
            </button>
          </>
        }
      />

      <div className="flex-1 overflow-auto vms-scroll p-4 space-y-4">
        {adding && (
          <div className="bg-white border border-[#c6cbd0] p-3 rounded-[2px] flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-[11px]">
              E-mail / Login
              <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="usuario@gmail.com" className="h-[28px] px-2 border border-[#bfc5ca] rounded-[2px] w-[220px]" />
            </label>
            <label className="flex flex-col gap-1 text-[11px]">
              Nome Completo
              <input value={name} onChange={(e) => setName(e.target.value)} className="h-[28px] px-2 border border-[#bfc5ca] rounded-[2px] w-[200px]" />
            </label>
            <label className="flex flex-col gap-1 text-[11px]">
              Perfil
              <select value={role} onChange={(e) => setRole(e.target.value as UserAccount['role'])} className="h-[28px] px-2 border border-[#bfc5ca] rounded-[2px]">
                <option>Administrador</option>
                <option>Operador</option>
                <option>Visualizador</option>
              </select>
            </label>
            <button type="button" onClick={submitUser} className="h-[28px] px-3 bg-[#009944] text-white text-[11px] font-semibold rounded-[2px] cursor-pointer">
              Salvar
            </button>
          </div>
        )}

        {/* Users table */}
        <div className="bg-white border border-[#c6cbd0] rounded-[2px] overflow-x-auto">
          <table className="w-full text-[11.5px] border-collapse">
            <thead className="bg-[#bfc3c6] border-b border-[#a7adb2] text-left">
              <tr>
                <th className="py-2 px-3">E-mail / Login</th>
                <th className="py-2 px-3">Nome</th>
                <th className="py-2 px-3">Perfil</th>
                <th className="py-2 px-3">Acesso</th>
                <th className="py-2 px-3">Status</th>
                <th className="py-2 px-3 text-right">Ação</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-b border-[#e4e7ea]">
                  <td className="py-2 px-3 font-mono font-semibold">{u.email}</td>
                  <td className="py-2 px-3">{u.name}</td>
                  <td className="py-2 px-3">{u.role}</td>
                  <td className="py-2 px-3 text-[#4b5563]">{u.lastAccess}</td>
                  <td className="py-2 px-3">
                    <span className={u.active ? 'text-[#15803d] font-medium' : 'text-[#b91c1c] font-medium'}>
                      {u.active ? 'Ativo' : 'Bloqueado'}
                    </span>
                  </td>
                  <td className="py-2 px-3 text-right">
                    {u.email !== 'gestaotimp@gmail.com' ? (
                      <button
                        type="button"
                        onClick={() => onRequestAuth(`Alterar status de ${u.email}`, () => onToggleUser(u.id))}
                        className="text-[#0078d7] hover:underline cursor-pointer"
                      >
                        {u.active ? 'Bloquear' : 'Reativar'}
                      </button>
                    ) : (
                      <span className="text-[10.5px] text-[#6b7280]">Conta principal</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Password Change Card for gestaotimp@gmail.com */}
        <form
          onSubmit={handlePasswordUpdate}
          className="bg-white border border-[#c6cbd0] rounded-[2px] p-4 max-w-[520px] space-y-3"
        >
          <div className="flex items-center gap-2 text-[12.5px] font-bold border-b border-[#e2e5e8] pb-2">
            <KeyRound className="w-4 h-4 text-[#009944]" />
            <span>Senha para Alterações — gestaotimp@gmail.com</span>
          </div>
          <p className="text-[11px] text-[#5c646c]">
            A senha padrão configurada é <strong>1022</strong>. Ela é solicitada apenas ao alterar dispositivos, contas ou configurações (nunca ao entrar ou sair do sistema).
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px]">
            <label className="flex flex-col gap-1">
              Senha Atual
              <input
                type="password"
                required
                value={curPass}
                onChange={(e) => setCurPass(e.target.value)}
                className="h-[28px] px-2 bg-[#4f5b67] text-white border border-[#3e4852] rounded-[2px]"
              />
            </label>
            <label className="flex flex-col gap-1">
              Nova Senha
              <input
                type="password"
                required
                value={newPass}
                onChange={(e) => setNewPass(e.target.value)}
                className="h-[28px] px-2 bg-[#4f5b67] text-white border border-[#3e4852] rounded-[2px]"
              />
            </label>
            <label className="flex flex-col gap-1">
              Confirmar Nova Senha
              <input
                type="password"
                required
                value={confirmPass}
                onChange={(e) => setConfirmPass(e.target.value)}
                className="h-[28px] px-2 bg-[#4f5b67] text-white border border-[#3e4852] rounded-[2px]"
              />
            </label>
          </div>
          <button
            type="submit"
            className="px-4 py-1.5 bg-[#009944] hover:bg-[#007a37] text-white text-[11px] font-semibold rounded-[2px] cursor-pointer"
          >
            Atualizar Senha
          </button>
        </form>
      </div>
    </div>
  );
};

/* -------------------------------- IP Utility ------------------------------ */
export const IpUtilityView: React.FC<{
  devices: Device[];
  onQuickAdd: (ip: string, model: string) => void;
  onNotify: (msg: string) => void;
}> = ({ devices, onQuickAdd, onNotify }) => {
  const [subnet, setSubnet] = useState('192.168.1.0/24');
  const [manualIp, setManualIp] = useState('');
  const [manualModel, setManualModel] = useState('iMHDX 3116');

  return (
    <div className="h-full flex flex-col bg-[#eef0f2] overflow-hidden">
      <ViewHeader
        title="IP Utility — Cadastro Rápido por IP"
        subtitle="Informe o IP e modelo para adicionar diretamente na lista de dispositivos"
        actions={
          <div className="flex items-center gap-2">
            <input
              value={subnet}
              onChange={(e) => setSubnet(e.target.value)}
              className="h-[28px] px-2 bg-white border border-[#bfc5ca] rounded-[2px] text-[11px] font-mono w-[140px]"
            />
            <button
              type="button"
              onClick={() => onNotify(`Faixa ${subnet} pronta para adição manual.`)}
              className="px-3 py-1.5 bg-[#009944] hover:bg-[#007a37] text-white text-[11px] font-semibold rounded-[2px] flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Verificar Faixa
            </button>
          </div>
        }
      />
      <div className="flex-1 overflow-auto vms-scroll p-4 space-y-4">
        <div className="bg-white border border-[#c6cbd0] rounded-[2px] p-4 max-w-[560px] flex flex-wrap items-end gap-2 text-[11.5px]">
          <label className="flex flex-col gap-1 flex-1 min-w-[160px]">
            Endereço IP
            <input value={manualIp} onChange={(e) => setManualIp(e.target.value)} placeholder="192.168.1.35" className="h-[30px] px-2.5 border border-[#bfc5ca] rounded-[2px] font-mono" />
          </label>
          <label className="flex flex-col gap-1 w-[160px]">
            Modelo
            <input value={manualModel} onChange={(e) => setManualModel(e.target.value)} className="h-[30px] px-2.5 border border-[#bfc5ca] rounded-[2px]" />
          </label>
          <button
            type="button"
            onClick={() => {
              if (!manualIp.trim()) return;
              onQuickAdd(manualIp.trim(), manualModel.trim());
              setManualIp('');
            }}
            className="h-[30px] px-4 bg-[#009944] text-white font-semibold rounded-[2px] cursor-pointer"
          >
            Adicionar
          </button>
        </div>

        <div className="bg-white border border-[#c6cbd0] rounded-[2px] max-w-[560px] p-3 text-[11.5px]">
          <div className="font-semibold mb-2">Dispositivos já cadastrados ({devices.length})</div>
          {devices.length === 0 ? (
            <div className="text-[#6b7280]">Nenhum equipamento cadastrado ainda.</div>
          ) : (
            devices.map((d) => (
              <div key={d.id} className="flex items-center justify-between py-1 border-b border-[#eceeef] last:border-0">
                <span className="font-mono">{d.ip}</span>
                <span className="inline-flex items-center gap-1 text-[#15803d]">
                  <CheckCircle2 className="w-3.5 h-3.5" /> {d.name}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

/* ---------------------------------- Ajuda --------------------------------- */
export const HelpView: React.FC = () => (
  <div className="h-full flex flex-col bg-[#eef0f2] overflow-hidden">
    <ViewHeader
      title="MVideo Security — Atalhos Rápidos"
      subtitle="Sistema Criado por James Oliveira"
    />
    <div className="flex-1 overflow-y-auto vms-scroll p-4">
      <div className="max-w-[680px] bg-white border border-[#c6cbd0] rounded-[2px] p-4 space-y-2 text-[11.5px] font-mono">
        <div><strong>Espaço</strong> — Play / Pausar na Reprodução</div>
        <div><strong>← / →</strong> — Voltar / Avançar 5s</div>
        <div><strong>Shift + ← / →</strong> — Voltar / Avançar 30s</div>
        <div><strong>, / .</strong> — Frame anterior / próximo</div>
        <div><strong>[ / ]</strong> — Diminuir / aumentar velocidade</div>
        <div><strong>Roda do mouse</strong> — Zoom na linha do tempo</div>
        <div><strong>Duplo clique</strong> — Maximizar / restaurar câmera</div>
      </div>
    </div>
  </div>
);
