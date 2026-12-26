import { useEffect, useMemo } from 'react';
import { GeoJSON, CircleMarker, Tooltip, Popup, useMap } from 'react-leaflet';
import type { TumanCollection, MaktabData } from '../../types';
import type { SchoolRisk } from '../../data/riskIndex';
import { RISK_META, PRIMARY, type RiskLevel } from '../../utils/risk';
import { LevelTag } from '../shared/RiskTag';
import { shortTuman } from '../../utils/format';

interface Props {
  tumanlarGeo: TumanCollection;
  tumanName: string;
  viloyatName: string;
  schools: SchoolRisk[];
  selectedId: number | null;
  highlightedId: number | null;
  onSelect: (maktab: MaktabData) => void;
  onDeselect: (id: number) => void;
  onHover: (id: number | null) => void;
}

const RADIUS: Record<RiskLevel, number> = { korish: 8, navbat: 6.5, kuzatuv: 5.5 };

/** Small popup on click: score, level and the top reasons ("Nega shu ball?"). */
function SchoolPopup({ s }: { s: SchoolRisk }) {
  const m = s.maktab;
  const reasons = s.factors.filter(f => f.points >= 1).slice(0, 3);
  return (
    <div className="w-60 p-3">
      <p className="text-sm font-semibold text-slate-900 leading-snug">{m.nom}</p>
      <p className="text-[11px] text-slate-500">{shortTuman(m.tuman)} tumani</p>
      <div className="mt-2 flex items-center gap-2">
        <span className="text-2xl font-semibold text-slate-900 tabular-nums leading-none">{s.score}<span className="text-xs text-slate-400">/100</span></span>
        <LevelTag level={s.level} />
      </div>
      <p className="mt-2.5 text-[11px] font-medium text-slate-500">Nega shu ball?</p>
      {reasons.length === 0 ? (
        <p className="text-xs text-slate-600">Barcha ko'rsatkichlar me'yorda.</p>
      ) : (
        <ul className="mt-1 space-y-0.5">
          {reasons.map(f => (
            <li key={f.key} className="flex items-baseline gap-2 text-xs">
              <span className="flex-1 text-slate-700">{f.label}</span>
              <span className="text-slate-500 tabular-nums">{f.value}</span>
              <span className="w-7 text-right font-semibold text-slate-800 tabular-nums">+{Math.round(f.points)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-[11px] text-slate-500">{m.oquvchilar_soni} o'quvchi · {m.sinflar_soni} sinf · davomat {m.davomat_foizi}%</p>
    </div>
  );
}

export default function MaktablarLayer({ tumanlarGeo, tumanName, viloyatName, schools, selectedId, highlightedId, onSelect, onDeselect, onHover }: Props) {
  const tumanFeature = tumanlarGeo.features.find(
    f => f.properties.name === tumanName && f.properties.viloyat === viloyatName
  );

  // Lowest risk first so red dots are drawn on top.
  const drawOrder = useMemo(() => [...schools].sort((a, b) => a.score - b.score), [schools]);
  const selected = schools.find(s => s.maktab.id === selectedId) ?? null;

  // Selection cleared elsewhere (back button, breadcrumb) → close the open popup too.
  const map = useMap();
  useEffect(() => { if (selectedId === null) map.closePopup(); }, [selectedId, map]);

  return (
    <>
      {tumanFeature && (
        <GeoJSON
          key={`border-${tumanName}`}
          data={tumanFeature}
          interactive={false}
          style={{ fillColor: '#0f172a', fillOpacity: 0.04, color: '#334155', weight: 1.5, opacity: 0.55 }}
        />
      )}

      {/* Selection ring is drawn below the dots so it never blocks a click. */}
      {selected && (
        <CircleMarker
          key={`sel-${selected.maktab.id}`}
          center={[selected.maktab.lat, selected.maktab.lng]}
          radius={RADIUS[selected.level] + 6}
          interactive={false}
          pathOptions={{ fill: false, color: PRIMARY, weight: 3, opacity: 1 }}
        />
      )}

      {drawOrder.map(s => {
        const active = s.maktab.id === highlightedId || s.maktab.id === selectedId;
        return (
          <CircleMarker
            key={s.maktab.id}
            center={[s.maktab.lat, s.maktab.lng]}
            radius={RADIUS[s.level] + (active ? 1.5 : 0)}
            pathOptions={{
              fillColor: RISK_META[s.level].color,
              fillOpacity: 1,
              // White rim separates neighbouring dots and lifts them off the basemap;
              // bright yellow needs its darker stroke instead, or it melts into the light map.
              color: active ? PRIMARY : s.level === 'navbat' ? RISK_META.navbat.stroke : '#ffffff',
              weight: active ? 2.5 : 1.5,
              opacity: 1,
            }}
            eventHandlers={{
              click: () => onSelect(s.maktab),
              popupclose: () => onDeselect(s.maktab.id),
              mouseover: () => onHover(s.maktab.id),
              mouseout: () => onHover(null),
            }}
          >
            {/* The open popup already names the school; a tooltip would peek out under it. */}
            {s.maktab.id !== selectedId && (
              <Tooltip direction="top" offset={[0, -6]} className="glass-tip">
                {s.maktab.raqam}-maktab · {s.score}
              </Tooltip>
            )}
            <Popup className="glass-popup" closeButton={false} offset={[0, -4]} maxWidth={280}>
              <SchoolPopup s={s} />
            </Popup>
          </CircleMarker>
        );
      })}
    </>
  );
}
