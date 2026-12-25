import { GeoJSON, Tooltip } from 'react-leaflet';
import type { ViloyatCollection } from '../../types';
import { VILOYAT_NAME_TO_KOD } from '../../types';
import type { RiskIndex } from '../../data/riskIndex';
import { areaStyle, shortViloyat } from './riskStyle';

interface Props {
  geojson: ViloyatCollection;
  risk: RiskIndex;
  highlighted: string | null;
  onSelect: (viloyatName: string, viloyatKod: string) => void;
  onHover: (name: string | null) => void;
}

export default function ChoroplethViloyatLayer({ geojson, risk, highlighted, onSelect, onHover }: Props) {
  return (
    <>
      {geojson.features.map((feature) => {
        const name = feature.properties.name;
        const kod = VILOYAT_NAME_TO_KOD[name] || '';
        const r = risk.byViloyat.get(name);
        if (!r) return null;

        return (
          <GeoJSON
            key={name}
            data={feature}
            style={areaStyle(r.level, highlighted === name)}
            eventHandlers={{
              click: () => onSelect(name, kod),
              mouseover: (e) => { e.target.bringToFront(); onHover(name); },
              mouseout: () => onHover(null),
            }}
          >
            <Tooltip permanent direction="center" className="area-label">
              {shortViloyat(name)}
            </Tooltip>
          </GeoJSON>
        );
      })}
    </>
  );
}
