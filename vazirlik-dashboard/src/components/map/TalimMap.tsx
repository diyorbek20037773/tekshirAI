import { useState, useEffect, useCallback, useMemo } from 'react';
import { MapContainer, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import type { MapLevel, ViloyatCollection, TumanCollection, MaktabData } from '../../types';
import { VILOYAT_NAME_TO_KOD } from '../../types';
import { fetchViloyatlarGeoJSON, fetchTumanlarGeoJSON } from '../../api/viloyatlar';
import { buildRiskIndex } from '../../data/riskIndex';
import { usePrefersReducedMotion } from '../../hooks/useMediaQuery';
import ChoroplethViloyatLayer from './ChoroplethViloyatLayer';
import ChoroplethTumanLayer from './ChoroplethTumanLayer';
import MaktablarLayer from './MaktablarLayer';
import MapLegend from './MapLegend';
import { shortTuman, shortViloyat } from './riskStyle';
import { Layers, Home, ChevronRight, ChevronLeft, Search, X } from 'lucide-react';

const UZ_FALLBACK = L.latLngBounds([37.1, 55.9], [45.6, 73.2]);
// Wider than the country so a low zoom on a tall phone screen still fits inside.
const MAX_BOUNDS = L.latLngBounds([20, 40], [58, 90]);

const TILES = {
  map: { url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: '&copy; OpenStreetMap' },
  satellite: { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', attribution: '&copy; Esri' },
} as const;
type TileKey = keyof typeof TILES;

interface Target { bounds?: L.LatLngBounds; zoom?: number; seq: number }
interface SearchItem { type: 'viloyat' | 'tuman'; name: string; parent?: string }

function MapController({ target, reduced }: { target: Target | null; reduced: boolean }) {
  const map = useMap();
  useEffect(() => {
    if (!target?.bounds) return;
    // Top padding keeps the area clear of the breadcrumb bar, bottom of the legend.
    const opts = { paddingTopLeft: [16, 64] as L.PointExpression, paddingBottomRight: [16, 56] as L.PointExpression, maxZoom: target.zoom ?? 12 };
    if (reduced) map.fitBounds(target.bounds, { ...opts, animate: false });
    else map.flyToBounds(target.bounds, { ...opts, duration: 0.6 });
  }, [target, map, reduced]);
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
  const [hoverKey, setHoverKey] = useState<string | number | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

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

  const fly = useCallback((t: Omit<Target, 'seq'>) => setTarget(prev => ({ ...t, seq: (prev?.seq ?? 0) + 1 })), []);

  const goCountry = useCallback(() => {
    setSelectedViloyat(null); setSelectedTuman(null); setSelectedMaktab(null);
    setLevel('country'); setHoverKey(null);
    fly({ bounds: viloyatlarGeo ? L.geoJSON(viloyatlarGeo).getBounds() : UZ_FALLBACK, zoom: 7 });
  }, [viloyatlarGeo, fly]);

  const goViloyat = useCallback((name: string) => {
    setSelectedViloyat(name); setSelectedTuman(null); setSelectedMaktab(null);
    setLevel('viloyat'); setHoverKey(null);
    const f = viloyatlarGeo?.features.find(x => x.properties.name === name);
    if (f) fly({ bounds: L.geoJSON(f).getBounds(), zoom: 9 });
  }, [viloyatlarGeo, fly]);

  const goTuman = useCallback((viloyat: string, tuman: string) => {
    setSelectedViloyat(viloyat); setSelectedTuman(tuman); setSelectedMaktab(null);
    setLevel('tuman'); setHoverKey(null);
    const f = tumanlarGeo?.features.find(x => x.properties.name === tuman && x.properties.viloyat === viloyat);
    if (f) fly({ bounds: L.geoJSON(f).getBounds(), zoom: 12 });
  }, [tumanlarGeo, fly]);

  // Clicking a school only selects it (ring + popup); the view stays where it is.
  // The "maktab" level is derived from the selection, so a popup closing late
  // (when another dot is clicked) cannot undo the newer selection.
  const selectSchool = useCallback((m: MaktabData) => setSelectedMaktab(m), []);
  const deselectSchool = useCallback((id: number) => setSelectedMaktab(prev => (prev && prev.id === id ? null : prev)), []);
  const viewLevel: MapLevel = level === 'tuman' && selectedMaktab ? 'maktab' : level;

  const handleBack = useCallback(() => {
    if (viewLevel === 'maktab') setSelectedMaktab(null);
    else if (viewLevel === 'tuman' && selectedViloyat) goViloyat(selectedViloyat);
    else goCountry();
  }, [viewLevel, selectedViloyat, goViloyat, goCountry]);

  const searchResults = useMemo<SearchItem[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || !viloyatlarGeo || !tumanlarGeo) return [];
    const out: SearchItem[] = [];
    for (const f of viloyatlarGeo.features)
      if (f.properties.name.toLowerCase().includes(q) && VILOYAT_NAME_TO_KOD[f.properties.name]) out.push({ type: 'viloyat', name: f.properties.name });
    for (const f of tumanlarGeo.features)
      if (f.properties.name.toLowerCase().includes(q)) out.push({ type: 'tuman', name: f.properties.name, parent: f.properties.viloyat });
    return out.slice(0, 8);
  }, [searchQuery, viloyatlarGeo, tumanlarGeo]);

  const closeSearch = () => { setSearchOpen(false); setSearchQuery(''); };
  const pickSearch = (item: SearchItem) => {
    if (item.type === 'viloyat') goViloyat(item.name);
    else if (item.parent) goTuman(item.parent, item.name);
    closeSearch();
  };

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

  const atDistrict = level === 'tuman';
  const highlightedArea = typeof hoverKey === 'string' ? hoverKey : null;
  const highlightedSchool = typeof hoverKey === 'number' ? hoverKey : null;
  const crumbBtn = 'px-2 py-1 rounded-lg text-xs font-medium truncate max-w-[9rem] sm:max-w-[14rem]';

  return (
    <div className="flex-1 relative isolate overflow-hidden">
      <MapContainer
        center={[41.3, 64.5]} zoom={6} minZoom={4} maxZoom={18} zoomSnap={0.25}
        maxBounds={MAX_BOUNDS} maxBoundsViscosity={0.8}
        zoomControl={false} zoomAnimation={!reduced} fadeAnimation={!reduced} markerZoomAnimation={!reduced}
        className="absolute inset-0 w-full h-full"
      >
        <TileLayer key={tile} url={TILES[tile].url} attribution={TILES[tile].attribution} className={tile === 'map' ? 'tiles-muted' : undefined} />
        <MapController target={target} reduced={reduced} />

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
            onSelect={selectSchool} onDeselect={deselectSchool} onHover={setHoverKey} />
        )}
      </MapContainer>

      {/* Breadcrumb + back + search: one small glass bar */}
      <div className="absolute z-[1000] top-2 left-2 sm:top-4 sm:left-4 max-w-[calc(100%-4rem)] sm:max-w-[calc(100%-6rem)]">
        <nav aria-label="Joylashuv" className="glass rounded-xl p-1 flex items-center gap-0.5 min-w-0">
          {viewLevel !== 'country' && (
            <button type="button" onClick={handleBack} className="icon-btn" aria-label="Orqaga" title="Orqaga">
              <ChevronLeft size={16} />
            </button>
          )}
          <button type="button" onClick={goCountry} aria-label="O'zbekiston" title="O'zbekiston"
            className={`icon-btn ${viewLevel === 'country' ? 'is-current' : ''}`}>
            <Home size={15} />
          </button>
          {selectedViloyat && (
            <>
              {/* On phones the school level drops the region crumb (Back covers it) so the current crumb stays readable. */}
              <ChevronRight size={12} className={`text-slate-300 shrink-0 ${viewLevel === 'maktab' ? 'hidden sm:block' : ''}`} />
              <button type="button" onClick={() => goViloyat(selectedViloyat)}
                className={`${crumbBtn} ${viewLevel === 'maktab' ? 'hidden sm:inline-block' : ''} ${viewLevel === 'viloyat' ? 'crumb-current' : 'text-slate-600 hover:text-slate-900 cursor-pointer'}`}>
                {shortViloyat(selectedViloyat)}
              </button>
            </>
          )}
          {selectedTuman && selectedViloyat && (
            <>
              <ChevronRight size={12} className="text-slate-300 shrink-0" />
              <button type="button" onClick={() => goTuman(selectedViloyat, selectedTuman)}
                className={`${crumbBtn} ${viewLevel === 'tuman' ? 'crumb-current' : 'text-slate-600 hover:text-slate-900 cursor-pointer'}`}>
                {shortTuman(selectedTuman)}
              </button>
            </>
          )}
          {viewLevel === 'maktab' && selectedMaktab && (
            <>
              <ChevronRight size={12} className="text-slate-300 shrink-0" />
              <span className={`${crumbBtn} crumb-current shrink-0`}>{selectedMaktab.raqam}-maktab</span>
            </>
          )}
          <span className="w-px h-5 bg-slate-300/60 mx-0.5 shrink-0" />
          <button type="button" onClick={() => (searchOpen ? closeSearch() : setSearchOpen(true))} className="icon-btn"
            aria-label={searchOpen ? 'Qidiruvni yopish' : 'Viloyat yoki tuman qidirish'} title="Qidirish">
            {searchOpen ? <X size={15} /> : <Search size={15} />}
          </button>
        </nav>

        {searchOpen && (
          <div className="glass rounded-xl mt-2 p-2 w-64 max-w-full">
            <label className="sr-only" htmlFor="area-search">Viloyat yoki tuman</label>
            <input id="area-search" autoFocus value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
              onKeyDown={e => { if (e.key === 'Escape') closeSearch(); }}
              placeholder="Masalan: Termiz"
              className="w-full rounded-lg bg-white/70 border border-slate-200/80 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/25" />
            {searchResults.length > 0 && (
              <ul className="mt-1.5 max-h-60 overflow-y-auto">
                {searchResults.map((r, i) => (
                  <li key={i}>
                    <button type="button" onClick={() => pickSearch(r)}
                      className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-white/80 cursor-pointer">
                      <span className="block text-sm text-slate-800 truncate">{r.name}</span>
                      {r.parent && <span className="block text-[11px] text-slate-500 truncate">{r.parent}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {searchQuery.trim() && searchResults.length === 0 && (
              <p className="mt-1.5 px-1 text-xs text-slate-500">Hech narsa topilmadi.</p>
            )}
          </div>
        )}
      </div>

      {/* Layer toggle (top-right) and legend (bottom) */}
      <button type="button" onClick={() => setTile(tile === 'map' ? 'satellite' : 'map')}
        className="glass absolute z-[1000] top-2 right-2 sm:top-4 sm:right-4 rounded-xl w-10 h-10 flex items-center justify-center text-slate-600 hover:text-slate-900 cursor-pointer"
        aria-label={tile === 'map' ? "Sun'iy yo'ldosh xaritasiga o'tish" : "Oddiy xaritaga o'tish"}
        title={tile === 'map' ? "Sun'iy yo'ldosh" : 'Xarita'}>
        <Layers size={16} />
      </button>
      <MapLegend className="absolute z-[1000] bottom-6 left-2 sm:bottom-4 sm:left-4" />
    </div>
  );
}
