import { useState } from 'react';
import { Building2, List, Map, Minus, Plus, RotateCcw, Truck, X } from 'lucide-react';
import type { AdminEcosystemSummary } from '../../services/admin.service';

interface AdminNetworkOverviewProps {
  summary: AdminEcosystemSummary;
  onNavigate: (section: 'hospitals' | 'ambulances' | 'dispatchers' | 'clinicians') => void;
}

type EntityFilter = 'ALL' | 'HOSPITAL' | 'AMBULANCE' | 'MISSION';

interface SelectedNode {
  kind: 'HOSPITAL' | 'AMBULANCE' | 'MISSION';
  title: string;
  code: string;
  status: string;
  trustnet?: string;
  coords: string;
}

export function AdminNetworkOverview({ summary, onNavigate }: AdminNetworkOverviewProps) {
  const [viewMode, setViewMode] = useState<'map' | 'list'>('map');
  const [filter, setFilter] = useState<EntityFilter>('ALL');
  const [zoom, setZoom] = useState(1);
  const [selected, setSelected] = useState<SelectedNode | null>(null);

  const { network, counts } = summary;

  const nodes: Array<SelectedNode & { x: number; y: number }> = [];

  if (filter === 'ALL' || filter === 'HOSPITAL') {
    network.hospitals.slice(0, 8).forEach((h, i) => {
      nodes.push({
        kind: 'HOSPITAL',
        title: h.name.replace(/\s*\[DEMO\]/gi, ''),
        code: h.facility_code,
        status: h.operating_status,
        trustnet: h.trustnet_status,
        coords:
          h.latitude != null && h.longitude != null
            ? `${h.latitude.toFixed(4)}, ${h.longitude.toFixed(4)} (synthetic)`
            : 'No coordinates stored',
        x: 18 + ((i * 23) % 66),
        y: 20 + ((i * 19) % 58),
      });
    });
  }

  if (filter === 'ALL' || filter === 'AMBULANCE') {
    network.ambulances.slice(0, 8).forEach((a, i) => {
      nodes.push({
        kind: 'AMBULANCE',
        title: `${a.vehicle_code} (${a.type_code})`,
        code: a.registration_reference,
        status: a.operational_status,
        trustnet: a.trustnet_status,
        coords:
          a.latitude != null && a.longitude != null
            ? `${a.latitude.toFixed(4)}, ${a.longitude.toFixed(4)} (stored/sim)`
            : 'No GPS coordinates',
        x: 14 + ((i * 29 + 11) % 72),
        y: 28 + ((i * 17 + 13) % 52),
      });
    });
  }

  if (filter === 'ALL' || filter === 'MISSION') {
    network.activeMissions.slice(0, 6).forEach((m, i) => {
      nodes.push({
        kind: 'MISSION',
        title: m.mission_code,
        code: m.current_state,
        status: m.location_label ? m.location_label.replace(/\s*\[DEMO\]/gi, '') : 'Active Mission',
        coords:
          m.latitude != null && m.longitude != null
            ? `${m.latitude.toFixed(4)}, ${m.longitude.toFixed(4)} (${m.location_source ?? 'synthetic'})`
            : 'Landmark only',
        x: 24 + ((i * 31 + 7) % 56),
        y: 24 + ((i * 23 + 9) % 48),
      });
    });
  }

  return (
    <section className="lg-admin-panel-glow relative flex min-w-0 flex-col overflow-hidden">
      {/* Header toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/80 bg-[#051828]/90 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-sm font-bold text-[#eaf7fc]">
            Tricity Regional Network Overview
          </h2>
          <span className="rounded-full border border-[#ffb547]/45 bg-[#ffb547]/15 px-2 py-0.5 font-mono text-[9px] font-bold text-[#ffd38f]">
            SYNTHETIC REGIONAL DEMO
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-[#17445b] bg-[#061a2b] p-0.5" role="group" aria-label="Filter network entities">
            {(['ALL', 'HOSPITAL', 'AMBULANCE', 'MISSION'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k)}
                className={`cursor-pointer rounded-md px-2 py-1 text-[10px] font-bold ${
                  filter === k ? 'bg-[#077d73] text-white' : 'text-[#a9c2d0] hover:text-[#eaf7fc]'
                }`}
              >
                {k === 'ALL' ? 'All' : k === 'HOSPITAL' ? 'Hospitals' : k === 'AMBULANCE' ? 'Units' : 'Missions'}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-lg border border-[#17445b] bg-[#061a2b] p-0.5" role="tablist" aria-label="Network view mode">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'map'}
              onClick={() => setViewMode('map')}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[10px] font-bold ${
                viewMode === 'map' ? 'bg-[#077d73] text-white' : 'text-[#a9c2d0]'
              }`}
            >
              <Map className="h-3 w-3" aria-hidden="true" />
              Map
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'list'}
              onClick={() => setViewMode('list')}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[10px] font-bold ${
                viewMode === 'list' ? 'bg-[#077d73] text-white' : 'text-[#a9c2d0]'
              }`}
            >
              <List className="h-3 w-3" aria-hidden="true" />
              List
            </button>
          </div>
        </div>
      </div>

      {/* Main split: Map/List + Right network summary */}
      <div className="grid min-w-0 flex-1 xl:grid-cols-[minmax(0,1fr)_212px]">
        {viewMode === 'list' ? (
          <div className="max-h-[340px] space-y-2 overflow-y-auto p-4 text-xs">
            {nodes.length === 0 ? (
              <p className="text-[#96b3c4]">No entities match this filter.</p>
            ) : (
              nodes.map((n, idx) => (
                <button
                  key={`${n.kind}-${n.code}-${idx}`}
                  type="button"
                  onClick={() => setSelected(n)}
                  className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-[#17445b] bg-[#061c2c] px-3 py-2 text-left hover:border-[#27e8f2]/55"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold text-[#eaf7fc]">{n.title}</p>
                    <p className="font-mono text-[10px] text-[#96b3c4]">{n.coords}</p>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-[#27e8f2]">{n.kind}</span>
                </button>
              ))
            )}
          </div>
        ) : (
          <div className="relative min-h-[310px] overflow-hidden">
            <div
              className="relative h-full w-full transition-transform duration-200"
              style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
            >
              <img
                src="/assets/dispatcher/dark-city-map.jpg"
                alt="Tricity regional network 2D backdrop (synthetic coordinates)"
                className="h-full min-h-[310px] w-full object-cover object-center opacity-80"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(0,213,232,0.14)_0%,rgba(3,17,29,0.72)_78%)]"
              />

              {/* Interactive plotted entities */}
              {nodes.map((n, idx) => {
                const bg =
                  n.kind === 'HOSPITAL'
                    ? 'bg-[#27e8f2] text-[#041824]'
                    : n.kind === 'AMBULANCE'
                      ? 'bg-[#7ef2d4] text-[#041824]'
                      : 'bg-[#c81e36] text-white';
                return (
                  <button
                    key={`${n.kind}-${n.code}-${idx}`}
                    type="button"
                    onClick={() => setSelected(n)}
                    title={`${n.kind}: ${n.title}`}
                    aria-label={`Inspect ${n.kind} ${n.title}`}
                    style={{ left: `${n.x}%`, top: `${n.y}%` }}
                    className={`absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border-2 border-white shadow-lg transition-transform hover:scale-115 ${bg}`}
                  >
                    {n.kind === 'HOSPITAL' ? (
                      <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : n.kind === 'AMBULANCE' ? (
                      <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <span className="h-2 w-2 rounded-full bg-white" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Zoom controls */}
            <div className="absolute top-3 right-3 z-10 flex flex-col gap-1">
              <button type="button" onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.2).toFixed(1))))} aria-label="Zoom in network map" className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#17445b] bg-[#061a2b]/90 text-[#eaf7fc]">
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button type="button" onClick={() => setZoom((z) => Math.max(1, Number((z - 0.2).toFixed(1))))} aria-label="Zoom out network map" className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#17445b] bg-[#061a2b]/90 text-[#eaf7fc]">
                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button type="button" onClick={() => setZoom(1)} aria-label="Reset network zoom" className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#17445b] bg-[#061a2b]/90 text-[#eaf7fc]">
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>

            {/* Selected node details popover */}
            {selected ? (
              <div className="absolute bottom-10 left-3 z-20 w-64 rounded-xl border border-[#27e8f2]/55 bg-[#051828]/95 p-3 text-xs shadow-2xl backdrop-blur-md">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-[9px] font-bold text-[#27e8f2]">{selected.kind}</p>
                    <p className="font-bold text-[#eaf7fc]">{selected.title}</p>
                  </div>
                  <button type="button" onClick={() => setSelected(null)} aria-label="Close node details" className="cursor-pointer rounded p-0.5 text-[#96b3c4] hover:bg-white/10">
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
                <p className="mt-1 font-mono text-[10px] text-[#c6dce8]">Status: {selected.status}</p>
                {selected.trustnet ? (
                  <p className="font-mono text-[10px] text-[#7ef2d4]">TRUSTNET: {selected.trustnet}</p>
                ) : null}
                <p className="mt-1 font-mono text-[9px] text-[#ffd38f]">{selected.coords}</p>
              </div>
            ) : null}

            {/* Honest legend footer */}
            <div className="absolute inset-x-3 bottom-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#17445b]/80 bg-[#051828]/90 px-2.5 py-1 text-[10px] text-[#c6dce8]">
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#27e8f2]" />Hospitals</span>
                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#7ef2d4]" />Ambulances</span>
                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#c81e36]" />Missions</span>
              </div>
              <span className="font-mono text-[9px] text-[#ffd38f]">Stored/Synthetic Coordinates · Not Live GPS</span>
            </div>
          </div>
        )}

        {/* Right summary stack */}
        <div className="grid grid-cols-2 gap-2 border-t border-[#17445b]/80 bg-[#051a2a]/85 p-3 xl:grid-cols-1 xl:border-t-0 xl:border-l">
          {[
            { label: 'Hospitals', val: counts.hospitals, sub: `${counts.organizations} orgs total`, target: 'hospitals' as const, tone: 'text-[#27e8f2]' },
            { label: 'Ambulances', val: counts.ambulances, sub: `${network.zones.length} zones`, target: 'ambulances' as const, tone: 'text-[#7ef2d4]' },
            { label: 'Dispatch Centres', val: network.dispatchCentres.length, sub: 'Coordination orgs', target: 'dispatchers' as const, tone: 'text-[#c4b5fd]' },
            { label: 'Clinicians', val: counts.clinicians, sub: 'Registered profiles', target: 'clinicians' as const, tone: 'text-[#ffd38f]' },
          ].map((c) => (
            <button
              key={c.label}
              type="button"
              onClick={() => onNavigate(c.target)}
              className="cursor-pointer rounded-xl border border-[#17445b] bg-[#061c2c] p-2.5 text-left transition-colors hover:border-[#27e8f2]/55"
            >
              <p className="text-[10px] font-semibold text-[#96b3c4]">{c.label}</p>
              <p className={`mt-0.5 font-mono text-lg font-extrabold tabular-nums ${c.tone}`}>{c.val}</p>
              <p className="text-[9px] text-[#a9c2d0]">{c.sub}</p>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
