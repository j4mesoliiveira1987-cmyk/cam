import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Camera,
  ChevronDown,
  ChevronRight,
  Edit3,
  Eye,
  FileCode2,
  FolderPlus,
  Globe,
  HardDrive,
  Image,
  Plus,
  Search,
  Server,
  Trash2,
  UserCheck,
  Video,
  X,
} from 'lucide-react';
import { Device, DeviceGroup, SystemSettings } from '../types/vms';

/* ----------------------------- 4. Dispositivos ---------------------------- */
export const DevicesView: React.FC<{
  devices: Device[];
  settings: SystemSettings;
  onRequestAuth: (label: string, action: () => void) => void;
  onAddDevice: () => void;
  onEditDevice: (dev: Device) => void;
  onDeleteDevice: (devId: string) => void;
  onSaveDefaultCreds: (user: string, pass: string) => void;
  onNotify: (msg: string) => void;
}> = ({
  devices,
  settings,
  onRequestAuth,
  onAddDevice,
  onEditDevice,
  onDeleteDevice,
  onSaveDefaultCreds,
  onNotify,
}) => {
  const [defaultUser, setDefaultUser] = useState(settings.defaultDeviceUser || 'admin');
  const [defaultPass, setDefaultPass] = useState(settings.defaultDevicePassword || '');
  const [selectedRegistered, setSelectedRegistered] = useState<Record<string, boolean>>({});
  const [discoveredSelected, setDiscoveredSelected] = useState<Record<string, boolean>>({});

  // Starts empty (no fake devices injected!). User can refresh or click Adicionar Manualmente.
  const [discovered] = useState<Array<{ ip: string; type: string; model: string; mac: string; port: number }>>([]);

  const onlineCount = devices.filter((d) => d.status === 'online').length;

  return (
    <div className="h-full flex flex-col bg-[#d7dadc] overflow-hidden text-[#1f2428]">
      {/* TOP HALF: Dispositivos localizados na rede matching Screenshot 4 */}
      <div className="flex-[0.44] min-h-[180px] flex flex-col px-3 pt-2.5">
        <div className="flex items-end justify-between mb-1">
          <div>
            <div className="text-[12px] font-bold text-[#1f2428]">Dispositivos localizados na rede</div>
            <div className="text-[11px] text-[#3f464d] tabular-nums">Disp. Online: {discovered.length}</div>
          </div>
          <button
            type="button"
            onClick={() => onNotify('Vinculação de conta em nuvem disponível apenas em ambiente desktop com servidor local.')}
            className="h-[34px] px-4 bg-[#f3f4f6] hover:bg-white border border-[#b4b9be] rounded-[2px] text-[11.5px] font-medium flex items-center gap-2 shadow-xs cursor-pointer"
          >
            <UserCheck className="w-4 h-4 text-[#009944]" />
            <span>Vincular Conta</span>
          </button>
        </div>

        <div className="flex-1 min-h-0 bg-white border border-[#adb3b8] overflow-auto vms-scroll">
          <table className="w-full text-[11.5px] border-collapse">
            <thead className="bg-[#bfc3c6] border-b border-[#a7adb2] text-left sticky top-0">
              <tr>
                <th className="py-1.5 px-2.5 w-[34px] border-r border-[#aeb4b9]">
                  <input
                    type="checkbox"
                    checked={discovered.length > 0 && discovered.every((d) => discoveredSelected[d.ip])}
                    onChange={(e) => {
                      const next: Record<string, boolean> = {};
                      if (e.target.checked) discovered.forEach((d) => (next[d.ip] = true));
                      setDiscoveredSelected(next);
                    }}
                  />
                </th>
                <th className="py-1.5 px-2.5 border-r border-[#aeb4b9] font-medium">IP</th>
                <th className="py-1.5 px-2.5 border-r border-[#aeb4b9] font-medium">Tipo</th>
                <th className="py-1.5 px-2.5 border-r border-[#aeb4b9] font-medium">Modelo</th>
                <th className="py-1.5 px-2.5 border-r border-[#aeb4b9] font-medium">Mac</th>
                <th className="py-1.5 px-2.5 border-r border-[#aeb4b9] font-medium">Porta</th>
                <th className="py-1.5 px-2.5 font-medium text-center">Interface Web</th>
              </tr>
            </thead>
            <tbody>
              {discovered.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[11px] text-[#6b7280]">
                    Nenhum dispositivo detectado automaticamente pelo navegador. Use o botão <strong>Adicionar</strong> abaixo para cadastrar manualmente.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="py-1.5 flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNotify('Navegadores não escaneiam rede LAN diretamente. Cadastre cada equipamento pelo botão Adicionar.')}
            className="h-[24px] px-4 bg-[#e8eaec] hover:bg-white border border-[#b4b9be] rounded-[2px] text-[11px] font-medium cursor-pointer"
          >
            Atualizar
          </button>
          <button
            type="button"
            onClick={() => onRequestAuth('Adicionar novo dispositivo', onAddDevice)}
            className="h-[24px] px-4 bg-[#009944] hover:bg-[#007a37] text-white border border-[#007a37] rounded-[2px] text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Adicionar
          </button>
        </div>
      </div>

      {/* Middle Credentials Strip matching Screenshot 4 */}
      <div className="px-3 py-1.5 flex flex-wrap items-end justify-end gap-x-3 gap-y-1.5 border-y border-[#c1c6cb] bg-[#d2d5d8]">
        <div className="flex flex-col gap-1 text-[11px]">
          <div className="flex items-center gap-2">
            <span className="w-[46px] text-right">Usuário:</span>
            <input
              value={defaultUser}
              onChange={(e) => setDefaultUser(e.target.value)}
              className="h-[24px] w-[140px] px-2 bg-[#4d5965] text-white border border-[#3d464f] rounded-[1px] font-mono text-[11px]"
            />
            <button
              type="button"
              onClick={() =>
                onRequestAuth('Salvar credenciais padrão de dispositivos', () =>
                  onSaveDefaultCreds(defaultUser, defaultPass)
                )
              }
              className="h-[24px] px-4 bg-[#eceeef] hover:bg-white border border-[#b4b9be] rounded-[2px] text-[11px] cursor-pointer"
            >
              Salvar
            </button>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-[46px] text-right">Senha:</span>
            <input
              type="password"
              value={defaultPass}
              onChange={(e) => setDefaultPass(e.target.value)}
              className="h-[24px] w-[140px] px-2 bg-[#4d5965] text-white border border-[#3d464f] rounded-[1px] font-mono text-[11px]"
            />
            <button
              type="button"
              onClick={() => {
                setDefaultUser('admin');
                setDefaultPass('');
                onNotify('Campos restaurados.');
              }}
              className="h-[24px] px-3 bg-[#eceeef] hover:bg-white border border-[#b4b9be] rounded-[2px] text-[11px] cursor-pointer"
            >
              Restaurar
            </button>
          </div>
        </div>
      </div>

      {/* BOTTOM HALF: Dispositivos cadastrados no sistema matching Screenshot 4 */}
      <div className="flex-[0.56] min-h-[200px] flex flex-col px-3 pt-2 pb-3">
        <div className="flex items-center justify-between mb-1.5">
          <div>
            <div className="text-[12px] font-bold text-[#1f2428]">Dispositivos cadastrados no sistema</div>
            <div className="text-[11px] text-[#3f464d] tabular-nums">
              Todos: {devices.length} &nbsp; Online: {onlineCount}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onRequestAuth('Adicionar dispositivo manualmente', onAddDevice)}
            className="h-[28px] px-3 bg-[#f3f4f6] hover:bg-white border border-[#a8aeb4] rounded-[2px] text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[#009944]" /> Adicionar Manualmente
          </button>
        </div>

        <div className="flex-1 min-h-0 bg-white border border-[#adb3b8] overflow-auto vms-scroll">
          <table className="w-full text-[11.5px] border-collapse">
            <thead className="bg-[#bfc3c6] border-b border-[#a7adb2] text-left sticky top-0">
              <tr>
                <th className="py-1.5 px-2 w-[30px] border-r border-[#aeb4b9]">
                  <input
                    type="checkbox"
                    checked={devices.length > 0 && devices.every((d) => selectedRegistered[d.id])}
                    onChange={(e) => {
                      const next: Record<string, boolean> = {};
                      if (e.target.checked) devices.forEach((d) => (next[d.id] = true));
                      setSelectedRegistered(next);
                    }}
                  />
                </th>
                <th className="py-1.5 px-2.5 border-r border-[#aeb4b9] font-medium">Nome</th>
                <th className="py-1.5 px-2.5 border-r border-[#aeb4b9] font-medium">Tipo</th>
                <th className="py-1.5 px-2.5 border-r border-[#aeb4b9] font-medium">Modelo</th>
                <th className="py-1.5 px-2.5 border-r border-[#aeb4b9] font-medium">Conexão Atual</th>
                <th className="py-1.5 px-2.5 border-r border-[#aeb4b9] font-medium">Porta</th>
                <th className="py-1.5 px-2.5 border-r border-[#aeb4b9] font-medium">Canal Nº</th>
                <th className="py-1.5 px-2.5 border-r border-[#aeb4b9] font-medium">Status</th>
                <th className="py-1.5 px-2.5 border-r border-[#aeb4b9] font-medium">Número de Série</th>
                <th className="py-1.5 px-2.5 border-r border-[#aeb4b9] font-medium">Tipo de conexão</th>
                <th className="py-1.5 px-2.5 font-medium text-center">Gerenciar</th>
              </tr>
            </thead>
            <tbody>
              {devices.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-12 text-center text-[12px] text-[#6b7280]">
                    Nenhum dispositivo cadastrado. Clique em <strong>Adicionar Manualmente</strong> para incluir suas câmeras, DVRs ou NVRs.
                  </td>
                </tr>
              ) : (
                devices.map((dev) => (
                  <tr key={dev.id} className="border-b border-[#e2e5e8] hover:bg-[#eef5fc]">
                    <td className="py-1.5 px-2">
                      <input
                        type="checkbox"
                        checked={!!selectedRegistered[dev.id]}
                        onChange={(e) =>
                          setSelectedRegistered((p) => ({ ...p, [dev.id]: e.target.checked }))
                        }
                      />
                    </td>
                    <td className="py-1.5 px-2.5 font-semibold">{dev.name}</td>
                    <td className="py-1.5 px-2.5">{dev.type}</td>
                    <td className="py-1.5 px-2.5">{dev.model}</td>
                    <td className="py-1.5 px-2.5 font-mono tabular-nums">{dev.ip}</td>
                    <td className="py-1.5 px-2.5 font-mono tabular-nums">{dev.port}</td>
                    <td className="py-1.5 px-2.5 font-mono tabular-nums">{dev.channels.length}/0/0/0</td>
                    <td className="py-1.5 px-2.5">
                      <span className="inline-flex items-center gap-1 font-medium text-[#15803d]">
                        <span className="w-2.5 h-2.5 rounded-[2px] bg-[#16a34a] inline-block" />
                        {dev.status === 'online' ? 'Online' : 'Offline'}
                      </span>
                    </td>
                    <td className="py-1.5 px-2.5 font-mono text-[11px] text-[#4b5563]">
                      {dev.serialNumber || '—'}
                    </td>
                    <td className="py-1.5 px-2.5">{dev.connectionType}</td>
                    <td className="py-1.5 px-2.5 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onRequestAuth(`Editar ${dev.name}`, () => onEditDevice(dev))}
                          className="p-1 bg-[#e6e9ec] hover:bg-white border border-[#c5cad0] rounded-[2px] cursor-pointer"
                          title="Editar"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-[#374151]" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestAuth(`Excluir ${dev.name}`, () => onDeleteDevice(dev.id))}
                          className="p-1 bg-[#e6e9ec] hover:bg-red-50 border border-[#c5cad0] rounded-[2px] cursor-pointer"
                          title="Excluir"
                        >
                          <Trash2 className="w-3.5 h-3.5 text-[#b91c1c]" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onNotify(`Interface web: http://${dev.ip}:${dev.webPort || dev.port}`)}
                          className="p-1 bg-[#e6e9ec] hover:bg-white border border-[#c5cad0] rounded-[2px] cursor-pointer"
                          title="Endereço Web"
                        >
                          <Globe className="w-3.5 h-3.5 text-[#374151]" />
                        </button>
                      </div>
                    </td>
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

/* ---------------------- 5. Config. de Dispositivos ------------------------ */
type DevConfigSection = 'menu' | 'encoder' | 'params' | 'ptz' | 'ivs' | 'recording';

export const DeviceConfigView: React.FC<{
  devices: Device[];
  groups: DeviceGroup[];
  setDevices: React.Dispatch<React.SetStateAction<Device[]>>;
  onRequestAuth: (label: string, action: () => void) => void;
  onNotify: (msg: string) => void;
}> = ({ devices, groups, setDevices, onRequestAuth, onNotify }) => {
  const [search, setSearch] = useState('');
  const [expandedDevs, setExpandedDevs] = useState<Record<string, boolean>>({});
  const [selectedDevId, setSelectedDevId] = useState<string | null>(devices[0]?.id ?? null);
  const [selectedChId, setSelectedChId] = useState<string | null>(devices[0]?.channels[0]?.id ?? null);
  const [section, setSection] = useState<DevConfigSection>('menu');

  const selectedDev = devices.find((d) => d.id === selectedDevId) || null;
  const selectedCh = selectedDev?.channels.find((c) => c.id === selectedChId) || selectedDev?.channels[0] || null;

  const filteredDevices = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return devices;
    return devices.filter((d) => d.name.toLowerCase().includes(q) || d.ip.toLowerCase().includes(q));
  }, [devices, search]);

  const updateChannel = (patch: Partial<NonNullable<typeof selectedCh>>) => {
    if (!selectedDev || !selectedCh) return;
    onRequestAuth(`Alterar configuração de ${selectedCh.name}`, () => {
      setDevices((prev) =>
        prev.map((d) =>
          d.id === selectedDev.id
            ? {
                ...d,
                channels: d.channels.map((c) => (c.id === selectedCh.id ? { ...c, ...patch } : c)),
              }
            : d
        )
      );
      onNotify(`Configuração salva em ${selectedCh.name}.`);
    });
  };

  return (
    <div className="h-full flex bg-[#e4e6e8] overflow-hidden text-[#1f2428]">
      {/* Left Device Tree matching Screenshot 5 */}
      <aside className="w-[232px] shrink-0 bg-[#cfd2d4] border-r border-[#aab0b6] flex flex-col h-full">
        <div className="p-2 border-b border-[#b7bcc1]">
          <div className="flex items-center bg-[#5d6873] h-[24px] rounded-[1px]">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar"
              className="flex-1 min-w-0 bg-transparent px-2 text-[11px] text-white placeholder:text-white/75 focus:outline-none"
            />
            {search ? (
              <button type="button" onClick={() => setSearch('')} className="px-1 text-white"><X className="w-3 h-3" /></button>
            ) : (
              <Search className="w-3.5 h-3.5 text-white mr-1.5" />
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto vms-scroll py-1.5 text-[11px]">
          {groups.map((grp) => (
            <div key={grp.id}>
              <div className="flex items-center gap-1 px-2 py-0.5 font-semibold text-[#1f2428]">
                <ChevronDown className="w-3 h-3 text-[#4b5563]" />
                <span>{grp.name}</span>
              </div>
              <div className="pl-2">
                {filteredDevices.filter((d) => d.groupId === grp.id).length === 0 ? (
                  <div className="px-4 py-2 text-[10.5px] text-[#525a62]">
                    Nenhum dispositivo cadastrado.
                  </div>
                ) : (
                  filteredDevices
                    .filter((d) => d.groupId === grp.id)
                    .map((dev) => {
                      const isExp = !!expandedDevs[dev.id];
                      const isDevSel = selectedDevId === dev.id && !selectedChId;
                      return (
                        <div key={dev.id}>
                          <div
                            onClick={() => {
                              setSelectedDevId(dev.id);
                              setSelectedChId(dev.channels[0]?.id ?? null);
                            }}
                            className={`flex items-center gap-1 px-1.5 py-[2.5px] cursor-pointer ${
                              isDevSel ? 'bg-[#0078d7] text-white' : 'hover:bg-[#dfe4e9]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setExpandedDevs((p) => ({ ...p, [dev.id]: !p[dev.id] }));
                              }}
                              className="cursor-pointer"
                            >
                              {isExp ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                            </button>
                            <Server className="w-3 h-3 shrink-0 text-[#4b5563]" />
                            <span className="truncate">{dev.name}</span>
                          </div>
                          {isExp && (
                            <div className="pl-5">
                              {dev.channels.map((ch) => {
                                const isChSel = selectedChId === ch.id;
                                return (
                                  <div
                                    key={ch.id}
                                    onClick={() => {
                                      setSelectedDevId(dev.id);
                                      setSelectedChId(ch.id);
                                    }}
                                    className={`flex items-center gap-1.5 px-1.5 py-[2px] cursor-pointer ${
                                      isChSel ? 'bg-[#0078d7] text-white' : 'hover:bg-[#dfe4e9]'
                                    }`}
                                  >
                                    <Video className="w-3 h-3 shrink-0" />
                                    <span className="truncate">{ch.osdName || ch.name}</span>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })
                )}
              </div>
            </div>
          ))}
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 mt-1 text-[#2c333a]">
            <FolderPlus className="w-3.5 h-3.5 text-[#469835]" />
            <span>Novo Grupo</span>
          </div>
        </div>
      </aside>

      {/* Right Icon Categories Panel matching Screenshot 5 */}
      <div className="flex-1 min-w-0 p-6 overflow-y-auto vms-scroll bg-[#e4e6e8]">
        {section === 'menu' ? (
          <div className="space-y-12 max-w-[900px]">
            {/* Geral */}
            <div>
              <h3 className="text-[13px] font-semibold text-[#1d64a6] pb-1.5 border-b border-[#c5c9cd] mb-5">
                Geral
              </h3>
              <div className="flex flex-wrap gap-10 px-2">
                {[
                  { id: 'encoder' as const, label: 'Encoder', icon: <FileCode2 className="w-6 h-6 text-white" /> },
                  { id: 'params' as const, label: 'Parâmetros', icon: <Image className="w-6 h-6 text-white" /> },
                  { id: 'ptz' as const, label: 'PTZ', icon: <Eye className="w-6 h-6 text-white" /> },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSection(item.id)}
                    className="flex flex-col items-center gap-2 w-[78px] cursor-pointer group"
                  >
                    <div className="w-[48px] h-[48px] rounded-[7px] bg-[#3f4f5e] group-hover:bg-[#007a37] flex items-center justify-center shadow-sm transition-colors">
                      {item.icon}
                    </div>
                    <span className="text-[11px] font-medium text-[#2c333a]">{item.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Eventos */}
            <div>
              <h3 className="text-[13px] font-semibold text-[#1d64a6] pb-1.5 border-b border-[#c5c9cd] mb-5">
                Eventos
              </h3>
              <div className="flex flex-wrap gap-10 px-2">
                <button
                  type="button"
                  onClick={() => setSection('ivs')}
                  className="flex flex-col items-center gap-2 w-[90px] cursor-pointer group text-center"
                >
                  <div className="w-[48px] h-[48px] rounded-[7px] bg-[#3f4f5e] group-hover:bg-[#007a37] flex items-center justify-center shadow-sm transition-colors">
                    <Activity className="w-6 h-6 text-white" />
                  </div>
                  <span className="text-[11px] font-medium text-[#2c333a] leading-tight">
                    Inteligências de Vídeo
                  </span>
                </button>
              </div>
            </div>

            {/* Gravação */}
            <div>
              <h3 className="text-[13px] font-semibold text-[#1d64a6] pb-1.5 border-b border-[#c5c9cd] mb-5">
                Gravação
              </h3>
              <div className="flex flex-wrap gap-10 px-2">
                <button
                  type="button"
                  onClick={() => setSection('recording')}
                  className="flex flex-col items-center gap-2 w-[78px] cursor-pointer group"
                >
                  <div className="w-[48px] h-[48px] rounded-[7px] bg-[#3f4f5e] group-hover:bg-[#007a37] flex items-center justify-center shadow-sm transition-colors">
                    <HardDrive className="w-6 h-6 text-white" />
                  </div>
                  <span className="text-[11px] font-medium text-[#2c333a]">Gravação</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="max-w-[680px]">
            <button
              type="button"
              onClick={() => setSection('menu')}
              className="mb-4 px-3 py-1.5 bg-[#f4f5f6] hover:bg-white border border-[#b4b9be] rounded-[2px] text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Voltar
            </button>

            {!selectedCh ? (
              <div className="bg-white border border-[#c5c9cd] rounded-[2px] p-6 text-center text-[12px] text-[#5c646c]">
                <Camera className="w-7 h-7 mx-auto mb-2 opacity-40" />
                Cadastre um dispositivo na aba <strong>Dispositivos</strong> e selecione um canal à esquerda para editar esta configuração.
              </div>
            ) : (
              <div className="bg-white border border-[#c5c9cd] rounded-[2px] p-5 space-y-4 text-[12px]">
                <div className="border-b border-[#e2e5e8] pb-2 font-bold text-[#1d64a6]">
                  {selectedDev?.name} · {selectedCh.name}
                </div>

                {section === 'encoder' && (
                  <div className="grid grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1">
                      Codec
                      <select
                        value={selectedCh.codec}
                        onChange={(e) => updateChannel({ codec: e.target.value as 'H.265' | 'H.264' | 'MJPEG' })}
                        className="h-[30px] px-2 border border-[#bfc5ca] rounded-[2px]"
                      >
                        <option>H.265</option>
                        <option>H.264</option>
                        <option>MJPEG</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-1">
                      Resolução
                      <select
                        value={selectedCh.resolution}
                        onChange={(e) => updateChannel({ resolution: e.target.value })}
                        className="h-[30px] px-2 border border-[#bfc5ca] rounded-[2px]"
                      >
                        <option>1920x1080</option>
                        <option>1280x720</option>
                        <option>704x480</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-1">
                      Taxa de Quadros (FPS)
                      <input
                        type="number"
                        defaultValue={selectedCh.fps}
                        onBlur={(e) => updateChannel({ fps: Number(e.target.value) || 15 })}
                        className="h-[30px] px-2 border border-[#bfc5ca] rounded-[2px] font-mono"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      Bitrate (Kbps)
                      <input
                        type="number"
                        defaultValue={selectedCh.bitrateKbps}
                        onBlur={(e) => updateChannel({ bitrateKbps: Number(e.target.value) || 1024 })}
                        className="h-[30px] px-2 border border-[#bfc5ca] rounded-[2px] font-mono"
                      />
                    </label>
                  </div>
                )}

                {section === 'params' && (
                  <div className="space-y-3">
                    <label className="flex flex-col gap-1">
                      Brilho ({selectedCh.brightness ?? 50})
                      <input type="range" min={0} max={100} defaultValue={selectedCh.brightness ?? 50} onMouseUp={(e) => updateChannel({ brightness: Number((e.target as HTMLInputElement).value) })} className="accent-[#009944]" />
                    </label>
                    <label className="flex flex-col gap-1">
                      Contraste ({selectedCh.contrast ?? 50})
                      <input type="range" min={0} max={100} defaultValue={selectedCh.contrast ?? 50} onMouseUp={(e) => updateChannel({ contrast: Number((e.target as HTMLInputElement).value) })} className="accent-[#009944]" />
                    </label>
                    <label className="flex flex-col gap-1">
                      Saturação ({selectedCh.saturation ?? 50})
                      <input type="range" min={0} max={100} defaultValue={selectedCh.saturation ?? 50} onMouseUp={(e) => updateChannel({ saturation: Number((e.target as HTMLInputElement).value) })} className="accent-[#009944]" />
                    </label>
                  </div>
                )}

                {section === 'ptz' && (
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Habilitar controle PTZ neste canal</span>
                    <input
                      type="checkbox"
                      checked={selectedCh.ptzEnabled}
                      onChange={() => updateChannel({ ptzEnabled: !selectedCh.ptzEnabled })}
                      className="w-4 h-4 accent-[#009944]"
                    />
                  </label>
                )}

                {section === 'ivs' && (
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Ativar Inteligência de Vídeo (Linha / Cerca Virtual)</span>
                    <input
                      type="checkbox"
                      checked={!!selectedCh.ivsEnabled}
                      onChange={() => updateChannel({ ivsEnabled: !selectedCh.ivsEnabled })}
                      className="w-4 h-4 accent-[#009944]"
                    />
                  </label>
                )}

                {section === 'recording' && (
                  <div className="space-y-2 text-[11.5px] text-[#353d44]">
                    <p>Configure o stream de gravação e o áudio captado neste canal.</p>
                    <label className="flex items-center justify-between cursor-pointer pt-2">
                      <span>Gravar áudio quando disponível</span>
                      <input
                        type="checkbox"
                        checked={selectedCh.audioEnabled}
                        onChange={() => updateChannel({ audioEnabled: !selectedCh.audioEnabled })}
                        className="w-4 h-4 accent-[#009944]"
                      />
                    </label>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
