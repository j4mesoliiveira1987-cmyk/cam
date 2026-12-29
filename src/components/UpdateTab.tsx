import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Folder,
  FolderOpen,
  History,
  Loader2,
  PackageCheck,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { Device, DeviceGroup, SystemSettings, UserAccount } from '../types/vms';
import { downloadDataUrl, formatBytes } from '../utils/formatters';
import { getDesktopBridge } from '../utils/desktopBridge';

export interface UpdateHistoryEntry {
  id: string;
  version: string;
  filename: string;
  appliedAt: string;
  notes: string;
  kind: 'zip' | 'patch' | 'html' | 'rollback' | 'export';
}

interface UpdateTabProps {
  currentVersion: string;
  setCurrentVersion: (v: string) => void;
  updateHistory: UpdateHistoryEntry[];
  setUpdateHistory: React.Dispatch<React.SetStateAction<UpdateHistoryEntry[]>>;
  devices: Device[];
  groups: DeviceGroup[];
  settings: SystemSettings;
  users: UserAccount[];
  onApplyDataPatch: (patch: Partial<{
    devices: Device[];
    groups: DeviceGroup[];
    settings: Partial<SystemSettings>;
    users: UserAccount[];
  }>) => void;
  onRequestAuth: (label: string, action: () => void, forcePrompt?: boolean) => void;
  onNotify: (msg: string) => void;
}

const BASE_WINDOWS_FOLDER = 'C:\\MVideoSecurity';
const FULL_ZIP_URL = '/assets/mvideo-security-completo.bin?v=1.3.9';
const PATCH_ZIP_URL = '/assets/mvideo-security-atualizacao.bin?v=1.3.9';

async function computeShortSha256(buf: ArrayBuffer): Promise<string> {
  if (!window.crypto?.subtle) return '';
  try {
    const digest = await window.crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(digest))
      .slice(0, 6)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return '';
  }
}

