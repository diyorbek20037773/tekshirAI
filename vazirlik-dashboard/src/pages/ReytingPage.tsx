import { useState, useMemo } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, AlertTriangle, Trophy, Table2 } from 'lucide-react';
import TopBar from '../components/layout/TopBar';
import { PageBody, Card, MeterBar } from '../components/shared/Glass';
import { LevelTag, RiskDot } from '../components/shared/RiskTag';
import { generateViloyatStats } from '../data';
import { useRiskIndex } from '../data/useRiskIndex';
import { RISK_META } from '../utils/risk';
import { formatNumber, shortViloyat } from '../utils/format';
import { interpolateColor } from '../utils/colors';
import type { ViloyatTalimStats } from '../types';

type SortKey = 'xavf' | 'ortacha_ball' | 'davomat_foizi' | 'maktablar_soni' | 'oquvchilar_soni' | 'ai_tekshiruvlar';

function SortHeader({ label, field, sortKey, asc, onSort }: {
  label: string; field: SortKey; sortKey: SortKey; asc: boolean; onSort: (k: SortKey) => void;
}) {
  const active = sortKey === field;
  const Icon = !active ? ArrowUpDown : asc ? ArrowUp : ArrowDown;
  return (
    <th scope="col" aria-sort={active ? (asc ? 'ascending' : 'descending') : 'none'} className="px-3 py-2.5 text-left">
      <button type="button" onClick={() => onSort(field)}
        className={`flex items-center gap-1 text-[11px] font-medium whitespace-nowrap cursor-pointer ${active ? 'text-[#1D4ED8]' : 'text-slate-500 hover:text-slate-800'}`}>
        {label}
        <Icon size={11} className={active ? 'text-[#2563EB]' : 'text-slate-300'} />
      </button>
    </th>
  );
}

