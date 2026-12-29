import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react';
import { pad2 } from '../utils/formatters';

const MONTH_NAMES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

const WEEKDAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

interface DvrCalendarPickerProps {
  /** Format: YYYY-MM-DDTHH:mm or YYYY-MM-DDTHH:mm:ss */
  value: string;
  onChange: (nextValue: string) => void;
  /** Recorded day strings YYYY-MM-DD returned from the DVR HDD */
  recordedDays: Set<string>;
  /** Whether the HDD month query is currently loading */
  loadingDays?: boolean;
  /** Honest status notice (e.g. needsExeUpdate or DVR error) */
  statusNotice?: string | null;
  /** Called when the visible month changes or popover opens so parent can query real DVR HDD days */
  onMonthChange?: (year: number, month: number) => void;
}

function parseDateTimeValue(val: string) {
  const [dPart = '', tPart = '00:00:00'] = String(val || '').split('T');
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dPart);
  const now = new Date();
  const year = dm ? Number(dm[1]) : now.getFullYear();
  const month = dm ? Number(dm[2]) : now.getMonth() + 1;
  const day = dm ? Number(dm[3]) : now.getDate();

  const tm = /^(\d{2}):(\d{2})(?::(\d{2}))?/.exec(tPart);
  const hour = tm ? Math.min(23, Math.max(0, Number(tm[1]))) : 0;
  const minute = tm ? Math.min(59, Math.max(0, Number(tm[2]))) : 0;
  const second = tm && tm[3] ? Math.min(59, Math.max(0, Number(tm[3]))) : 0;

  return { year, month, day, hour, minute, second };
}

