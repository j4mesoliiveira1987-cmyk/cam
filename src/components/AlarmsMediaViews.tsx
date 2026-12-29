import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Download,
  Film,
  Grid,
  Lock,
  Unlock,
  X,
} from 'lucide-react';
import { AlarmEvent, AlarmWorkflowStatus, Device, MediaClip } from '../types/vms';
import { findChannelById } from '../data/seedData';
import { downloadDataUrl, formatDuration } from '../utils/formatters';

/* ------------------------------ 2. Alarme --------------------------------- */
export const AlarmsView: React.FC<{
  alarms: AlarmEvent[];
  devices: Device[];
  onUpdateAlarm: (id: string, patch: Partial<AlarmEvent>) => void;
  onOpenPlayback: (channelId: string, timeSec: number, date: string) => void;
  onNotify: (msg: string) => void;
}> = ({ alarms, devices, onUpdateAlarm, onOpenPlayback, onNotify }) => {
  const [filterOpen, setFilterOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | AlarmWorkflowStatus>('all');
  const [selectedId, setSelectedId] = useState<string | null>(alarms[0]?.id ?? null);
  const [previewSplit, setPreviewSplit] = useState<1 | 4>(4);
  const [blockAlerts, setBlockAlerts] = useState(false);

  const filtered = useMemo(
    () => alarms.filter((a) => (statusFilter === 'all' ? true : a.status === statusFilter)),
    [alarms, statusFilter]
  );

  const pendingCount = alarms.filter((a) => a.status === 'pendente').length;
  const processedCount = alarms.length - pendingCount;
  const selectedAlarm = filtered.find((a) => a.id === selectedId) || filtered[0] || null;

  const selectedChannel = selectedAlarm ? findChannelById(devices, selectedAlarm.channelId) : null;

  const handleStep = (dir: -1 | 1) => {
    if (filtered.length === 0) return;
    const idx = filtered.findIndex((a) => a.id === selectedAlarm?.id);
    const nextIdx = Math.max(0, Math.min(filtered.length - 1, idx + dir));
    setSelectedId(filtered[nextIdx].id);
  };

  return (
    <div className="h-full flex flex-col bg-[#d7dadc] overflow-hidden text-[#1f2428]">
      {/* Top Bar matching Screenshot 2 */}
      <div className="h-[34px] shrink-0 px-2.5 bg-[#e5e7e9] border-b border-[#b7bcc1] flex items-center justify-between">
        <div className="flex items-center gap-2 relative">
          <button
            type="button"
            onClick={() => setFilterOpen((v) => !v)}
            className="h-[24px] px-3 bg-[#f3f4f6] hover:bg-white border border-[#b0b6bc] rounded-[2px] text-[11px] font-medium cursor-pointer"
          >
            Filtrar
          </button>
          {filterOpen && (
            <div className="absolute top-[28px] left-0 z-20 bg-white border border-[#aeb4ba] shadow-md rounded-[2px] p-1.5 flex flex-col gap-0.5 min-w-[140px]">
              {(
                [
                  ['all', 'Todos'],
                  ['pendente', 'Pendente'],
                  ['ignorado', 'Ignorado'],
                  ['em_analise', 'Em análise'],
                  ['verificado', 'Verificado'],
                  ['falso', 'Falso'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => {
                    setStatusFilter(val);
                    setFilterOpen(false);
                  }}
                  className={`px-2 py-1 text-left text-[11px] rounded-[2px] cursor-pointer ${
                    statusFilter === val ? 'bg-[#0078d7] text-white' : 'hover:bg-[#eceff1]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 text-[11px]">
          <span className="text-[#353d44] font-medium">Pendente/Processado</span>
          <span className="min-w-[34px] h-[20px] px-2 rounded-full bg-[#e11d1d] text-white font-mono tabular-nums text-[11px] font-semibold flex items-center justify-center">
            {pendingCount}
          </span>
          <span className="min-w-[34px] h-[20px] px-2 rounded-full bg-[#9ca3af] text-white font-mono tabular-nums text-[11px] font-semibold flex items-center justify-center">
            {processedCount}
          </span>
        </div>
      </div>

      {/* Top Alarm Table */}
      <div className="flex-[0.44] min-h-[150px] overflow-auto vms-scroll bg-[#e9ebed] border-b border-[#adb3b8]">
        <table className="w-full text-[11px] border-collapse">
          <thead className="bg-[#bfc3c6] border-b border-[#a7adb2] text-left text-[#23292e] sticky top-0">
            <tr>
              <th className="py-1.5 px-2.5 border-r border-[#aeb4b9] font-medium w-[54px]">Nº.</th>
              <th className="py-1.5 px-2.5 border-r border-[#aeb4b9] font-medium">Status</th>
              <th className="py-1.5 px-2.5 border-r border-[#aeb4b9] font-medium">Alarme</th>
              <th className="py-1.5 px-2.5 border-r border-[#aeb4b9] font-medium">Tipo de Alarme</th>
              <th className="py-1.5 px-2.5 border-r border-[#aeb4b9] font-medium">Início do alarme</th>
              <th className="py-1.5 px-2.5 border-r border-[#aeb4b9] font-medium">Fim do alarme</th>
              <th className="py-1.5 px-2.5 border-r border-[#aeb4b9] font-medium">Dispositivo</th>
              <th className="py-1.5 px-2.5 border-r border-[#aeb4b9] font-medium">Canal</th>
              <th className="py-1.5 px-2.5 font-medium text-center w-[72px]">Manter</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((alm) => {
              const isSel = selectedAlarm?.id === alm.id;
              return (
                <tr
                  key={alm.id}
                  onClick={() => setSelectedId(alm.id)}
                  onDoubleClick={() => onOpenPlayback(alm.channelId, alm.timeSec, alm.date)}
                  className={`border-b border-[#d4d8dc] cursor-pointer ${
                    isSel ? 'bg-[#0078d7] text-white' : 'bg-white hover:bg-[#e8f2fc]'
                  }`}
                >
                  <td className="py-1 px-2.5 font-mono tabular-nums">{alm.number}</td>
                  <td className="py-1 px-2.5 capitalize">{alm.status.replace('_', ' ')}</td>
                  <td className="py-1 px-2.5">{alm.alarmName}</td>
                  <td className="py-1 px-2.5">{alm.type}</td>
                  <td className="py-1 px-2.5 font-mono tabular-nums">{alm.timestamp}</td>
                  <td className="py-1 px-2.5 font-mono tabular-nums">{alm.endTimestamp || '—'}</td>
                  <td className="py-1 px-2.5">{alm.deviceName}</td>
                  <td className="py-1 px-2.5">{alm.channelName}</td>
                  <td className="py-1 px-2.5 text-center">
                    <input
                      type="checkbox"
                      checked={!!alm.keep}
                      onChange={(e) => {
                        e.stopPropagation();
                        onUpdateAlarm(alm.id, { keep: e.target.checked });
                      }}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Bottom Split: 2x2 Video Preview + Right Status Workflow & Comments */}
      <div className="flex-[0.56] min-h-0 flex overflow-hidden p-1.5 gap-1.5 bg-[#d7dadc]">
        {/* Left: Video Grid matching Screenshot 2 */}
        <div
          className={`flex-1 min-w-0 grid gap-0 bg-[#4b5563] border border-[#99a1a8] ${
            previewSplit === 1 ? 'grid-cols-1 grid-rows-1' : 'grid-cols-2 grid-rows-2'
          }`}
        >
          {Array.from({ length: previewSplit }, (_, i) => (
            <div
              key={i}
              className={`bg-[#5c6876] relative flex items-center justify-center overflow-hidden ${
                i === 0 ? 'border border-white' : 'border border-[#46515d]'
              }`}
            >
              {i === 0 && selectedChannel?.channel.imageUrl && (
                <img
                  src={selectedChannel.channel.imageUrl}
                  alt={selectedChannel.channel.name}
                  className="w-full h-full object-cover"
                />
              )}
            </div>
          ))}
        </div>

        {/* Right Controls Panel matching Screenshot 2 */}
        <div className="w-[330px] shrink-0 flex flex-col gap-1.5 overflow-hidden">
          <div className="flex items-center gap-1">
            <div className="flex items-center bg-[#f1f3f4] border border-[#adb3b8] rounded-[2px] h-[28px] px-1.5">
              <Grid className="w-3.5 h-3.5 text-[#4b5563] mr-1" />
              <select
                value={previewSplit}
                onChange={(e) => setPreviewSplit(Number(e.target.value) as 1 | 4)}
                className="bg-transparent text-[11px] font-semibold focus:outline-none cursor-pointer"
              >
                <option value={4}>4</option>
                <option value={1}>1</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() => onNotify('Gravação iniciada em todos os canais vinculados.')}
              className="flex-1 h-[28px] bg-[#eceeef] hover:bg-white border border-[#adb3b8] rounded-[2px] text-[10.5px] font-medium cursor-pointer"
            >
              Gravar todos canais
            </button>
            <button
              type="button"
              onClick={() => {
                setBlockAlerts((b) => !b);
                onNotify(blockAlerts ? 'Avisos de alarmes desbloqueados.' : 'Avisos de alarmes bloqueados.');
              }}
              className={`h-[28px] px-2 border rounded-[2px] text-[10.5px] font-medium flex items-center gap-1 cursor-pointer ${
                blockAlerts
                  ? 'bg-[#dc2626] text-white border-[#b91c1c]'
                  : 'bg-[#eceeef] hover:bg-white border-[#adb3b8]'
              }`}
            >
              {blockAlerts ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
              <span className="truncate">Bloquear avisos de alarmes</span>
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => handleStep(-1)}
              className="px-2.5 h-[24px] bg-[#e6e8ea] hover:bg-white border border-[#b4b9be] rounded-[2px] text-[10.5px] text-[#4b5563] cursor-pointer flex items-center gap-0.5"
            >
              <ChevronLeft className="w-3 h-3" /> Anterior
            </button>
            <div className="flex-1 h-[22px] bg-[#bfc3c6] border border-[#adb3b8] rounded-[1px]" />
            <button
              type="button"
              onClick={() => handleStep(1)}
              className="px-2.5 h-[24px] bg-[#e6e8ea] hover:bg-white border border-[#b4b9be] rounded-[2px] text-[10.5px] text-[#4b5563] cursor-pointer flex items-center gap-0.5"
            >
              Próximo <ChevronRight className="w-3 h-3" />
            </button>
          </div>

          {/* Status Workflow Tree Box matching Screenshot 2 */}
          <fieldset className="border border-[#aeb4ba] rounded-[2px] px-3 pb-3 pt-1 bg-[#cfd3d6]">
            <legend className="px-1 text-[11px] font-medium text-[#353d44]">Status</legend>
            <div className="relative py-2 pl-4 text-[11px] text-[#1f2428] flex items-start gap-5">
              <label className="flex items-center gap-1.5 cursor-pointer mt-1">
                <input
                  type="radio"
                  name="alm-status"
                  disabled={!selectedAlarm}
                  checked={selectedAlarm?.status === 'pendente'}
                  onChange={() => selectedAlarm && onUpdateAlarm(selectedAlarm.id, { status: 'pendente' })}
                  className="accent-[#009944]"
                />
                <span>Pendente</span>
              </label>

              <div className="flex flex-col gap-3 border-l border-[#8c949c] pl-3 pt-1">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="alm-status"
                    disabled={!selectedAlarm}
                    checked={selectedAlarm?.status === 'ignorado'}
                    onChange={() => selectedAlarm && onUpdateAlarm(selectedAlarm.id, { status: 'ignorado' })}
                    className="accent-[#009944]"
                  />
                  <span>Ignorado</span>
                </label>

                <div className="flex items-start gap-4">
                  <label className="flex items-center gap-1.5 cursor-pointer mt-0.5">
                    <input
                      type="radio"
                      name="alm-status"
                      disabled={!selectedAlarm}
                      checked={selectedAlarm?.status === 'em_analise'}
                      onChange={() => selectedAlarm && onUpdateAlarm(selectedAlarm.id, { status: 'em_analise' })}
                      className="accent-[#009944]"
                    />
                    <span className="whitespace-nowrap">Em análise</span>
                  </label>

                  <div className="flex flex-col gap-2 border-l border-[#8c949c] pl-3">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="alm-status"
                        disabled={!selectedAlarm}
                        checked={selectedAlarm?.status === 'verificado'}
                        onChange={() => selectedAlarm && onUpdateAlarm(selectedAlarm.id, { status: 'verificado' })}
                        className="accent-[#009944]"
                      />
                      <span>Verificado</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="alm-status"
                        disabled={!selectedAlarm}
                        checked={selectedAlarm?.status === 'falso'}
                        onChange={() => selectedAlarm && onUpdateAlarm(selectedAlarm.id, { status: 'falso' })}
                        className="accent-[#009944]"
                      />
                      <span>Falso</span>
                    </label>
                  </div>
                </div>
              </div>
            </div>
          </fieldset>

          {/* Comentários box */}
          <fieldset className="flex-1 min-h-0 flex flex-col border border-[#aeb4ba] rounded-[2px] px-2 pb-2 pt-0.5 bg-[#e6e8ea]">
            <legend className="px-1 text-[11px] font-medium text-[#353d44]">Comentários</legend>
            <textarea
              disabled={!selectedAlarm}
              value={selectedAlarm?.comments || ''}
              onChange={(e) => selectedAlarm && onUpdateAlarm(selectedAlarm.id, { comments: e.target.value })}
              placeholder={selectedAlarm ? 'Adicionar observação sobre este evento...' : ''}
              className="flex-1 w-full bg-[#f4f5f6] resize-none p-2 text-[11px] focus:outline-none selectable"
            />
          </fieldset>
        </div>
      </div>
    </div>
  );
};

/* ------------------------------- 3. Mídia --------------------------------- */
export const MediaView: React.FC<{
  media: MediaClip[];
  onDeleteMedia: (id: string) => void;
  onNotify: (msg: string) => void;
}> = ({ media, onDeleteMedia, onNotify }) => {
  const [subTab, setSubTab] = useState<'snapshot' | 'clip' | 'plate'>('snapshot');
  const [sortBy, setSortBy] = useState<'data' | 'nome' | 'dispositivo'>('data');
  const [filterText, setFilterText] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [preview, setPreview] = useState<MediaClip | null>(null);
  const [page, setPage] = useState(1);

  const items = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const list = media
      .filter((m) => m.kind === subTab)
      .filter(
        (m) =>
          !q ||
          m.title.toLowerCase().includes(q) ||
          m.channelName.toLowerCase().includes(q)
      );
    return [...list].sort((a, b) => {
      if (sortBy === 'nome') return a.title.localeCompare(b.title);
      if (sortBy === 'dispositivo') return a.channelName.localeCompare(b.channelName);
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [media, subTab, filterText, sortBy]);

  const pageSize = 12;
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = items.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="h-full flex flex-col bg-[#e5e7e9] overflow-hidden text-[#1f2428]">
      {/* Classic Folder Tabs matching Screenshot 3: Fotos | Vídeos | Placas */}
      <div className="px-2 pt-2 bg-[#dfe2e5] border-b border-[#c5c9cd] flex items-end gap-0.5 shrink-0">
        {(
          [
            ['snapshot', 'Fotos'],
            ['clip', 'Vídeos'],
            ['plate', 'Placas'],
          ] as const
        ).map(([k, label]) => {
          const active = subTab === k;
          return (
            <button
              key={k}
              type="button"
              onClick={() => {
                setSubTab(k);
                setSelectedId(null);
                setPage(1);
              }}
              className={`px-7 py-1.5 text-[11.5px] font-medium rounded-t-[10px] border border-b-0 transition-colors cursor-pointer ${
                active
                  ? 'bg-[#e5e7e9] text-[#1f2428] border-[#b4b9be] -mb-px z-10'
                  : 'bg-[#a6b2c0] text-[#1f2937] border-[#8b98a6] hover:bg-[#b5c0cc]'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* Organize Row */}
      <div className="px-4 py-2 bg-[#e5e7e9] flex items-center gap-2 shrink-0 text-[11.5px]">
        <span>Organizar por:</span>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'data' | 'nome' | 'dispositivo')}
          className="h-[22px] px-2 bg-[#5d6873] text-white border border-[#49525c] rounded-[2px] text-[11px] cursor-pointer"
        >
          <option value="data">Data</option>
          <option value="nome">Nome</option>
          <option value="dispositivo">Dispositivo</option>
        </select>
      </div>

      {/* Main Slate-Gray Canvas matching Screenshot 3 */}
      <div className="flex-1 min-h-0 mx-3 bg-[#62707e] border border-[#525e6a] overflow-y-auto vms-scroll-dark p-3">
        {pageItems.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2.5">
            {pageItems.map((item) => {
              const isSel = selectedId === item.id;
              return (
                <div
                  key={item.id}
                  onClick={() => setSelectedId(item.id)}
                  onDoubleClick={() => setPreview(item)}
                  className={`bg-[#252b31] border rounded-[2px] overflow-hidden cursor-pointer ${
                    isSel ? 'border-[#facc15] ring-1 ring-[#facc15]' : 'border-[#444f5a] hover:border-white/60'
                  }`}
                >
                  <div className="relative aspect-[16/10] bg-black flex items-center justify-center overflow-hidden">
                    {item.thumbnailUrl ? (
                      <img src={item.thumbnailUrl} alt={item.title} className="w-full h-full object-cover" />
                    ) : (
                      <Film className="w-6 h-6 text-white/40" />
                    )}
                    <span className="absolute bottom-1 right-1 px-1 py-0.5 bg-black/75 text-white font-mono text-[9.5px]">
                      {item.kind === 'clip' && item.durationSec ? formatDuration(item.durationSec) : 'PNG'}
                    </span>
                  </div>
                  <div className="p-1.5 text-white text-[10px]">
                    <div className="truncate font-semibold">{item.title}</div>
                    <div className="truncate text-[#9ca3af] font-mono">{item.createdAt}</div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer Bar matching Screenshot 3: Filtro | Pagination | Excluir */}
      <div className="h-[42px] shrink-0 px-4 bg-[#e5e7e9] flex items-center justify-between gap-4 text-[11.5px]">
        <div className="flex items-center gap-3">
          <span>Filtro:</span>
          <input
            type="text"
            value={filterText}
            onChange={(e) => {
              setFilterText(e.target.value);
              setPage(1);
            }}
            className="h-[24px] w-[150px] px-2 bg-[#5d6873] text-white border border-[#4a535d] rounded-[1px] text-[11px] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1 font-mono text-[11px]">
          <button type="button" onClick={() => setPage(1)} className="w-[24px] h-[22px] bg-[#f3f4f6] border border-[#b4b9be] flex items-center justify-center hover:bg-white cursor-pointer"><ChevronsLeft className="w-3 h-3" /></button>
          <button type="button" onClick={() => setPage((p) => Math.max(1, p - 1))} className="w-[24px] h-[22px] bg-[#f3f4f6] border border-[#b4b9be] flex items-center justify-center hover:bg-white cursor-pointer"><ChevronLeft className="w-3 h-3" /></button>
          <span className="min-w-[20px] h-[22px] px-1.5 bg-[#535c66] text-white flex items-center justify-center tabular-nums">{safePage}</span>
          <button type="button" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} className="w-[24px] h-[22px] bg-[#f3f4f6] border border-[#b4b9be] flex items-center justify-center hover:bg-white cursor-pointer"><ChevronRight className="w-3 h-3" /></button>
          <button type="button" onClick={() => setPage(totalPages)} className="w-[24px] h-[22px] bg-[#f3f4f6] border border-[#b4b9be] flex items-center justify-center hover:bg-white cursor-pointer"><ChevronsRight className="w-3 h-3" /></button>
        </div>

        <button
          type="button"
          disabled={!selectedId}
          onClick={() => {
            if (!selectedId) return;
            onDeleteMedia(selectedId);
            setSelectedId(null);
          }}
          className={`h-[26px] px-5 border rounded-[2px] text-[11px] font-medium ${
            selectedId
              ? 'bg-[#f4f5f6] hover:bg-white border-[#a0a7ae] text-[#1f2428] cursor-pointer'
              : 'bg-[#d8dcdf] border-[#c0c5ca] text-[#8d969f] cursor-not-allowed'
          }`}
        >
          Excluir
        </button>
      </div>

      {preview && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-6" onClick={() => setPreview(null)}>
          <div className="bg-[#262b31] border border-[#49525e] rounded-[3px] max-w-3xl w-full overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="px-3 py-2 flex items-center justify-between text-white border-b border-white/10">
              <span className="text-[12px] font-semibold">{preview.title}</span>
              <div className="flex items-center gap-2">
                {preview.thumbnailUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      downloadDataUrl(preview.thumbnailUrl!, `${preview.title}.png`);
                      onNotify('Download iniciado.');
                    }}
                    className="text-[#5ad67c] hover:underline text-[11px] flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> Baixar
                  </button>
                )}
                <button type="button" onClick={() => setPreview(null)} className="cursor-pointer hover:text-red-400">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="bg-black flex items-center justify-center max-h-[72vh]">
              {preview.thumbnailUrl && (
                <img src={preview.thumbnailUrl} alt={preview.title} className="max-h-[72vh] w-auto object-contain" />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
