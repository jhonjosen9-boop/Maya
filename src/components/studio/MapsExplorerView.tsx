import { useEffect, useState, type FormEvent } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
} from '@vis.gl/react-google-maps';
import { Compass, ExternalLink, Loader2, MapPin, Navigation, Search, Star } from 'lucide-react';
import type { MapsPlaceResult } from '../../types/stonic';

interface MapsExplorerViewProps {
  onAskNovaWithMaps?: (query: string, latLng?: { latitude: number; longitude: number }) => void;
}

const DEFAULT_CENTER = { lat: 23.8103, lng: 90.4125 }; // Dhaka default; updates if geolocation permitted

export function MapsExplorerView({ onAskNovaWithMaps }: MapsExplorerViewProps) {
  const [apiKey, setApiKey] = useState<string>(() => import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '');
  const [keyLoading, setKeyLoading] = useState(!import.meta.env.VITE_GOOGLE_MAPS_API_KEY);
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [places, setPlaces] = useState<MapsPlaceResult[]>([]);
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const [center, setCenter] = useState(DEFAULT_CENTER);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;
    if (!apiKey) {
      fetch('/api/maps/config')
        .then((r) => r.json())
        .then((d: { apiKey?: string }) => {
          if (active && d.apiKey) setApiKey(d.apiKey);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setKeyLoading(false);
        });
    } else {
      setKeyLoading(false);
    }

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (active) {
            setCenter({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          }
        },
        () => {}
      );
    }
    return () => {
      active = false;
    };
  }, [apiKey]);

  const selectedPlace = places.find((p) => p.id === selectedPlaceId) || null;

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim() || searching) return;
    setSearching(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/maps/places', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          textQuery: searchQuery.trim(),
          latitude: center.lat,
          longitude: center.lng,
        }),
      });
      const data = (await res.json()) as { places?: MapsPlaceResult[]; error?: string };
      if (res.status === 429 || (data.error && data.error.includes('RESOURCE_EXHAUSTED'))) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      if (!res.ok) {
        throw new Error(data.error || 'Places search failed');
      }
      const list = data.places || [];
      setPlaces(list);
      if (list[0]) {
        setSelectedPlaceId(list[0].id);
        setCenter({ lat: list[0].lat, lng: list[0].lng });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to search places');
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0 gap-3">
      {/* Top Place Search Controls */}
      <form onSubmit={handleSearch} className="flex flex-wrap items-center gap-2">
        <div className="flex-1 min-w-[220px] flex items-center gap-2 bg-[#060B12] border border-white/10 rounded-xl px-3 py-2 focus-within:border-cyan-400/50">
          <Search className="w-4 h-4 text-cyan-400 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search restaurants, coffee shops, landmarks, routes..."
            className="flex-1 bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={!searchQuery.trim() || searching}
          className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-semibold text-xs flex items-center gap-1.5"
        >
          {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MapPin className="w-3.5 h-3.5" />}
          <span>Search Places</span>
        </button>
        {onAskNovaWithMaps && searchQuery.trim() && (
          <button
            type="button"
            onClick={() =>
              onAskNovaWithMaps(searchQuery.trim(), {
                latitude: center.lat,
                longitude: center.lng,
              })
            }
            className="px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-cyan-500/20 border border-white/10 text-xs text-cyan-200 flex items-center gap-1.5"
          >
            <Compass className="w-3.5 h-3.5 text-cyan-400" />
            <span>Ask Nova (Maps Grounding)</span>
          </button>
        )}
      </form>

      {errorMsg && (
        <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-400/35 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* Map Canvas */}
        <div className="lg:col-span-8 rounded-xl overflow-hidden border border-white/10 bg-[#050910] min-h-[320px] relative">
          {keyLoading ? (
            <div className="w-full h-full flex items-center justify-center text-xs text-slate-400 gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
              <span>Loading Google Maps Platform...</span>
            </div>
          ) : !apiKey ? (
            <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-xs text-slate-400 gap-2">
              <MapPin className="w-6 h-6 text-cyan-400" />
              <p>Google Maps API key unavailable in runtime environment.</p>
            </div>
          ) : (
            <APIProvider apiKey={apiKey}>
              <GoogleMap
                defaultCenter={center}
                center={center}
                defaultZoom={13}
                mapId="DEMO_MAP_ID"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                style={{ width: '100%', height: '100%' }}
                gestureHandling="greedy"
                onCenterChanged={(ev) => {
                  const c = ev.detail.center;
                  if (c) setCenter({ lat: c.lat, lng: c.lng });
                }}
              >
                {places.map((pl) => (
                  <AdvancedMarker
                    key={pl.id}
                    position={{ lat: pl.lat, lng: pl.lng }}
                    title={pl.name}
                    onClick={() => {
                      setSelectedPlaceId(pl.id);
                      setCenter({ lat: pl.lat, lng: pl.lng });
                    }}
                  >
                    <Pin background="#06b6d4" glyphColor="#04101c" borderColor="#a5f3fc" />
                  </AdvancedMarker>
                ))}

                {selectedPlace && (
                  <InfoWindow
                    position={{ lat: selectedPlace.lat, lng: selectedPlace.lng }}
                    onCloseClick={() => setSelectedPlaceId(null)}
                  >
                    <div className="text-slate-900 max-w-[220px] space-y-1 p-1">
                      <div className="font-semibold text-xs">{selectedPlace.name}</div>
                      <div className="text-[11px] text-slate-600">{selectedPlace.address}</div>
                      {typeof selectedPlace.rating === 'number' && (
                        <div className="text-[11px] font-medium text-amber-700">
                          Rating: {selectedPlace.rating} ({selectedPlace.userRatingCount || 0})
                        </div>
                      )}
                      {selectedPlace.mapsUri && (
                        <a
                          href={selectedPlace.mapsUri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-block text-[11px] text-sky-700 underline font-medium"
                        >
                          Open in Google Maps
                        </a>
                      )}
                    </div>
                  </InfoWindow>
                )}
              </GoogleMap>
            </APIProvider>
          )}
        </div>

        {/* Transient Places Results List */}
        <div className="lg:col-span-4 rounded-xl border border-white/10 bg-[#09111B] p-3 overflow-y-auto space-y-2">
          <div className="flex items-center justify-between text-[11px] font-mono text-cyan-300 pb-1 border-b border-white/[0.06]">
            <span>LIVE PLACES</span>
            <span>{places.length} found</span>
          </div>
          {places.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              Search any place, venue, or landmark to pin live Google Maps markers here.
            </p>
          ) : (
            places.map((pl) => {
              const active = selectedPlaceId === pl.id;
              return (
                <div
                  key={pl.id}
                  onClick={() => {
                    setSelectedPlaceId(pl.id);
                    setCenter({ lat: pl.lat, lng: pl.lng });
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      setSelectedPlaceId(pl.id);
                      setCenter({ lat: pl.lat, lng: pl.lng });
                    }
                  }}
                  className={`p-2.5 rounded-lg border cursor-pointer transition-colors space-y-1 ${
                    active
                      ? 'bg-cyan-500/15 border-cyan-400/45'
                      : 'bg-[#060B12] border-white/[0.07] hover:border-white/20'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-medium text-slate-100 leading-snug">
                      {pl.name}
                    </span>
                    {typeof pl.rating === 'number' && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-mono text-amber-300 shrink-0">
                        <Star className="w-2.5 h-2.5 fill-amber-300" />
                        {pl.rating.toFixed(1)}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400 line-clamp-2">{pl.address}</p>
                  <div className="flex items-center justify-between pt-1">
                    {pl.mapsUri && (
                      <a
                        href={pl.mapsUri}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="text-[10px] text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1"
                      >
                        <span>Directions</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    )}
                    {onAskNovaWithMaps && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onAskNovaWithMaps(`Tell me about ${pl.name} (${pl.address})`, {
                            latitude: pl.lat,
                            longitude: pl.lng,
                          });
                        }}
                        className="text-[10px] text-emerald-300 hover:text-emerald-200 inline-flex items-center gap-1"
                      >
                        <Navigation className="w-2.5 h-2.5" />
                        <span>Ask Nova</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