function buildValue(year: number, month: number, day: number, hour: number, minute: number, second: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}T${pad2(hour)}:${pad2(minute)}:${pad2(second)}`;
}

/**
 * Faithful SIM Next Buscar Gravação calendar dropdown:
 * - Trigger shows DD-MM-YYYY HH:MM:SS in dark slate
 * - Popover highlights every day that actually has recordings on the DVR HDD in solid green
 */
export const DvrCalendarPicker: React.FC<DvrCalendarPickerProps> = ({
  value,
  onChange,
  recordedDays,
  loadingDays = false,
  statusNotice = null,
  onMonthChange,
}) => {
  const parsed = useMemo(() => parseDateTimeValue(value), [value]);
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(parsed.year);
  const [viewMonth, setViewMonth] = useState(parsed.month);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setViewYear(parsed.year);
    setViewMonth(parsed.month);
  }, [parsed.year, parsed.month]);

  useEffect(() => {
    if (!open) return;
    onMonthChange?.(viewYear, viewMonth);
  }, [open, viewYear, viewMonth, onMonthChange]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [open]);

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth - 1, 1).getDay(); // 0=Sun
    const daysInMonth = new Date(viewYear, viewMonth, 0).getDate();
    const prevMonthDays = new Date(viewYear, viewMonth - 1, 0).getDate();

    const cells: Array<{
      year: number;
      month: number;
      day: number;
      inCurrentMonth: boolean;
      iso: string;
    }> = [];

    for (let i = firstWeekday - 1; i >= 0; i--) {
      const d = prevMonthDays - i;
      const pm = viewMonth === 1 ? 12 : viewMonth - 1;
      const py = viewMonth === 1 ? viewYear - 1 : viewYear;
      cells.push({ year: py, month: pm, day: d, inCurrentMonth: false, iso: `${py}-${pad2(pm)}-${pad2(d)}` });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        year: viewYear,
        month: viewMonth,
        day: d,
        inCurrentMonth: true,
        iso: `${viewYear}-${pad2(viewMonth)}-${pad2(d)}`,
      });
    }
    const rem = 42 - cells.length;
    for (let d = 1; d <= rem; d++) {
      const nm = viewMonth === 12 ? 1 : viewMonth + 1;
      const ny = viewMonth === 12 ? viewYear + 1 : viewYear;
      cells.push({ year: ny, month: nm, day: d, inCurrentMonth: false, iso: `${ny}-${pad2(nm)}-${pad2(d)}` });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const selectedIso = `${parsed.year}-${pad2(parsed.month)}-${pad2(parsed.day)}`;
  const displayLabel = `${pad2(parsed.day)}-${pad2(parsed.month)}-${parsed.year} ${pad2(parsed.hour)}:${pad2(parsed.minute)}:${pad2(parsed.second)}`;
  const timeLabel = `${pad2(parsed.hour)}:${pad2(parsed.minute)}:${pad2(parsed.second)}`;

  const shiftMonth = (delta: number) => {
    let m = viewMonth + delta;
    let y = viewYear;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    setViewYear(y);
    setViewMonth(m);
  };

  const shiftTime = (deltaSec: number) => {
    const total = Math.max(0, Math.min(86399, parsed.hour * 3600 + parsed.minute * 60 + parsed.second + deltaSec));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    onChange(buildValue(parsed.year, parsed.month, parsed.day, h, m, s));
  };

  return (
    <div ref={rootRef} className="relative w-full">
      {/* Dark slate trigger matching SIM Next */}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full h-[26px] flex items-center bg-[#53606c] hover:bg-[#495661] border border-[#3d464f] rounded-[2px] text-white font-mono text-[10.5px] overflow-hidden cursor-pointer"
      >
        <span className="flex-1 text-left px-2 tabular-nums">{displayLabel}</span>
        <span className="h-full w-[22px] bg-[#e5e7eb] text-[#1f2937] flex items-center justify-center border-l border-[#3d464f]">
          <ChevronDown className="w-3.5 h-3.5" />
        </span>
      </button>

      {open && (
        <div className="absolute left-0 top-[29px] z-50 w-[238px] bg-[#7c8894] border border-[#eef0f2] shadow-2xl p-2 text-[#111827]">
          {/* Inner calendar frame matching SIM Next image_58b5d887.png */}
          <div className="border border-white/75 bg-[#87939f] p-2">
            <div className="flex items-center justify-between mb-2 px-1">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                className="p-0.5 text-[#1f2937] hover:bg-white/20 rounded cursor-pointer"
                title="Mês anterior"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-[11.5px] font-bold text-[#111827]">
                {MONTH_NAMES[viewMonth - 1]} de {viewYear}
              </span>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                className="p-0.5 text-[#1f2937] hover:bg-white/20 rounded cursor-pointer"
                title="Próximo mês"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Weekday header */}
            <div className="grid grid-cols-7 gap-0 mb-1 text-center text-[10.5px] font-bold text-[#111827]">
              {WEEKDAYS.map((wd, i) => (
                <div key={i} className="py-0.5">
                  {wd}
                </div>
              ))}
            </div>

            {/* Days grid — real HDD recorded days glow solid green */}
            <div className="grid grid-cols-7 gap-[1px]">
              {calendarCells.map((cell) => {
                const hasRec = recordedDays.has(cell.iso);
                const isSelected = cell.iso === selectedIso;
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => {
                      onChange(buildValue(cell.year, cell.month, cell.day, parsed.hour, parsed.minute, parsed.second));
                    }}
                    title={hasRec ? `${cell.iso} · Gravação encontrada no HD` : `${cell.iso} · Sem gravação confirmada`}
                    className={`h-[22px] text-[10.5px] font-semibold flex items-center justify-center cursor-pointer transition-colors ${
                      hasRec
                        ? 'bg-[#00b848] hover:bg-[#00a03f] text-[#052e16]'
                        : cell.inCurrentMonth
                        ? 'bg-transparent hover:bg-white/20 text-[#111827]'
                        : 'bg-transparent hover:bg-white/10 text-[#4b5563]/80'
                    } ${!cell.inCurrentMonth && hasRec ? 'opacity-70' : ''} ${
                      isSelected ? 'ring-2 ring-inset ring-[#22d3ee] font-bold' : ''
                    }`}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bottom Time input matching SIM Next */}
          <div className="mt-2 flex items-center bg-[#5d6a75] border border-[#3d464f] h-[24px] overflow-hidden">
            <input
              type="text"
              value={timeLabel}
              onChange={(e) => {
                const m = /^(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/.exec(e.target.value.trim());
                if (!m) return;
                const h = Math.min(23, Number(m[1]));
                const min = Math.min(59, Number(m[2]));
                const sec = m[3] ? Math.min(59, Number(m[3])) : 0;
                onChange(buildValue(parsed.year, parsed.month, parsed.day, h, min, sec));
              }}
              aria-label="Horário (HH:MM:SS)"
              className="flex-1 min-w-0 bg-transparent text-white font-mono text-[11px] text-right px-2 focus:outline-none tabular-nums"
            />
            <div className="flex flex-col h-full w-[16px] bg-[#e5e7eb] border-l border-[#3d464f]">
              <button
                type="button"
                onClick={() => shiftTime(60)}
                className="flex-1 flex items-center justify-center hover:bg-white text-[#1f2937] cursor-pointer"
                title="+1 min"
              >
                <ChevronUp className="w-2.5 h-2.5" />
              </button>
              <button
                type="button"
                onClick={() => shiftTime(-60)}
                className="flex-1 flex items-center justify-center hover:bg-white text-[#1f2937] border-t border-[#cbd5e1] cursor-pointer"
                title="-1 min"
              >
                <ChevronDown className="w-2.5 h-2.5" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="h-full w-[22px] bg-[#e5e7eb] hover:bg-white text-[#1f2937] border-l border-[#3d464f] flex items-center justify-center cursor-pointer"
              title="Confirmar data e hora"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Honest HDD status line */}
          {(loadingDays || statusNotice) && (
            <div className="mt-1.5 text-[9.5px] leading-tight text-white/95 bg-black/35 px-1.5 py-1 rounded-[1px]">
              {loadingDays ? 'Consultando dias gravados no HD do DVR...' : statusNotice}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
