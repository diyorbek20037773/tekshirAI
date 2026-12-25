/**
 * Builds the risk index for the whole country once: region → district → school.
 * Schools come from the same generator the map uses (generateMaktablar), so
 * the queue, the map dots and the drill-down always show the same schools.
 * The formula itself lives in utils/risk.ts.
 */
import type { MaktabData, TumanCollection } from '../types';
import { VILOYAT_KOD_TO_NAME } from '../types';
import { generateMaktablar } from './synthetic';
import {
  schoolRisk, aggregateRisk, riskLevel, FACTORS,
  type RiskLevel, type FactorResult, type FactorKey,
} from '../utils/risk';

export interface SchoolRisk {
  maktab: MaktabData;
  score: number;
  level: RiskLevel;
  factors: FactorResult[];
}

export type LevelCounts = Record<RiskLevel, number>;

export interface AreaRisk {
  name: string;
  score: number;
  level: RiskLevel;
  counts: LevelCounts;
  /** Factor that adds the most points across the area's worst quarter. */
  mainFactor: { key: FactorKey; label: string } | null;
}

export interface TumanRisk extends AreaRisk {
  viloyat: string;
  viloyatKod: string;
  schools: SchoolRisk[];   // sorted, highest risk first
}

export interface ViloyatRisk extends AreaRisk {
  kod: string;
  tumanlar: TumanRisk[];   // sorted, highest risk first
  schools: SchoolRisk[];   // all schools of the region, highest risk first
}

export interface RiskIndex {
  viloyatlar: ViloyatRisk[];      // sorted, highest risk first
  schools: SchoolRisk[];          // whole country, highest risk first
  counts: LevelCounts;
  byViloyat: Map<string, ViloyatRisk>;   // key: viloyat name
}

function emptyCounts(): LevelCounts {
  return { korish: 0, navbat: 0, kuzatuv: 0 };
}

function countLevels(schools: SchoolRisk[]): LevelCounts {
  const c = emptyCounts();
  for (const s of schools) c[s.level]++;
  return c;
}

function byScoreDesc<T extends { score: number }>(a: T, b: T): number {
  return b.score - a.score;
}

function mainFactor(schools: SchoolRisk[]): AreaRisk['mainFactor'] {
  if (schools.length === 0) return null;
  const worst = schools.slice(0, Math.max(1, Math.ceil(schools.length / 4)));
  const totals = new Map<FactorKey, number>();
  for (const s of worst) for (const f of s.factors) totals.set(f.key, (totals.get(f.key) ?? 0) + f.points);
  let best: FactorKey | null = null;
  let bestVal = 0;
  for (const [k, v] of totals) if (v > bestVal) { best = k; bestVal = v; }
  if (!best) return null;
  const def = FACTORS.find(f => f.key === best)!;
  return { key: def.key, label: def.label };
}

function area(name: string, schools: SchoolRisk[]): AreaRisk {
  const score = aggregateRisk(schools.map(s => s.score));
  return { name, score, level: riskLevel(score), counts: countLevels(schools), mainFactor: mainFactor(schools) };
}

let _cache: { geo: TumanCollection; index: RiskIndex } | null = null;

export function buildRiskIndex(tumanlarGeo: TumanCollection): RiskIndex {
  if (_cache && _cache.geo === tumanlarGeo) return _cache.index;

  const viloyatlar: ViloyatRisk[] = [];
  const all: SchoolRisk[] = [];

  for (const [kod, viloyatName] of Object.entries(VILOYAT_KOD_TO_NAME)) {
    const tumanNames = tumanlarGeo.features
      .filter(f => f.properties.viloyat === viloyatName)
      .map(f => f.properties.name);

    const tumanlar: TumanRisk[] = [];
    const regionSchools: SchoolRisk[] = [];

    for (const tumanName of tumanNames) {
      const schools = generateMaktablar(tumanName, viloyatName, kod, tumanlarGeo)
        .map(m => ({ maktab: m, ...schoolRisk(m) }))
        .sort(byScoreDesc);
      tumanlar.push({ ...area(tumanName, schools), viloyat: viloyatName, viloyatKod: kod, schools });
      regionSchools.push(...schools);
    }

    regionSchools.sort(byScoreDesc);
    tumanlar.sort(byScoreDesc);
    viloyatlar.push({ ...area(viloyatName, regionSchools), kod, tumanlar, schools: regionSchools });
    all.push(...regionSchools);
  }

  all.sort(byScoreDesc);
  viloyatlar.sort(byScoreDesc);

  const index: RiskIndex = {
    viloyatlar,
    schools: all,
    counts: countLevels(all),
    byViloyat: new Map(viloyatlar.map(v => [v.name, v])),
  };
  _cache = { geo: tumanlarGeo, index };
  return index;
}
