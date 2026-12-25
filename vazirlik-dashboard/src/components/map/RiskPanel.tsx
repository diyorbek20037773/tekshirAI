import { useState } from 'react';
import { ChevronLeft, ChevronRight, Search, X, Info } from 'lucide-react';
import type { SchoolRisk, ViloyatRisk, TumanRisk, LevelCounts } from '../../data/riskIndex';
import { RISK_META, RISK_ORDER, FACTORS, type RiskLevel } from '../../utils/risk';
import { RiskDot as Dot, LevelTag } from '../shared/RiskTag';
import { generateSinflar } from '../../data';
import { shortTuman, shortViloyat } from './riskStyle';

/* ─────────────── small building blocks ─────────────── */

function formatCount(n: number): string {
  return n.toLocaleString('ru-RU').replace(/,/g, ' ');
}

/* ─────────────── header ─────────────── */

export interface Crumb { label: string; onClick?: () => void }

export interface SearchItem { type: 'viloyat' | 'tuman'; name: string; parent?: string; kod?: string }

interface HeaderProps {
  crumbs: Crumb[];
  title: string;
  areaScore: { score: number; level: RiskLevel } | null;
  onBack: (() => void) | null;
  searchQuery: string;
  onSearchQuery: (q: string) => void;
  searchResults: SearchItem[];
  onSearchSelect: (item: SearchItem) => void;
}