export const UpdateTab: React.FC<UpdateTabProps> = ({
  currentVersion,
  setCurrentVersion,
  updateHistory,
  setUpdateHistory,
  devices,
  groups,
  settings,
  users,
  onRequestAuth,
  onNotify,
}) => {
  const desktop = getDesktopBridge();
  const isDesktop = Boolean(desktop?.isDesktop);

  const [downloadingKind, setDownloadingKind] = useState<'full' | 'patch' | null>(null);
  const [fullStatus, setFullStatus] = useState<string | null>(null);
  const [fullError, setFullError] = useState<string | null>(null);

  const [patchStatus, setPatchStatus] = useState<string | null>(null);
  const [patchError, setPatchError] = useState<string | null>(null);
  const [applyingZip, setApplyingZip] = useState(false);
  const [usingOverride, setUsingOverride] = useState(false);

  useEffect(() => {
    if (!desktop) return;
    desktop
      .getAppInfo()
      .then((info) => setUsingOverride(Boolean(info.usingOverride)))
      .catch(() => {});
  }, [desktop]);

  const folderEntries = [
    { key: 'executavel', path: `${BASE_WINDOWS_FOLDER}\\executavel`, desc: 'Executável MVideo Security.exe pronto' },
    { key: 'go2rtc', path: `${BASE_WINDOWS_FOLDER}\\go2rtc`, desc: 'Motor RTSP → WebRTC/MSE (go2rtc.exe + go2rtc.yaml)' },
    { key: 'atualizacoes', path: `${BASE_WINDOWS_FOLDER}\\atualizacoes`, desc: 'Pacotes .zip de atualização rápida aplicados sem reinstalar' },
    { key: 'gravacoes', path: `${BASE_WINDOWS_FOLDER}\\gravacoes`, desc: 'Gravações locais e recortes exportados' },
    { key: 'snapshots', path: `${BASE_WINDOWS_FOLDER}\\snapshots`, desc: 'Fotos capturadas das câmeras' },
    { key: 'backups', path: `${BASE_WINDOWS_FOLDER}\\backups`, desc: 'Backups completos em JSON' },
  ];

  const handleOpenFolder = async (folderKey: string, folderPath: string) => {
    if (desktop?.openFolder) {
      await desktop.openFolder(folderKey);
      return;
    }
    try {
      await navigator.clipboard.writeText(folderPath);
      onNotify(`Caminho copiado: ${folderPath}`);
    } catch {
      onNotify(`Pasta: ${folderPath}`);
    }
  };

  const downloadVerifiedZip = async (
    kind: 'full' | 'patch',
    url: string,
    filename: string,
    minBytes: number
  ) => {
    if (downloadingKind) return;
    setDownloadingKind(kind);
    if (kind === 'full') {
      setFullError(null);
      setFullStatus('Baixando e verificando pacote completo...');
    } else {
      setPatchError(null);
      setPatchStatus('Baixando e verificando atualização...');
    }

    try {
      const response = await fetch(url, {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
      });

      if (!response.ok) {
        throw new Error(`Servidor retornou HTTP ${response.status}`);
      }

      const contentType = response.headers.get('content-type') || '';
      const arrayBuffer = await response.arrayBuffer();
      const bytes = new Uint8Array(arrayBuffer);

      // Strict ZIP signature verification (PK\x03\x04) so an HTML page is never saved as a broken .zip
      const isValidZip =
        bytes.byteLength >= minBytes &&
        bytes[0] === 0x50 &&
        bytes[1] === 0x4b &&
        bytes[2] === 0x03 &&
        bytes[3] === 0x04;

      if (!isValidZip) {
        throw new Error(
          `Arquivo inválido recebido (${formatBytes(bytes.byteLength)}${contentType ? `, ${contentType}` : ''}). Nenhum arquivo corrompido foi salvo.`
        );
      }

      const shaShort = await computeShortSha256(arrayBuffer);
      const blob = new Blob([arrayBuffer], { type: 'application/zip' });
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = filename;
      link.rel = 'noopener';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);

      const sizeLabel = formatBytes(bytes.byteLength);
      const okMsg = `Verificado (${sizeLabel}${shaShort ? ` · SHA-256 ${shaShort}...` : ''}) — pronto!`;
      if (kind === 'full') {
        setFullStatus(okMsg);
      } else {
        setPatchStatus(okMsg);
      }
      setUpdateHistory((prev) => [
        {
          id: `dl-${Date.now()}`,
          version: currentVersion,
          filename,
          appliedAt: new Date().toLocaleString('pt-BR', { hour12: false }),
          notes: kind === 'full' ? 'Pacote completo (.EXE + go2rtc) baixado.' : 'Pacote de atualização rápida baixado.',
          kind: 'export',
        },
        ...prev,
      ]);
      onNotify(`${filename} (${sizeLabel}) baixado e verificado!`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha ao baixar o arquivo ZIP.';
      if (kind === 'full') {
        setFullStatus(null);
        setFullError(msg);
      } else {
        setPatchStatus(null);
        setPatchError(msg);
      }
      onNotify('Erro ao baixar o ZIP. Veja o aviso na tela.');
    } finally {
      setDownloadingKind(null);
    }
  };

  const handleApplyZipInExe = () => {
    if (!desktop || applyingZip) return;
    onRequestAuth(
      'Aplicar atualização .zip no executável (sem reinstalar)',
      async () => {
        setApplyingZip(true);
        setPatchError(null);
        setPatchStatus('Aguardando seleção do arquivo .zip...');
        try {
          const res = await desktop.applyZipUpdateDialog();
          if (res.canceled) {
            setPatchStatus(null);
            return;
          }
          if (!res.ok) {
            throw new Error(res.error || 'Falha ao aplicar o pacote de atualização.');
          }
          const nextVer = res.version || currentVersion;
          setCurrentVersion(nextVer);
          setUsingOverride(true);
          setUpdateHistory((prev) => [
            {
              id: `upd-${Date.now()}`,
              version: nextVer,
              filename: res.filename || 'MVideo-Security-Atualizacao.zip',
              appliedAt: new Date().toLocaleString('pt-BR', { hour12: false }),
              notes: res.notes || 'Atualização ZIP aplicada com sucesso.',
              kind: 'zip',
            },
            ...prev,
          ]);
          setPatchStatus(`Atualizado para ${nextVer}! Recarregando o programa...`);
          onNotify(`Atualizado para ${nextVer}! Recarregando...`);
          setTimeout(() => {
            desktop.reloadApp().catch(() => window.location.reload());
          }, 900);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Erro ao aplicar atualização ZIP.';
          setPatchStatus(null);
          setPatchError(msg);
          onNotify('Erro ao atualizar. Veja o aviso na tela.');
        } finally {
          setApplyingZip(false);
        }
      },
      true
    );
  };

  const handleRollbackExe = () => {
    if (!desktop) return;
    onRequestAuth(
      'Reverter o executável para a versão original de fábrica',
      async () => {
        await desktop.rollbackUpdate();
        setUsingOverride(false);
        setUpdateHistory((prev) => [
          {
            id: `rb-${Date.now()}`,
            version: 'Original',
            filename: 'Rollback local',
            appliedAt: new Date().toLocaleString('pt-BR', { hour12: false }),
            notes: 'Interface revertida para o pacote original do .EXE.',
            kind: 'rollback',
          },
          ...prev,
        ]);
        onNotify('Revertido para a versão original! Recarregando...');
        setTimeout(() => {
          desktop.reloadApp().catch(() => window.location.reload());
        }, 700);
      },
      true
    );
  };

  const handleExportBackup = () => {
    const manifest = {
      app: 'MVideo Security',
      version: currentVersion,
      createdAt: new Date().toISOString(),
      devices,
      groups,
      settings,
      users,
    };
    const blob = new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    downloadDataUrl(url, `mvideo-backup-v${currentVersion}.json`);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    onNotify('Backup dos dispositivos e configurações salvo!');
  };

  return (
    <div className="h-full flex flex-col bg-[#d7dadc] overflow-hidden text-[#1f2428]">
      {/* Header */}
      <div className="px-4 py-2.5 bg-[#e5e7e9] border-b border-[#b7bcc1] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div>
          <h2 className="text-[14px] font-bold">Download Completo &amp; Atualização Rápida (.zip)</h2>
          <p className="text-[11px] text-[#525a62]">
            Versão: <strong className="font-mono">{currentVersion}</strong>
            {' · '}
            Modo: <strong>{isDesktop ? 'Windows Desktop (.EXE)' : 'Navegador Web (AI Studio)'}</strong>
            {' · '}
            Criado por James Oliveira
          </p>
        </div>

        <div className="flex items-center gap-2">
          {isDesktop && usingOverride && (
            <button
              type="button"
              onClick={handleRollbackExe}
              className="h-[30px] px-3 bg-[#f3f4f6] hover:bg-white border border-[#b0b6bc] rounded-[2px] text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reverter para original
            </button>
          )}
          <button
            type="button"
            onClick={handleExportBackup}
            className="h-[30px] px-3 bg-[#2b2f33] hover:bg-[#3c4248] text-white rounded-[2px] text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Salvar Backup (.json)
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto vms-scroll p-4 space-y-4">
        {/* TOP SIDE-BY-SIDE: Full Installer ZIP (Left) + Quick Update ZIP (Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
          {/* LEFT: FULL INSTALLER ZIP (1-TIME SETUP) */}
          <section className="bg-white border-2 border-[#009944] rounded-[3px] p-5 flex flex-col justify-between gap-4 shadow-sm">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[#007a37] font-bold text-[14.5px]">
                  <PackageCheck className="w-5 h-5 shrink-0" />
                  <span>1. Instalador Completo (.zip)</span>
                </div>
                <span className="font-mono text-[10.5px] font-semibold px-2 py-0.5 bg-[#ecfdf3] text-[#166534] border border-[#bbf7d0] rounded-[2px]">
                  v1.3.9 · go2rtc incluso
                </span>
              </div>

              <p className="text-[12px] text-[#353d44]">
                Baixe este pacote <strong>uma vez</strong> para gerar o executável Windows (<strong>.EXE</strong>) já com o <strong>go2rtc.exe oficial embutido</strong> (vídeo ao vivo fluido RTSP → MSE/WebRTC), <strong>Digest Auth</strong> e o <strong>GERAR-EXE.bat</strong> automático.
              </p>

              <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-[#525a62] pt-1">
                <span>1. Baixe o ZIP completo</span>
                <span>2. Extraia tudo em uma pasta</span>
                <span>3. Duplo clique em <strong>GERAR-EXE.bat</strong></span>
                <span>4. O <strong>.exe</strong> sai em <code>executavel\</code></span>
              </div>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() =>
                  downloadVerifiedZip('full', FULL_ZIP_URL, 'MVideo-Security-Completo.zip', 1_000_000)
                }
                disabled={downloadingKind !== null}
                className="w-full h-[42px] px-5 bg-[#009944] hover:bg-[#007a37] disabled:bg-[#5c9c78] text-white text-[13px] font-bold rounded-[3px] flex items-center justify-center gap-2 shadow transition-colors cursor-pointer disabled:cursor-wait"
              >
                {downloadingKind === 'full' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verificando e baixando...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>Baixar Completo (.zip)</span>
                  </>
                )}
              </button>

              {fullStatus && !fullError && (
                <div className="bg-[#f0fdf4] border border-[#86efac] rounded-[2px] px-3 py-1.5 text-[11px] text-[#14532d] flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#16a34a] shrink-0" />
                  <span>{fullStatus}</span>
                </div>
              )}

              {fullError && (
                <div className="bg-[#fef2f2] border border-[#fca5a5] rounded-[2px] px-3 py-1.5 text-[11px] text-[#991b1b] flex items-center gap-2">
                  <AlertCircle className="w-3.5 h-3.5 text-[#dc2626] shrink-0" />
                  <span>{fullError}</span>
                </div>
              )}
            </div>
          </section>

          {/* RIGHT: QUICK UPDATE ZIP (DOWNLOAD HERE / APPLY INSIDE .EXE) */}
          <section className="bg-white border-2 border-[#1d64a6] rounded-[3px] p-5 flex flex-col justify-between gap-4 shadow-sm">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[#1d4e89] font-bold text-[14.5px]">
                  <RefreshCw className="w-5 h-5 shrink-0" />
                  <span>2. Atualização Rápida (.zip)</span>
                </div>
                <span className="font-mono text-[10.5px] font-semibold px-2 py-0.5 bg-[#eff6ff] text-[#1d4e89] border border-[#bfdbfe] rounded-[2px]">
                  v1.3.9 · leve
                </span>
              </div>

              {isDesktop ? (
                <p className="text-[12px] text-[#353d44]">
                  Baixou o arquivo <strong>MVideo-Security-Atualizacao.zip</strong> lá no Studio? Clique abaixo para selecioná-lo e atualizar o seu <strong>.EXE</strong> na hora, sem reinstalar nada e mantendo todos os DVRs salvos. Exige senha <strong>1022</strong>.
                </p>
              ) : (
                <p className="text-[12px] text-[#353d44]">
                  A cada mudança nova que fizermos aqui, clique no botão abaixo para baixar só a <strong>atualização em .zip</strong> (arquivo leve). Depois, dentro do <strong>.EXE</strong> no seu PC, abra a aba <strong>Atualizar</strong> e clique em <strong>Aplicar Atualização (.zip)</strong>.
                </p>
              )}

              <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-[#525a62] pt-1">
                <span>1. Baixe <strong>Atualização (.zip)</strong> aqui</span>
                <span>2. Abra o <strong>.EXE</strong> no seu PC</span>
                <span>3. Vá em <strong>Atualizar → Aplicar (.zip)</strong></span>
                <span>4. Digite <strong>1022</strong> e pronto!</span>
              </div>
            </div>

            <div className="space-y-2">
              {isDesktop ? (
                <button
                  type="button"
                  onClick={handleApplyZipInExe}
                  disabled={applyingZip}
                  className="w-full h-[42px] px-5 bg-[#1d64a6] hover:bg-[#174f85] disabled:opacity-60 text-white text-[13px] font-bold rounded-[3px] flex items-center justify-center gap-2 shadow transition-colors cursor-pointer disabled:cursor-wait"
                >
                  {applyingZip ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Aplicando atualização...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4" />
                      <span>Aplicar Atualização (.zip)</span>
                    </>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    downloadVerifiedZip('patch', PATCH_ZIP_URL, 'MVideo-Security-Atualizacao.zip', 50_000)
                  }
                  disabled={downloadingKind !== null}
                  className="w-full h-[42px] px-5 bg-[#1d64a6] hover:bg-[#174f85] disabled:opacity-60 text-white text-[13px] font-bold rounded-[3px] flex items-center justify-center gap-2 shadow transition-colors cursor-pointer disabled:cursor-wait"
                >
                  {downloadingKind === 'patch' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Verificando e baixando...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      <span>Baixar Atualização (.zip)</span>
                    </>
                  )}
                </button>
              )}

              {patchStatus && !patchError && (
                <div className="bg-[#eff6ff] border border-[#93c5fd] rounded-[2px] px-3 py-1.5 text-[11px] text-[#1e3a8a] flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#1d64a6] shrink-0" />
                  <span>{patchStatus}</span>
                </div>
              )}

              {patchError && (
                <div className="bg-[#fef2f2] border border-[#fca5a5] rounded-[2px] px-3 py-1.5 text-[11px] text-[#991b1b] flex items-center gap-2">
                  <AlertCircle className="w-3.5 h-3.5 text-[#dc2626] shrink-0" />
                  <span>{patchError}</span>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* BOTTOM: Folder Map (Left) + History (Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section className="bg-white border border-[#b8bec4] rounded-[2px] p-4 flex flex-col gap-2">
            <div className="flex items-center gap-2 border-b border-[#e2e5e8] pb-2">
              <Folder className="w-4 h-4 text-[#0078d7]" />
              <h3 className="text-[13px] font-bold">Pastas Criadas Automaticamente</h3>
            </div>
            <div className="space-y-1.5">
              {folderEntries.map((item) => (
                <div
                  key={item.key}
                  className="bg-[#f4f6f7] border border-[#cfd5da] rounded-[2px] px-2.5 py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-[11px] font-semibold text-[#1f2428] truncate">{item.path}</div>
                    <div className="text-[10px] text-[#525a62] truncate">{item.desc}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleOpenFolder(item.key, item.path)}
                    className="p-1.5 bg-white hover:bg-[#e5f5ec] border border-[#c0c6cc] rounded-[2px] text-[#007a37] cursor-pointer shrink-0"
                    title={isDesktop ? 'Abrir pasta no Explorer' : 'Copiar caminho'}
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section className="bg-white border border-[#b8bec4] rounded-[2px] overflow-hidden flex flex-col">
            <div className="px-3 py-2 bg-[#bfc3c6] border-b border-[#a7adb2] flex items-center gap-2 text-[12px] font-bold">
              <History className="w-4 h-4 text-[#353d44]" />
              <span>Histórico de Atualizações</span>
            </div>
            <div className="overflow-x-auto flex-1">
              <table className="w-full text-[11.5px] border-collapse">
                <thead className="bg-[#e6e9ec] border-b border-[#c5c9cd] text-left">
                  <tr>
                    <th className="py-1.5 px-3">Data / Hora</th>
                    <th className="py-1.5 px-3">Versão</th>
                    <th className="py-1.5 px-3">Arquivo</th>
                    <th className="py-1.5 px-3">Tipo</th>
                  </tr>
                </thead>
                <tbody>
                  {updateHistory.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-[#6b7280]">
                        Nenhuma atualização aplicada ainda.
                      </td>
                    </tr>
                  ) : (
                    updateHistory.map((h) => (
                      <tr key={h.id} className="border-b border-[#e4e7ea]" title={h.notes}>
                        <td className="py-1.5 px-3 font-mono tabular-nums whitespace-nowrap">{h.appliedAt}</td>
                        <td className="py-1.5 px-3 font-mono font-semibold">{h.version}</td>
                        <td className="py-1.5 px-3 truncate max-w-[140px]">{h.filename}</td>
                        <td className="py-1.5 px-3 capitalize">{h.kind}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
