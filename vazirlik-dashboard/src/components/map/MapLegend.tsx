import { RISK_META, RISK_ORDER } from '../../utils/risk';

const FORMULA_HINT =
  "Xavf bali (0–100): o'rtacha ball — 50, davomat — 25, uy vazifalari tekshiruvi — 25. " +
  "Ko'rsatkich me'yordan qancha past bo'lsa, shuncha ball qo'shiladi. " +
  "Tuman va viloyat bali — undagi eng xavfli chorak maktablar o'rtachasi.";

/** Three risk levels with their score ranges — the only colours on the map. */
export default function MapLegend({ className = '' }: { className?: string }) {
  return (
    <div className={`glass rounded-xl px-3 py-2 flex items-center gap-3 ${className}`} aria-label="Xavf darajalari" title={FORMULA_HINT}>
      {RISK_ORDER.map(l => (
        <span key={l} className="flex items-center gap-1.5 text-[11px] text-slate-700 whitespace-nowrap">
          <span className="risk-dot" style={{ backgroundColor: RISK_META[l].color }} />
          {RISK_META[l].label}
          <span className="hidden sm:inline text-slate-400 tabular-nums">{RISK_META[l].range}</span>
        </span>
      ))}
    </div>
  );
}