export function PanelHeader({ crumbs, title, areaScore, onBack, searchQuery, onSearchQuery, searchResults, onSearchSelect }: HeaderProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const close = () => { setSearchOpen(false); onSearchQuery(''); };

  return (
    <div className="px-4 pt-3 pb-3 border-b border-white/60">
      <div className="flex items-center gap-1 min-w-0">
        {onBack && (
          <button type="button" onClick={onBack} className="icon-btn -ml-1.5" aria-label="Orqaga" title="Orqaga">
            <ChevronLeft size={16} />
          </button>
        )}
        <nav aria-label="Joylashuv" className="flex items-center gap-1 min-w-0 flex-1 text-[11px] text-slate-500">
          {crumbs.map((c, i) => (
            <span key={i} className="flex items-center gap-1 min-w-0">
              {i > 0 && <ChevronRight size={11} className="text-slate-300 shrink-0" />}
              {c.onClick ? (
                <button type="button" onClick={c.onClick} className="truncate hover:text-slate-800 cursor-pointer">{c.label}</button>
              ) : (
                <span className="truncate text-slate-700">{c.label}</span>
              )}
            </span>
          ))}
        </nav>
        <button type="button" onClick={() => (searchOpen ? close() : setSearchOpen(true))}
          className="icon-btn -mr-1.5" aria-label={searchOpen ? 'Qidiruvni yopish' : 'Qidirish'} title="Qidirish">
          {searchOpen ? <X size={15} /> : <Search size={15} />}
        </button>
      </div>

      {searchOpen && (
        <div className="mt-2">
          <label className="sr-only" htmlFor="area-search">Viloyat yoki tuman</label>
          <input id="area-search" autoFocus value={searchQuery} onChange={e => onSearchQuery(e.target.value)}
            onKeyDown={e => { if (e.key === 'Escape') close(); }}
            placeholder="Masalan: Termiz"
            className="w-full rounded-lg bg-white/70 border border-slate-200/80 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/25" />
          {searchResults.length > 0 && (
            <ul className="mt-1.5 max-h-56 overflow-y-auto rounded-lg bg-white/70 border border-slate-200/70">
              {searchResults.map((r, i) => (
                <li key={i}>
                  <button type="button" onClick={() => { onSearchSelect(r); close(); }}
                    className="w-full text-left px-3 py-2 hover:bg-white cursor-pointer flex items-baseline gap-2">
                    <span className="text-sm text-slate-800 truncate">{r.name}</span>
                    {r.parent && <span className="text-[11px] text-slate-400 truncate">{r.parent}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {searchQuery.trim() && searchResults.length === 0 && (
            <p className="mt-1.5 text-xs text-slate-500">Hech narsa topilmadi. Viloyat yoki tuman nomini kiriting.</p>
          )}
        </div>
      )}

      <div className="mt-1.5 flex items-center gap-2 min-w-0">
        <h2 className="text-lg font-semibold text-slate-900 truncate">{title}</h2>
        {areaScore && (
          <span className="ml-auto flex items-center gap-1.5 shrink-0 text-xs text-slate-500" title="Hudud xavf bali">
            <Dot level={areaScore.level} size={8} />
            <span className="tabular-nums font-semibold text-slate-800">{areaScore.score}</span>
          </span>
        )}
      </div>
    </div>
  );
}

/* ─────────────── selected school: score + why ─────────────── */

export function SchoolDetail({ s, onClose }: { s: SchoolRisk; onClose: () => void }) {
  const m = s.maktab;
  const reasons = s.factors.filter(f => f.points >= 1).slice(0, 3);
  const weakest = [...generateSinflar(m.id, m.ortacha_ball)].sort((a, b) => a.ortacha_ball - b.ortacha_ball).slice(0, 3);

  return (
    <section aria-label="Tanlangan maktab" className="mx-3 mt-3 rounded-xl bg-white/70 border border-[#2563EB]/40 p-3.5">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-slate-900 leading-snug">{m.nom}</h3>
          <p className="text-[11px] text-slate-500 truncate">{shortTuman(m.tuman)} · {shortViloyat(m.viloyat)}</p>
        </div>
        <button type="button" onClick={onClose} className="icon-btn -mr-1.5 -mt-1" aria-label="Maktabni yopish" title="Yopish">
          <X size={15} />
        </button>
      </div>

      <div className="mt-3 flex items-end gap-3">
        <p className="leading-none">
          <span className="text-4xl font-semibold tabular-nums text-slate-900">{s.score}</span>
          <span className="text-sm text-slate-400">/100</span>
        </p>
        <div className="pb-0.5"><LevelTag level={s.level} /></div>
      </div>

      <h4 className="mt-4 text-[11px] font-medium text-slate-500">Nega shu ball?</h4>
      {reasons.length === 0 ? (
        <p className="mt-1 text-xs text-slate-600">Barcha ko'rsatkichlar me'yorda.</p>
      ) : (
        <ul className="mt-1.5 space-y-2">
          {reasons.map(f => (
            <li key={f.key}>
              <div className="flex items-baseline gap-2 text-xs">
                <span className="text-slate-700 flex-1 min-w-0 truncate">{f.label}</span>
                <span className="text-slate-500 tabular-nums">{f.value}</span>
                <span className="w-8 text-right font-semibold text-slate-800 tabular-nums">+{Math.round(f.points)}</span>
              </div>
              <div className="mt-1 h-1 rounded-full bg-slate-200/70 overflow-hidden">
                <div className="h-full rounded-full bg-slate-500" style={{ width: `${(f.points / f.weight) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-3 text-[11px] text-slate-500">
        {formatCount(m.oquvchilar_soni)} o'quvchi · {m.sinflar_soni} sinf
      </p>
      {weakest.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-slate-500">Eng zaif sinflar:</span>
          {weakest.map(c => (
            <span key={c.id} className="tag tabular-nums">{c.nom} · {c.ortacha_ball}%</span>
          ))}
        </div>
      )}
    </section>
  );
}

/* ─────────────── queue ─────────────── */

export type QueueTab = 'hudud' | 'maktab';

interface QueueProps {
  tab: QueueTab;
  onTab: ((t: QueueTab) => void) | null;   // null → tabs hidden (district level)
  areaTabLabel: string;                      // "Viloyatlar" | "Tumanlar"
  schools: SchoolRisk[];
  areas: (ViloyatRisk | TumanRisk)[];
  showSchoolPlace: boolean;                  // show district name in school rows
  filter: RiskLevel | null;
  onFilter: (f: RiskLevel | null) => void;
  selectedSchoolId: number | null;
  hoverKey: string | number | null;
  onHover: (key: string | number | null) => void;
  onSelectSchool: (s: SchoolRisk) => void;
  onSelectArea: (name: string) => void;
}

const PAGE = 25;

function countSchools(schools: SchoolRisk[]): LevelCounts {
  const c: LevelCounts = { korish: 0, navbat: 0, kuzatuv: 0 };
  for (const s of schools) c[s.level]++;
  return c;
}

function countAreas(areas: (ViloyatRisk | TumanRisk)[]): LevelCounts {
  const c: LevelCounts = { korish: 0, navbat: 0, kuzatuv: 0 };
  for (const a of areas) c[a.level]++;
  return c;
}

export function RiskQueue(props: QueueProps) {
  const { tab, onTab, areaTabLabel, schools, areas, filter, onFilter } = props;
  const isAreas = tab === 'hudud' && onTab !== null;
  const counts = isAreas ? countAreas(areas) : countSchools(schools);

  return (
    <div className="px-3 pt-3">
      {onTab && (
        <div role="tablist" aria-label="Ro'yxat turi" className="segmented mb-2.5">
          <button type="button" role="tab" aria-selected={tab === 'hudud'} onClick={() => onTab('hudud')}>{areaTabLabel}</button>
          <button type="button" role="tab" aria-selected={tab === 'maktab'} onClick={() => onTab('maktab')}>Maktablar</button>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Xavf darajasi bo'yicha saralash">
        {RISK_ORDER.map(l => (
          <button key={l} type="button" aria-pressed={filter === l}
            onClick={() => onFilter(filter === l ? null : l)}
            className="tag tag-btn">
            <Dot level={l} size={8} />
            {RISK_META[l].label}
            <span className="tabular-nums text-slate-500">{formatCount(counts[l])}</span>
          </button>
        ))}
      </div>

      <QueueList key={`${tab}-${filter ?? 'all'}-${isAreas ? areas[0]?.name : schools[0]?.maktab.id}`} {...props} isAreas={isAreas} />
    </div>
  );
}

function QueueList({ isAreas, schools, areas, filter, showSchoolPlace, selectedSchoolId, hoverKey, onHover, onSelectSchool, onSelectArea, areaTabLabel }: QueueProps & { isAreas: boolean }) {
  const [limit, setLimit] = useState(PAGE);

  if (isAreas) {
    const list = filter ? areas.filter(a => a.level === filter) : areas;
    if (list.length === 0) return <EmptyFilter what={areaTabLabel.toLowerCase()} />;
    return (
      <ol className="mt-3 pb-3 space-y-1">
        {list.map((a, i) => (
          <li key={a.name}>
            {i === 0 && <FirstLabel />}
            <button type="button"
              onClick={() => onSelectArea(a.name)}
              onMouseEnter={() => onHover(a.name)} onMouseLeave={() => onHover(null)}
              onFocus={() => onHover(a.name)} onBlur={() => onHover(null)}
              className={`queue-row ${i === 0 ? 'queue-row-first' : ''} ${hoverKey === a.name ? 'is-hover' : ''}`}>
              <span className="w-5 text-right text-[11px] text-slate-400 tabular-nums shrink-0">{i + 1}</span>
              <Dot level={a.level} />
              <span className="min-w-0 flex-1 text-left">
                <span className="block text-sm text-slate-800 truncate">{'tumanlar' in a ? shortViloyat(a.name) : shortTuman(a.name)}</span>
                <span className="block text-[11px] text-slate-500 truncate">
                  {a.counts.korish > 0 ? `${formatCount(a.counts.korish)} ta maktab ko'rish kerak` : "Ko'rish kerak maktab yo'q"}
                  {a.mainFactor && a.counts.korish > 0 ? ` · ${a.mainFactor.label.toLowerCase()}` : ''}
                </span>
              </span>
              <span className="text-sm font-semibold text-slate-800 tabular-nums shrink-0">{a.score}</span>
            </button>
          </li>
        ))}
      </ol>
    );
  }

  const list = filter ? schools.filter(s => s.level === filter) : schools;
  if (list.length === 0) return <EmptyFilter what="maktab" />;
  const shown = list.slice(0, limit);

  return (
    <>
      <ol className="mt-3 space-y-1">
        {shown.map((s, i) => {
          const top = s.factors[0];
          const selected = s.maktab.id === selectedSchoolId;
          return (
            <li key={s.maktab.id}>
              {i === 0 && <FirstLabel />}
              <button type="button"
                aria-current={selected ? 'true' : undefined}
                onClick={() => onSelectSchool(s)}
                onMouseEnter={() => onHover(s.maktab.id)} onMouseLeave={() => onHover(null)}
                onFocus={() => onHover(s.maktab.id)} onBlur={() => onHover(null)}
                className={`queue-row ${i === 0 ? 'queue-row-first' : ''} ${selected ? 'is-selected' : ''} ${hoverKey === s.maktab.id ? 'is-hover' : ''}`}>
                <span className="w-5 text-right text-[11px] text-slate-400 tabular-nums shrink-0">{i + 1}</span>
                <Dot level={s.level} />
                <span className="min-w-0 flex-1 text-left">
                  <span className="block text-sm text-slate-800 truncate">{s.maktab.raqam}-sonli maktab</span>
                  <span className="block text-[11px] text-slate-500 truncate">
                    {showSchoolPlace ? `${shortTuman(s.maktab.tuman)} · ` : ''}
                    {top && top.points >= 1 ? `${top.short} ${top.value}` : "Ko'rsatkichlar me'yorda"}
                  </span>
                </span>
                <span className="text-sm font-semibold text-slate-800 tabular-nums shrink-0">{s.score}</span>
              </button>
            </li>
          );
        })}
      </ol>
      {list.length > limit ? (
        <button type="button" onClick={() => setLimit(limit + PAGE)}
          className="mt-2 mb-3 w-full rounded-lg py-2 text-xs font-medium text-slate-600 hover:bg-white/60 cursor-pointer">
          Yana {Math.min(PAGE, list.length - limit)} tasini ko'rsatish
          <span className="text-slate-400"> · jami {formatCount(list.length)}</span>
        </button>
      ) : <div className="h-3" />}
    </>
  );
}

function FirstLabel() {
  return <p className="px-2 pb-1 text-[10px] font-medium uppercase tracking-wide text-slate-500">Birinchi navbatda</p>;
}

function EmptyFilter({ what }: { what: string }) {
  return <p className="mt-4 mb-4 px-2 text-xs text-slate-500">Bu darajada {what} yo'q. Boshqa darajani tanlang yoki filtrni olib tashlang.</p>;
}

/* ─────────────── formula explainer ─────────────── */

export function FormulaNote() {
  return (
    <details className="mx-3 mb-3 mt-1 rounded-lg text-[11px] text-slate-600 group">
      <summary className="flex items-center gap-1.5 px-2 py-2 cursor-pointer text-slate-500 hover:text-slate-800 list-none">
        <Info size={13} className="shrink-0" />
        Xavf bali qanday hisoblanadi?
      </summary>
      <div className="px-2 pb-1 space-y-1.5 leading-relaxed">
        <p>Har bir maktab uchun 0–100 ball. Ko'rsatkich me'yordan qancha past bo'lsa, shuncha ball qo'shiladi:</p>
        <ul className="space-y-0.5">
          {FACTORS.map(f => (
            <li key={f.key} className="flex gap-2">
              <span className="flex-1">{f.label}</span>
              <span className="tabular-nums text-slate-500">{f.format(f.ok)} → {f.format(f.worst)}</span>
              <span className="w-10 text-right tabular-nums font-medium text-slate-700">{f.weight}</span>
            </li>
          ))}
        </ul>
        <p>Faollik — TekshirAI orqali tekshirilgan vazifalar soni o'quvchilar soniga nisbatan.</p>
        <p>Tuman va viloyat bali — undagi eng xavfli chorak maktablarning o'rtacha bali.</p>
      </div>
    </details>
  );
}
