import { RISK_META, type RiskLevel } from '../../utils/risk';

/** The only coloured element for risk: a small dot with a thin dark ring (readable on light glass). */
export function RiskDot({ level, size = 10 }: { level: RiskLevel; size?: number }) {
  return <span className="risk-dot shrink-0" style={{ backgroundColor: RISK_META[level].color, width: size, height: size }} />;
}

/** Neutral, semi-transparent tag — only the dot carries colour. Optional score after the label. */
export function LevelTag({ level, score }: { level: RiskLevel; score?: number }) {
  return (
    <span className="tag">
      <RiskDot level={level} size={8} />
      {RISK_META[level].label}
      {score !== undefined && <span className="tabular-nums text-slate-500">{score}</span>}
    </span>
  );
}
