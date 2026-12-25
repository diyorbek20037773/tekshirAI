import { useState, useEffect, useCallback, useMemo } from 'react';
import { MapContainer, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import type { MapLevel, ViloyatCollection, TumanCollection, MaktabData } from '../../types';
import { VILOYAT_NAME_TO_KOD } from '../../types';
import { fetchViloyatlarGeoJSON, fetchTumanlarGeoJSON } from '../../api/viloyatlar';
import { buildRiskIndex, type SchoolRisk } from '../../data/riskIndex';
import type { RiskLevel } from '../../utils/risk';
import { useMediaQuery, usePrefersReducedMotion } from '../../hooks/useMediaQuery';
import ChoroplethViloyatLayer from './ChoroplethViloyatLayer';
import ChoroplethTumanLayer from './ChoroplethTumanLayer';
import MaktablarLayer from './MaktablarLayer';
import MapLegend from './MapLegend';
import { PanelHeader, SchoolDetail, RiskQueue, FormulaNote, type Crumb, type QueueTab, type SearchItem } from './RiskPanel';
import { shortTuman, shortViloyat } from './riskStyle';
import { Layers } from 'lucide-react';

const UZ_FALLBACK = L.latLngBounds([37.1, 55.9], [45.6, 73.2]);
// Much wider than the country: the view shifts beside the floating panel, and on a
// tall phone screen a low zoom must still fit inside these bounds.
const MAX_BOUNDS = L.latLngBounds([20, 40], [58, 90]);

const TILES = {
  map: { url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: '&copy; OpenStreetMap' },
  satellite: { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', attribution: '&copy; Esri' },
} as const;
type TileKey = keyof typeof TILES;

const DESKTOP_PANEL_W = 380;
const SHEET_PEEK = 0.42;   // mobile bottom sheet height, share of viewport
const SHEET_FULL = 0.8;

interface Target { bounds?: L.LatLngBounds; center?: [number, number]; zoom?: number; seq: number }

function MapController({ target, desktop, reduced }: { target: Target | null; desktop: boolean; reduced: boolean }) {
  const map = useMap();
  useEffect(() => {
    if (!target) return;
    // Keep the area clear of the floating panel (left on desktop, bottom sheet on mobile).
    const padTL: L.PointExpression = desktop ? [DESKTOP_PANEL_W + 40, 24] : [16, 56];
    const padBR: L.PointExpression = desktop ? [24, 64] : [16, Math.round(window.innerHeight * SHEET_PEEK) + 16];
    if (target.bounds) {
      const opts = { paddingTopLeft: padTL, paddingBottomRight: padBR, maxZoom: target.zoom ?? 12 };
      if (reduced) map.fitBounds(target.bounds, { ...opts, animate: false });
      else map.flyToBounds(target.bounds, { ...opts, duration: 0.6 });
    } else if (target.center) {
      // Offset the point so it lands in the visible part of the map.
      const zoom = target.zoom ?? 14;
      const px = map.project(target.center, zoom);
      const shift = desktop ? L.point(-(DESKTOP_PANEL_W + 16) / 2, 0) : L.point(0, Math.round(window.innerHeight * SHEET_PEEK) / 2);
      const center = map.unproject(px.add(shift), zoom);
      if (reduced) map.setView(center, zoom, { animate: false });
      else map.flyTo(center, zoom, { duration: 0.6 });
    }
  }, [target, map, desktop, reduced]);
  return null;
}

export default function TalimMap() {
  const [viloyatlarGeo, setViloyatlarGeo] = useState<ViloyatCollection | null>(null);
  const [tumanlarGeo, setTumanlarGeo] = useState<TumanCollection | null>(null);
  const [loadError, setLoadError] = useState(false);

  const [level, setLevel] = useState<MapLevel>('country');
  const [selectedViloyat, setSelectedViloyat] = useState<string | null>(null);
  const [selectedTuman, setSelectedTuman] = useState<string | null>(null);
  const [selectedMaktab, setSelectedMaktab] = useState<MaktabData | null>(null);

  const [tile, setTile] = useState<TileKey>('map');
  const [target, setTarget] = useState<Target | null>(null);
  const [tab, setTab] = useState<QueueTab>('hudud');
  const [filter, setFilter] = useState<RiskLevel | null>(null);
  const [hoverKey, setHoverKey] = useState<string | number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sheetFull, setSheetFull] = useState(false);

  const desktop = useMediaQuery('(min-width: 768px)');
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    Promise.all([fetchViloyatlarGeoJSON(), fetchTumanlarGeoJSON()])
      .then(([vGeo, tGeo]) => {
        setViloyatlarGeo(vGeo);
        setTumanlarGeo(tGeo);
        setTarget({ bounds: L.geoJSON(vGeo).getBounds(), zoom: 7, seq: 0 });
      })
      .catch(() => setLoadError(true));
  }, []);

  const risk = useMemo(() => (tumanlarGeo ? buildRiskIndex(tumanlarGeo) : null), [tumanlarGeo]);

  const viloyatRisk = selectedViloyat && risk ? risk.byViloyat.get(selectedViloyat) ?? null : null;
  const tumanRisk = viloyatRisk && selectedTuman ? viloyatRisk.tumanlar.find(t => t.name === selectedTuman) ?? null : null;
  const selectedRisk: SchoolRisk | null =
    tumanRisk && selectedMaktab ? tumanRisk.schools.find(s => s.maktab.id === selectedMaktab.id) ?? null : null;

  const fly = useCallback((t: Omit<Target, 'seq'>) => setTarget(prev => ({ ...t, seq: (prev?.seq ?? 0) + 1 })), []);

  const flyToViloyat = useCallback((name: string) => {
    const f = viloyatlarGeo?.features.find(x => x.properties.name === name);
    if (f) fly({ bounds: L.geoJSON(f).getBounds(), zoom: 9 });
  }, [viloyatlarGeo, fly]);

  const flyToTuman = useCallback((viloyat: string, tuman: string) => {
    const f = tumanlarGeo?.features.find(x => x.properties.name === tuman && x.properties.viloyat === viloyat);
    if (f) fly({ bounds: L.geoJSON(f).getBounds(), zoom: 12 });
  }, [tumanlarGeo, fly]);

  const goCountry = useCallback(() => {
    setSelectedViloyat(null); setSelectedTuman(null); setSelectedMaktab(null);
    setLevel('country'); setHoverKey(null);
    fly({ bounds: viloyatlarGeo ? L.geoJSON(viloyatlarGeo).getBounds() : UZ_FALLBACK, zoom: 7 });
  }, [viloyatlarGeo, fly]);

  const goViloyat = useCallback((name: string) => {
    setSelectedViloyat(name); setSelectedTuman(null); setSelectedMaktab(null);
    setLevel('viloyat'); setHoverKey(null);
    flyToViloyat(name);
  }, [flyToViloyat]);

  const goTuman = useCallback((viloyat: string, tuman: string) => {
    setSelectedViloyat(viloyat); setSelectedTuman(tuman); setSelectedMaktab(null);
    setLevel('tuman'); setHoverKey(null);
    flyToTuman(viloyat, tuman);
  }, [flyToTuman]);

  const selectSchool = useCallback((m: MaktabData) => {
    setSelectedViloyat(m.viloyat); setSelectedTuman(m.tuman); setSelectedMaktab(m);
    setLevel('maktab'); setHoverKey(null);
    fly({ center: [m.lat, m.lng], zoom: 12 });
  }, [fly]);

  const handleBack = useCallback(() => {
    if (level === 'maktab' && selectedViloyat && selectedTuman) {
      setSelectedMaktab(null); setLevel('tuman');
    } else if (level === 'tuman' && selectedViloyat) goViloyat(selectedViloyat);
    else goCountry();
  }, [level, selectedViloyat, selectedTuman, goViloyat, goCountry]);

  const searchResults = useMemo<SearchItem[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || !viloyatlarGeo || !tumanlarGeo) return [];
    const out: SearchItem[] = [];
    for (const f of viloyatlarGeo.features)
      if (f.properties.name.toLowerCase().includes(q)) out.push({ type: 'viloyat', name: f.properties.name, kod: VILOYAT_NAME_TO_KOD[f.properties.name] });
    for (const f of tumanlarGeo.features)
      if (f.properties.name.toLowerCase().includes(q)) out.push({ type: 'tuman', name: f.properties.name, parent: f.properties.viloyat });
    return out.slice(0, 8);
  }, [searchQuery, viloyatlarGeo, tumanlarGeo]);

  const handleSearchSelect = useCallback((item: SearchItem) => {
    if (item.type === 'viloyat') goViloyat(item.name);
    else if (item.parent) goTuman(item.parent, item.name);
  }, [goViloyat, goTuman]);

  if (loadError) {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="glass rounded-2xl p-5 max-w-sm text-center">
          <p className="text-sm text-slate-800">Xarita chegaralari yuklanmadi.</p>
          <p className="mt-1 text-xs text-slate-500">Internet aloqasini tekshirib, sahifani qayta oching.</p>
          <button type="button" onClick={() => window.location.reload()} className="btn-primary mt-4">Qayta yuklash</button>
        </div>
      </div>
    );
  }

  if (!viloyatlarGeo || !tumanlarGeo || !risk) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="text-center" role="status">
          <div className="w-8 h-8 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-slate-500">Xarita yuklanmoqda...</p>
        </div>
      </div>
    );
  }

  /* ── what the panel shows at this level ── */
  // At country level the title already says "O'zbekiston", so no breadcrumb.
  const crumbs: Crumb[] = level === 'country' ? [] : [{ label: "O'zbekiston", onClick: goCountry }];
  if (selectedViloyat) crumbs.push({ label: shortViloyat(selectedViloyat), onClick: level === 'tuman' || level === 'maktab' ? () => goViloyat(selectedViloyat) : undefined });
  if (selectedTuman && selectedViloyat) crumbs.push({ label: shortTuman(selectedTuman), onClick: level === 'maktab' ? () => goTuman(selectedViloyat, selectedTuman) : undefined });

  const title = tumanRisk ? tumanRisk.name : viloyatRisk ? viloyatRisk.name : "O'zbekiston";
  const areaScore = tumanRisk ?? viloyatRisk;
  const atDistrict = level === 'tuman' || level === 'maktab';
  const queueSchools = atDistrict && tumanRisk ? tumanRisk.schools : viloyatRisk ? viloyatRisk.schools : risk.schools;
  const queueAreas = viloyatRisk ? viloyatRisk.tumanlar : risk.viloyatlar;
  const effectiveTab: QueueTab = atDistrict ? 'maktab' : tab;

  const highlightedArea = typeof hoverKey === 'string' ? hoverKey : null;
  const highlightedSchool = typeof hoverKey === 'number' ? hoverKey : null;

  return (
    <div className="flex-1 relative isolate overflow-hidden">
      <MapContainer
        center={[41.3, 64.5]} zoom={6} minZoom={4} maxZoom={18} zoomSnap={0.25}
        maxBounds={MAX_BOUNDS} maxBoundsViscosity={0.8}
        zoomControl={false} zoomAnimation={!reduced} fadeAnimation={!reduced} markerZoomAnimation={!reduced}
        className="absolute inset-0 w-full h-full"
      >
        <TileLayer key={tile} url={TILES[tile].url} attribution={TILES[tile].attribution} className={tile === 'map' ? 'tiles-muted' : undefined} />
        <MapController target={target} desktop={desktop} reduced={reduced} />

        {level === 'country' && (
          <ChoroplethViloyatLayer geojson={viloyatlarGeo} risk={risk} highlighted={highlightedArea}
            onSelect={goViloyat} onHover={setHoverKey} />
        )}
        {level === 'viloyat' && viloyatRisk && (
          <ChoroplethTumanLayer viloyatGeo={viloyatlarGeo} tumanlarGeo={tumanlarGeo} viloyat={viloyatRisk}
            highlighted={highlightedArea}
            onSelect={(t) => goTuman(viloyatRisk.name, t)} onHover={setHoverKey} />
        )}
        {atDistrict && tumanRisk && selectedViloyat && (
          <MaktablarLayer tumanlarGeo={tumanlarGeo} tumanName={tumanRisk.name} viloyatName={selectedViloyat}
            schools={tumanRisk.schools} selectedId={selectedMaktab?.id ?? null} highlightedId={highlightedSchool}
            onSelect={selectSchool} onHover={setHoverKey} />
        )}
      </MapContainer>

      {/* Map chrome: legend + base-layer toggle */}
      <div className="absolute z-[1000] top-2 right-2 md:top-auto md:bottom-4 md:right-4 flex items-center gap-2 pointer-events-none">
        <MapLegend className="pointer-events-auto hidden sm:flex" />
        <button type="button" onClick={() => setTile(tile === 'map' ? 'satellite' : 'map')}
          className="glass pointer-events-auto rounded-xl w-9 h-9 flex items-center justify-center text-slate-600 hover:text-slate-900 cursor-pointer"
          aria-label={tile === 'map' ? "Sun'iy yo'ldosh xaritasiga o'tish" : "Oddiy xaritaga o'tish"}
          title={tile === 'map' ? "Sun'iy yo'ldosh" : 'Xarita'}>
          <Layers size={16} />
        </button>
      </div>
      <MapLegend className="sm:hidden absolute z-[1000] top-2 left-2 legend-compact" />

      {/* Priority queue: floating glass panel (desktop) / bottom sheet (mobile) */}
      <aside
        aria-label="Ko'rish kerak navbati"
        className="glass absolute z-[1001] inset-x-2 bottom-2 rounded-2xl flex flex-col overflow-hidden sheet
                   md:inset-x-auto md:left-4 md:top-4 md:bottom-4 md:w-[380px]"
        style={desktop ? undefined : { height: `${(sheetFull ? SHEET_FULL : SHEET_PEEK) * 100}dvh` }}
      >
        <button type="button" onClick={() => setSheetFull(!sheetFull)}
          className="md:hidden shrink-0 flex justify-center pt-2 pb-1 cursor-pointer"
          aria-label={sheetFull ? "Ro'yxatni kichraytirish" : "Ro'yxatni kattalashtirish"} aria-expanded={sheetFull}>
          <span className="block w-10 h-1 rounded-full bg-slate-400/70" />
        </button>

        <PanelHeader
          crumbs={crumbs} title={title}
          areaScore={areaScore ? { score: areaScore.score, level: areaScore.level } : null}
          onBack={level !== 'country' ? handleBack : null}
          searchQuery={searchQuery} onSearchQuery={setSearchQuery}
          searchResults={searchResults} onSearchSelect={handleSearchSelect}
        />

        <div className="flex-1 overflow-y-auto overscroll-contain">
          {selectedRisk && (
            <SchoolDetail s={selectedRisk} onClose={() => { setSelectedMaktab(null); setLevel('tuman'); }} />
          )}
          <RiskQueue
            tab={effectiveTab}
            onTab={atDistrict ? null : setTab}
            areaTabLabel={viloyatRisk ? 'Tumanlar' : 'Viloyatlar'}
            schools={queueSchools}
            areas={queueAreas}
            showSchoolPlace={!atDistrict}
            filter={filter}
            onFilter={setFilter}
            selectedSchoolId={selectedMaktab?.id ?? null}
            hoverKey={hoverKey}
            onHover={setHoverKey}
            onSelectSchool={(s) => selectSchool(s.maktab)}
            onSelectArea={(name) => (viloyatRisk ? goTuman(viloyatRisk.name, name) : goViloyat(name))}
          />
          <FormulaNote />
        </div>
      </aside>
    </div>
  );
}
