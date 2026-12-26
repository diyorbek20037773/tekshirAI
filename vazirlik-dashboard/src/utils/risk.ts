/**
 * Risk score — one transparent 0–100 number per school that answers
 * "which school should the inspector look at first?".
 *
 * Inputs are the fields every school already has in the dashboard data
 * (see MaktabData): average grade, attendance and TekshirAI activity.
 * The data has no trend or "unchecked items" fields, so those signals are
 * deliberately NOT invented here.
 *
 * Formula
 * -------
 *   For each factor f:   deficit_f = clamp((ok_f − value_f) / (ok_f − worst_f), 0, 1)
 *                        points_f  = weight_f × deficit_f
 *   score = round(Σ points_f)                       (weights sum to 100)
 *
 *   Factor                         value                               ok     worst   weight
 *   O'rtacha ball past             ortacha_ball (%)                    64     38      50
 *   Davomat past                   davomat_foizi (%)                   90     74      25
 *   Uy vazifalari kam tekshirilgan ai_tekshiruvlar / oquvchilar_soni    0.22   0.08    25
 *
 *   A value at or better than `ok` adds 0 points; a value at or worse than
 *   `worst` adds the full weight. In between it is linear.
 *
 *   Anchors were calibrated on the dashboard's model data so that red stays
 *   rare: ≈ 8% of schools "Ko'rish kerak", ≈ 15% "Navbatda", the rest
 *   "Kuzatuv" (3 of 14 regions red). Change the numbers here and the map,
 *   the queue and the "why" breakdown all follow.
 *
 * Levels — strong, saturated red / amber / green (stroke = darker shade of the same hue)
 *   score ≥ 40  → "Ko'rish kerak" (red)
 *   25 – 39     → "Navbatda"      (amber)
 *   < 25        → "Kuzatuv"       (green)
 */
import type { MaktabData } from '../types';

export type RiskLevel = 'korish' | 'navbat' | 'kuzatuv';

export const PRIMARY = '#2563EB';

export const RISK_META: Record<RiskLevel, { label: string; color: string; stroke: string; range: string }> = {
  korish: { label: "Ko'rish kerak", color: '#DC2626', stroke: '#991B1B', range: '≥ 40' },
  navbat: { label: 'Navbatda', color: '#F7F700', stroke: '#A16207', range: '25–39' },
  kuzatuv: { label: 'Kuzatuv', color: '#16A34A', stroke: '#166534', range: '< 25' },
};

export const RISK_ORDER: RiskLevel[] = ['korish', 'navbat', 'kuzatuv'];

export function riskLevel(score: number): RiskLevel {
  if (score >= 40) return 'korish';
  if (score >= 25) return 'navbat';
  return 'kuzatuv';
}

export type FactorKey = 'ball' | 'davomat' | 'faollik';

interface FactorDef {
  key: FactorKey;
  label: string;        // shown in the "why" list
  short: string;        // shown in one-line list rows
  weight: number;
  ok: number;
  worst: number;
  value: (m: MaktabData) => number;
  format: (v: number) => string;
}

export const FACTORS: FactorDef[] = [
  {
    key: 'ball',
    label: "O'rtacha ball past",
    short: 'Ball',
    weight: 50,
    ok: 64,
    worst: 38,
    value: m => m.ortacha_ball,
    format: v => `${Math.round(v)}%`,
  },
  {
    key: 'davomat',
    label: 'Davomat past',
    short: 'Davomat',
    weight: 25,
    ok: 90,
    worst: 74,
    value: m => m.davomat_foizi,
    format: v => `${Math.round(v)}%`,
  },
  {
    key: 'faollik',
    label: 'Uy vazifalari kam tekshirilmoqda',
    short: 'Faollik',
    weight: 25,
    ok: 0.22,
    worst: 0.08,
    // AI checks per student — how much homework actually goes through TekshirAI.
    value: m => (m.oquvchilar_soni > 0 ? m.ai_tekshiruvlar / m.oquvchilar_soni : 0),
    format: v => `${Math.round(v * 100)}%`,
  },
];

export interface FactorResult {
  key: FactorKey;
  label: string;
  short: string;
  value: string;   // formatted raw value, e.g. "48%"
  points: number;  // contribution to the score, 0..weight
  weight: number;
}

export interface SchoolRiskResult {
  score: number;
  level: RiskLevel;
  /** All factors, largest contribution first. */
  factors: FactorResult[];
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

export function schoolRisk(m: MaktabData): SchoolRiskResult {
  const factors = FACTORS.map(f => {
    const v = f.value(m);
    const deficit = clamp01((f.ok - v) / (f.ok - f.worst));
    return {
      key: f.key,
      label: f.label,
      short: f.short,
      value: f.format(v),
      points: f.weight * deficit,
      weight: f.weight,
    };
  }).sort((a, b) => b.points - a.points);

  const score = Math.round(factors.reduce((s, f) => s + f.points, 0));
  return { score, level: riskLevel(score), factors };
}

/**
 * District / region score.
 *
 * Choice: the MEAN OF THE WORST QUARTER of its schools' scores.
 *  - `max` was rejected: one outlier school would paint almost every
 *    district red, so red would stop meaning "real risk".
 *  - a plain average was rejected: a handful of failing schools disappears
 *    behind many good ones, which is exactly what the inspector must see.
 *  - "share of red schools" is a percentage, not a 0–100 risk score, so the
 *    same 40 / 25 thresholds could not be reused on the map.
 * The worst-quarter mean answers "how bad is the bad end of this area" and
 * keeps one scale and one set of thresholds for schools, districts and regions.
 */
export function aggregateRisk(scores: number[]): number {
  if (scores.length === 0) return 0;
  const sorted = [...scores].sort((a, b) => b - a);
  const n = Math.max(1, Math.ceil(sorted.length / 4));
  let sum = 0;
  for (let i = 0; i < n; i++) sum += sorted[i];
  return Math.round(sum / n);
}
