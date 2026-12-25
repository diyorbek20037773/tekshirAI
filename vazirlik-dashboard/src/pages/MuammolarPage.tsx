import { useMemo } from 'react';
import { AlertTriangle, Lightbulb, Gauge, ListChecks } from 'lucide-react';
import TopBar from '../components/layout/TopBar';
import { PageBody, Card } from '../components/shared/Glass';
import { LevelTag, RiskDot } from '../components/shared/RiskTag';
import { generateViloyatStats, generateMuammolar } from '../data';
import { useRiskIndex } from '../data/useRiskIndex';
import { RISK_META, RISK_ORDER } from '../utils/risk';
import { shortViloyat } from '../utils/format';
import { interpolateColor } from '../utils/colors';

export default function MuammolarPage() {
  const viloyatlar = useMemo(() => generateViloyatStats(), []);
  const muammolar = useMemo(() => generateMuammolar(), []);
  const risk = useRiskIndex();

  // Region problems, ordered by the region's risk score (highest first).
  const ordered = useMemo(() => {
    if (!risk) return muammolar;
    const score = (nom: string) => risk.byViloyat.get(nom)?.score ?? 0;
    return [...muammolar].sort((a, b) => score(b.viloyat_nom) - score(a.viloyat_nom));
  }, [muammolar, risk]);

  const regionCounts = useMemo(() => {
    const c = { korish: 0, navbat: 0, kuzatuv: 0 };
    if (risk) for (const v of risk.viloyatlar) c[v.level]++;
    return c;
  }, [risk]);
  const totalRegions = risk?.viloyatlar.length ?? 0;

  const tavsiyalar = useMemo(() => {
    const unique = new Set<string>();
    return ordered
      .filter(m => { if (unique.has(m.tavsiya)) return false; unique.add(m.tavsiya); return true; })
      .map(m => m.tavsiya);
  }, [ordered]);

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <TopBar title="Muammolar" subtitle="Viloyat muammolari va tavsiyalar" />

      <PageBody>
        <Card title="Viloyatlar xavf darajasi bo'yicha" subtitle="Xarita bilan bir xil xavf bali (0–100)" icon={Gauge} iconColor="#3b82f6">
          {!risk ? (
            <p className="text-xs text-slate-500">Xavf bali hisoblanmoqda...</p>
          ) : (
            <>
              <div className="flex h-2.5 rounded-full overflow-hidden bg-slate-200/70" role="img"
                aria-label={RISK_ORDER.map(l => `${RISK_META[l].label}: ${regionCounts[l]}`).join(', ')}>
                {RISK_ORDER.map(l => regionCounts[l] > 0 && (
                  <div key={l} style={{ width: `${(regionCounts[l] / totalRegions) * 100}%`, backgroundColor: RISK_META[l].color }} />
                ))}
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {RISK_ORDER.map(l => (
                  <div key={l} className="min-w-0">
                    <p className="flex items-center gap-1.5 text-[11px] text-slate-500 truncate"><RiskDot level={l} size={8} />{RISK_META[l].label}</p>
                    <p className="text-xl font-semibold text-slate-900 tabular-nums mt-0.5">{regionCounts[l]} <span className="text-xs font-normal text-slate-400">viloyat</span></p>
                  </div>
                ))}
              </div>
            </>
          )}
        </Card>

        <section aria-labelledby="muammo-title">
          <div className="flex items-center gap-2 mb-3 px-1">
            <AlertTriangle size={16} className="text-red-500" />
            <h3 id="muammo-title" className="text-sm font-semibold text-slate-900">Viloyat muammolari</h3>
            <span className="text-xs text-slate-500">xavf bali bo'yicha</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {ordered.map(m => {
              const r = risk?.byViloyat.get(m.viloyat_nom) ?? null;
              const v = viloyatlar.find(x => x.kod === m.viloyat_kod);
              return (
                <article key={m.viloyat_kod + m.muammo_turi} className="glass rounded-2xl p-4 min-w-0">
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-semibold text-slate-900 flex-1 truncate">{shortViloyat(m.viloyat_nom)}</h4>
                    {r && <LevelTag level={r.level} score={r.score} />}
                  </div>
                  <p className="mt-2 text-xs font-medium text-slate-800">{m.muammo_turi}</p>
                  <p className="mt-1 text-xs text-slate-500 leading-relaxed">{m.tafsilot}</p>
                  {v && <p className="mt-1 text-[11px] text-slate-500">O'rtacha ball <span className="font-semibold" style={{ color: interpolateColor(v.ortacha_ball, 100) }}>{v.ortacha_ball}%</span> · davomat {v.davomat_foizi}%</p>}
                  <div className="mt-3 flex items-start gap-2 rounded-lg bg-white/60 border border-white/80 p-2.5">
                    <Lightbulb size={13} className="text-blue-500 mt-0.5 shrink-0" />
                    <p className="text-[11px] text-slate-700 leading-relaxed">{m.tavsiya}</p>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <Card title="Umumiy tavsiyalar" icon={ListChecks} iconColor="#2563eb">
          <ol className="space-y-2.5">
            {tavsiyalar.map((t, i) => (
              <li key={i} className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-600 text-[10px] font-semibold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">{i + 1}</span>
                <p className="text-xs text-slate-700 leading-relaxed">{t}</p>
              </li>
            ))}
          </ol>
        </Card>
      </PageBody>
    </div>
  );
}
