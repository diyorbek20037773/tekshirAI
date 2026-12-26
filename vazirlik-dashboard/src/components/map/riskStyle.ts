import type { PathOptions } from 'leaflet';
import { RISK_META, PRIMARY, type RiskLevel } from '../../utils/risk';

/**
 * Polygon style for a region / district coloured by risk: strong fill and a
 * darker stroke of the same hue. Blue (brand) marks the hovered outline only.
 */
const FILL_OPACITY = 0.68;

export function areaStyle(level: RiskLevel, active: boolean): PathOptions {
  return {
    fillColor: RISK_META[level].color,
    fillOpacity: active ? 0.8 : FILL_OPACITY,
    color: active ? PRIMARY : RISK_META[level].stroke,
    weight: active ? 3 : 1.5,
    opacity: 1,
  };
}

export { shortViloyat, shortTuman } from '../../utils/format';
