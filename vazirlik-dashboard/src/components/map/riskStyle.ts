import type { PathOptions } from 'leaflet';
import { RISK_META, PRIMARY, type RiskLevel } from '../../utils/risk';

/**
 * Polygon style for a region / district coloured by risk.
 * Green is kept faint so the eye goes to red first; blue is used only for
 * the hovered / selected outline.
 */
const FILL_OPACITY: Record<RiskLevel, number> = { korish: 0.5, navbat: 0.42, kuzatuv: 0.16 };

export function areaStyle(level: RiskLevel, active: boolean): PathOptions {
  return {
    fillColor: RISK_META[level].color,
    fillOpacity: FILL_OPACITY[level] + (active ? 0.1 : 0),
    color: active ? PRIMARY : '#ffffff',
    weight: active ? 3 : 1.25,
    opacity: active ? 1 : 0.9,
  };
}

export { shortViloyat, shortTuman } from '../../utils/format';
