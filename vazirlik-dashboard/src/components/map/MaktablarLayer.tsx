import { useMemo } from 'react';
import { GeoJSON, CircleMarker, Tooltip } from 'react-leaflet';
import type { TumanCollection, MaktabData } from '../../types';
import type { SchoolRisk } from '../../data/riskIndex';
import { RISK_META, PRIMARY, type RiskLevel } from '../../utils/risk';

interface Props {
  tumanlarGeo: TumanCollection;
  tumanName: string;
  viloyatName: string;
  schools: SchoolRisk[];
  selectedId: number | null;
  highlightedId: number | null;
  onSelect: (maktab: MaktabData) => void;
  onHover: (id: number | null) => void;
}

const RADIUS: Record<RiskLevel, number> = { korish: 8, navbat: 6.5, kuzatuv: 5 };

export default function MaktablarLayer({ tumanlarGeo, tumanName, viloyatName, schools, selectedId, highlightedId, onSelect, onHover }: Props) {
  const tumanFeature = tumanlarGeo.features.find(
    f => f.properties.name === tumanName && f.properties.viloyat === viloyatName
  );

  // Lowest risk first so red dots are drawn on top.
  const drawOrder = useMemo(() => [...schools].sort((a, b) => a.score - b.score), [schools]);
  const selected = schools.find(s => s.maktab.id === selectedId) ?? null;

  return (
    <>
      {tumanFeature && (
        <GeoJSON
          key={`border-${tumanName}`}
          data={tumanFeature}
          interactive={false}
          style={{ fillColor: '#0f172a', fillOpacity: 0.03, color: '#334155', weight: 1.5, opacity: 0.45 }}
        />
      )}

      {drawOrder.map(s => {
        const active = s.maktab.id === highlightedId;
        return (
          <CircleMarker
            key={s.maktab.id}
            center={[s.maktab.lat, s.maktab.lng]}
            radius={RADIUS[s.level] + (active ? 2 : 0)}
            pathOptions={{
              fillColor: RISK_META[s.level].color,
              fillOpacity: 0.95,
              // Thin dark outline keeps the dots readable on the light basemap.
              color: active ? PRIMARY : '#0f172a',
              weight: active ? 2.5 : 1,
              opacity: active ? 1 : 0.45,
            }}
            eventHandlers={{
              click: () => onSelect(s.maktab),
              mouseover: () => onHover(s.maktab.id),
              mouseout: () => onHover(null),
            }}
          >
            <Tooltip direction="top" offset={[0, -6]} className="glass-tip">
              {s.maktab.raqam}-maktab · {s.score}
            </Tooltip>
          </CircleMarker>
        );
      })}

      {selected && (
        <CircleMarker
          key={`sel-${selected.maktab.id}`}
          center={[selected.maktab.lat, selected.maktab.lng]}
          radius={RADIUS[selected.level] + 6}
          interactive={false}
          pathOptions={{ fill: false, color: PRIMARY, weight: 3, opacity: 1 }}
        />
      )}
    </>
  );
}