export default function ReytingPage() {
  const viloyatlar = useMemo(() => generateViloyatStats(), []);
  const risk = useRiskIndex();
  const [sortKey, setSortKey] = useState<SortKey>('xavf');
  const [sortAsc, setSortAsc] = useState(false);

  const riskOf = (v: ViloyatTalimStats) => risk?.byViloyat.get(v.nom) ?? null;

  const sorted = useMemo(() => {
    const val = (v: ViloyatTalimStats): number =>
      sortKey === 'xavf' ? (risk?.byViloyat.get(v.nom)?.score ?? 0) : v[sortKey];
    return [...viloyatlar].sort((a, b) => (sortAsc ? val(a) - val(b) : val(b) - val(a)));
  }, [viloyatlar, sortKey, sortAsc, risk]);

  const top5 = useMemo(() => [...viloyatlar].sort((a, b) => b.ortacha_ball - a.ortacha_ball).slice(0, 5), [viloyatlar]);
  // "Needs attention" = regions whose risk level is red, highest score first.
  const attention = risk ? risk.viloyatlar.filter(v => v.level === 'korish') : [];

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc(!sortAsc);
    else { setSortKey(key); setSortAsc(false); }
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <TopBar title="Reyting" subtitle="Viloyatlar bo'yicha ta'lim sifati" />

      <PageBody>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
          <Card title="E'tiborga muhtoj viloyatlar" subtitle="Xavf bali 40 va undan yuqori" icon={AlertTriangle} iconColor="#ef4444">
            {!risk ? (
              <p className="text-xs text-slate-500 py-2">Xavf bali hisoblanmoqda...</p>
            ) : attention.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">Hozircha ko'rish kerak bo'lgan viloyat yo'q.</p>
            ) : (
              <ul className="divide-y divide-slate-200/60">
                {attention.map(r => {
                  const v = viloyatlar.find(x => x.nom === r.name);
                  return (
                    <li key={r.name} className="py-3 first:pt-1">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-slate-900 flex-1 truncate">{shortViloyat(r.name)}</p>
                        <LevelTag level={r.level} score={r.score} />
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {formatNumber(r.counts.korish)} ta maktab ko'rish kerak
                        {v && <> · ball {v.ortacha_ball}% · davomat {v.davomat_foizi}%</>}
                      </p>
                      {v && v.eng_zaif_mavzular.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          <span className="text-[11px] text-slate-500 self-center">{v.eng_zaif_fan}:</span>
                          {v.eng_zaif_mavzular.map(m => <span key={m} className="tag">{m}</span>)}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card title="Eng yuqori natija" subtitle="O'rtacha ball bo'yicha 5 ta viloyat" icon={Trophy} iconColor="#eab308">
            <ol className="space-y-3">
              {top5.map((v, i) => (
                <li key={v.kod}>
                  <div className="flex items-baseline gap-2">
                    <span className="w-4 text-right text-[11px] text-slate-400 tabular-nums">{i + 1}</span>
                    <span className="text-sm text-slate-800 flex-1 truncate">{shortViloyat(v.nom)}</span>
                    <span className="text-xs text-slate-500">{formatNumber(v.maktablar_soni)} maktab</span>
                    <span className="w-10 text-right text-sm font-semibold tabular-nums" style={{ color: interpolateColor(v.ortacha_ball, 100) }}>{v.ortacha_ball}%</span>
                  </div>
                  <div className="ml-6 mt-1.5"><MeterBar value={v.ortacha_ball} color={interpolateColor(v.ortacha_ball, 100)} /></div>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <Card title="Barcha viloyatlar" subtitle="Ustun nomini bosib saralang" icon={Table2} iconColor="#3b82f6" flush>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead>
                <tr className="border-b border-slate-200/60">
                  <th scope="col" className="px-3 py-2.5 text-left text-[11px] font-medium text-slate-500 w-8">#</th>
                  <th scope="col" className="px-3 py-2.5 text-left text-[11px] font-medium text-slate-500">Viloyat</th>
                  <SortHeader label="Xavf" field="xavf" sortKey={sortKey} asc={sortAsc} onSort={handleSort} />
                  <SortHeader label="Ball" field="ortacha_ball" sortKey={sortKey} asc={sortAsc} onSort={handleSort} />
                  <SortHeader label="Davomat" field="davomat_foizi" sortKey={sortKey} asc={sortAsc} onSort={handleSort} />
                  <SortHeader label="Maktab" field="maktablar_soni" sortKey={sortKey} asc={sortAsc} onSort={handleSort} />
                  <SortHeader label="O'quvchi" field="oquvchilar_soni" sortKey={sortKey} asc={sortAsc} onSort={handleSort} />
                  <SortHeader label="AI tekshiruv" field="ai_tekshiruvlar" sortKey={sortKey} asc={sortAsc} onSort={handleSort} />
                </tr>
              </thead>
              <tbody>
                {sorted.map((v, i) => {
                  const r = riskOf(v);
                  return (
                    <tr key={v.kod} className="border-t border-slate-200/50 hover:bg-white/50 transition-colors">
                      <td className="px-3 py-2.5 text-xs text-slate-400 tabular-nums">{i + 1}</td>
                      <td className="px-3 py-2.5 text-sm text-slate-800 whitespace-nowrap">{shortViloyat(v.nom)}</td>
                      <td className="px-3 py-2.5">
                        {r ? (
                          <span className="flex items-center gap-1.5 text-sm text-slate-800 tabular-nums" title={`${r.score} — ${RISK_META[r.level].label}`}>
                            <RiskDot level={r.level} size={9} />{r.score}
                          </span>
                        ) : <span className="text-slate-400">—</span>}
                      </td>
                      <td className="px-3 py-2.5 text-sm font-semibold tabular-nums" style={{ color: interpolateColor(v.ortacha_ball, 100) }}>{v.ortacha_ball}%</td>
                      <td className="px-3 py-2.5 text-sm text-slate-600 tabular-nums">{v.davomat_foizi}%</td>
                      <td className="px-3 py-2.5 text-sm text-slate-600 tabular-nums">{formatNumber(v.maktablar_soni)}</td>
                      <td className="px-3 py-2.5 text-sm text-slate-600 tabular-nums">{formatNumber(v.oquvchilar_soni)}</td>
                      <td className="px-3 py-2.5 text-sm text-slate-600 tabular-nums">{formatNumber(v.ai_tekshiruvlar)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </PageBody>
    </div>
  );
}
