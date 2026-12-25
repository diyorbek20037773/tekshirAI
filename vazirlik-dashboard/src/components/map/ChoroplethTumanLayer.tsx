import { useMemo } from 'react';
import { GeoJSON, Tooltip } from 'react-leaflet';
import type { ViloyatCollection, TumanCollection } from '../../types';
import type { ViloyatRisk } from '../../data/riskIndex';
import { areaStyle, shortTuman } from './riskStyle';

interface Props {
  viloyatGeo: ViloyatCollection;
  tumanlarGeo: TumanCollection;
  viloyat: ViloyatRisk;
  highlighted: string | null;
  onSelect: (tumanName: string) => void;
  onHover: (name: string | null) => void;
}

export default function ChoroplethTumanLayer({ viloyatGeo, tumanlarGeo, viloyat, highlighted, onSelect, onHover }: Props) {
  const viloyatFeature = viloyatGeo.features.find(f => f.properties.name === viloyat.name);
  const tumanlar = useMemo(
    () => tumanlarGeo.features.filter(f => f.properties.viloyat === viloyat.name),
    [tumanlarGeo, viloyat.name],
  );
  const byName = useMemo(() => new Map(viloyat.tumanlar.map(t => [t.name, t])), [viloyat]);

  return (
    <>
      {viloyatFeature && (
        <GeoJSON
          key={`border-${viloyat.name}`}
          data={viloyatFeature}
          interactive={false}
          style={{ fill: false, color: '#334155', weight: 1.5, opacity: 0.45 }}
        />
      )}

      {tumanlar.map((feature, idx) => {
        const name = feature.properties.name;
        const t = byName.get(name);
        if (!t) return null;

        return (
          <GeoJSON
            key={`tuman-${name}-${idx}`}
            data={feature}
            style={areaStyle(t.level, highlighted === name)}
            eventHandlers={{
              click: () => onSelect(name),
              mouseover: (e) => { e.target.bringToFront(); onHover(name); },
              mouseout: () => onHover(null),
            }}
          >
            <Tooltip permanent direction="center" className="area-label area-label-sm">
              {shortTuman(name)}
            </Tooltip>
          </GeoJSON>
        );
      })}
    </>
  );
}
