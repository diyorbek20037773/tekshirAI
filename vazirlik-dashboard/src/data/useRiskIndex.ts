import { useEffect, useState } from 'react';
import { fetchTumanlarGeoJSON } from '../api/viloyatlar';
import { buildRiskIndex, type RiskIndex } from './riskIndex';

/*
 * Pages other than the map need region risk levels too. The index is built
 * from the district boundaries (school placement uses them), so load them once
 * and share the result across pages.
 */
let cached: RiskIndex | null = null;
let pending: Promise<RiskIndex> | null = null;

function loadRiskIndex(): Promise<RiskIndex> {
  if (!pending) {
    pending = fetchTumanlarGeoJSON()
      .then(geo => (cached = buildRiskIndex(geo)))
      .catch(err => { pending = null; throw err; });
  }
  return pending;
}

/** Returns null while loading, or if the boundaries could not be loaded. */
export function useRiskIndex(): RiskIndex | null {
  const [index, setIndex] = useState<RiskIndex | null>(cached);
  useEffect(() => {
    if (cached) return;
    let alive = true;
    loadRiskIndex().then(i => { if (alive) setIndex(i); }).catch(() => { /* pages show "—" */ });
    return () => { alive = false; };
  }, []);
  return index;
}
