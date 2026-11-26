import { useMemo } from "react";
import type {
  Infra, Panel, Platform, PlatformLocation, PlatformTrack, StopMarker,
} from "../../types";
import {
  buildSegmentMap, defaultMarkers, segmentsOf, type SegmentMap,
} from "../../core/files/locations";

const fieldLabel = "text-xs font-medium text-gray-500";
const inputClass =
  "w-full min-w-0 rounded border border-gray-200 bg-white px-2 py-1.5 text-xs text-gray-700 outline-none transition-colors focus:border-blue-400 focus:ring-1 focus:ring-blue-100";
const linkBtn = "text-xs font-semibold text-blue-600 hover:underline";
const num = (v: string) => Math.max(0, Math.round(Number(v) || 0));

interface Props {
  locations: PlatformLocation[];
  onChange: (locations: PlatformLocation[]) => void;
  panel: Panel;
  infra: Infra;
}

export default function LocationsTab({ locations, onChange, panel, infra }: Props) {
  const map = useMemo(() => buildSegmentMap(panel, infra), [panel, infra]);

  const options = useMemo(
    () =>
      Object.entries(infra.tracks)
        .filter(([, t]) => !t.type.startsWith("Spawn"))
        .sort(([, a], [, b]) => a.name.localeCompare(b.name, undefined, { numeric: true })),
    [infra.tracks],
  );

  const setLoc = (li: number, fn: (l: PlatformLocation) => PlatformLocation) =>
    onChange(locations.map((l, i) => (i === li ? fn(l) : l)));
  const setPlat = (li: number, pi: number, fn: (p: Platform) => Platform) =>
    setLoc(li, (l) => ({ ...l, platforms: l.platforms.map((p, i) => (i === pi ? fn(p) : p)) }));
  const setTrack = (li: number, pi: number, ti: number, t: PlatformTrack) =>
    setPlat(li, pi, (p) => ({ ...p, tracks: p.tracks.map((x, i) => (i === ti ? t : x)) }));

  const newTrack = (): PlatformTrack => ({
    track: options[0]?.[0] ?? "",
    segment: 0,
    public: "",
    preferredStop: "M",
    distanceFromSignalLeft: 0,
    distanceFromSignalRight: 0,
    markers: [],
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() =>
            onChange([...locations, { name: "New location", abbr: "", platforms: [] }])
          }
          className={linkBtn}
        >
          + Location
        </button>
      </div>

      {locations.map((loc, li) => (
        <details key={li} open className="rounded-md border border-gray-200">
          <summary className="cursor-pointer bg-gray-50 px-3 py-2 text-sm font-semibold text-gray-800">
            {loc.name || "Unnamed"} <span className="font-mono text-xs text-gray-400">{loc.abbr}</span>
          </summary>
          <div className="space-y-3 p-3">
            <div className="grid grid-cols-[minmax(0,1fr)_6rem_6rem_auto] items-end gap-2">
              <div className="space-y-1">
                <label className={fieldLabel}>Name</label>
                <input className={inputClass} value={loc.name}
                  onChange={(e) => setLoc(li, (l) => ({ ...l, name: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <label className={fieldLabel}>Abbr.</label>
                <input className={inputClass} value={loc.abbr}
                  onChange={(e) => setLoc(li, (l) => ({ ...l, abbr: e.target.value.toUpperCase() }))} />
              </div>
              <div className="space-y-1">
                <label className={fieldLabel} title="StaffChangeMinTime">Staff change</label>
                <input type="number" min={0} placeholder="none" className={inputClass}
                  value={loc.staffChangeMinTime ?? ""}
                  onChange={(e) =>
                    setLoc(li, (l) => ({
                      ...l,
                      staffChangeMinTime: e.target.value === "" ? undefined : num(e.target.value),
                    }))
                  } />
              </div>
              <button type="button" aria-label="Delete location"
                onClick={() => onChange(locations.filter((_, i) => i !== li))}
                className="rounded px-1.5 py-1 text-gray-400 hover:bg-red-50 hover:text-red-600">×</button>
            </div>

            {loc.platforms.map((p, pi) => (
              <div key={pi} className="space-y-2 rounded border border-gray-200 p-2">
                <div className="grid grid-cols-[minmax(0,1fr)_4rem_auto] items-center gap-2">
                  <input className={inputClass} aria-label="Platform name" value={p.name}
                    onChange={(e) => setPlat(li, pi, (x) => ({ ...x, name: e.target.value }))} />
                  <input className={inputClass} aria-label="Shown name" placeholder="shown" value={p.showName ?? ""}
                    onChange={(e) => setPlat(li, pi, (x) => ({ ...x, showName: e.target.value || undefined }))} />
                  <button type="button" aria-label="Delete platform"
                    onClick={() => setLoc(li, (l) => ({ ...l, platforms: l.platforms.filter((_, i) => i !== pi) }))}
                    className="rounded px-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600">×</button>
                </div>

                {p.tracks.map((t, ti) => (
                  <TrackRow
                    key={ti}
                    t={t}
                    infra={infra}
                    map={map}
                    options={options}
                    onChange={(nt) => setTrack(li, pi, ti, nt)}
                    onRemove={() => setPlat(li, pi, (x) => ({ ...x, tracks: x.tracks.filter((_, i) => i !== ti) }))}
                  />
                ))}
                <button type="button" disabled={options.length === 0} className={linkBtn}
                  onClick={() => setPlat(li, pi, (x) => ({ ...x, tracks: [...x.tracks, newTrack()] }))}>
                  + Track
                </button>
              </div>
            ))}
            <button type="button" className={linkBtn}
              onClick={() =>
                setLoc(li, (l) => ({
                  ...l,
                  platforms: [...l.platforms, { name: `Bahnsteig ${l.platforms.length + 1}`, showName: String(l.platforms.length + 1), tracks: [] }],
                }))
              }>
              + Platform
            </button>
          </div>
        </details>
      ))}
    </div>
  );
}

function TrackRow({ t, infra, map, options, onChange, onRemove }: {
  t: PlatformTrack;
  infra: Infra;
  map: SegmentMap;
  options: [string, { name: string }][];
  onChange: (t: PlatformTrack) => void;
  onRemove: () => void;
}) {
  const segs = segmentsOf(map, infra, t.track);
  const resolved = segs[t.segment]?.name;
  const patch = (c: Partial<PlatformTrack>) => onChange({ ...t, ...c });
  const setMarker = (i: number, c: Partial<StopMarker>) =>
    patch({ markers: t.markers.map((m, j) => (j === i ? { ...m, ...c } : m)) });

  return (
    <div className="space-y-2 rounded bg-gray-50 p-2">
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2">
        <select className={inputClass} aria-label="Track" value={t.track}
          onChange={(e) => patch({ track: e.target.value, segment: 0 })}>
          {!infra.tracks[t.track] && <option value={t.track}>Missing track</option>}
          {options.map(([key, tr]) => <option key={key} value={key}>{tr.name}</option>)}
        </select>
        <select className={inputClass} aria-label="Segment" value={t.segment}
          onChange={(e) => patch({ segment: Number(e.target.value) })}>
          {!resolved && <option value={t.segment}>Missing segment</option>}
          {segs.map((s, i) => <option key={i} value={i}>{s.name}</option>)}
        </select>
        <button type="button" aria-label="Remove track" onClick={onRemove}
          className="rounded px-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600">×</button>
      </div>
      {!resolved && <p className="text-xs text-red-600">This track or segment no longer exists. It is skipped on export.</p>}

      <div className="grid grid-cols-4 items-center gap-2">
        <input className={inputClass} aria-label="Public number" placeholder="public" value={t.public}
          onChange={(e) => patch({ public: e.target.value.trim() })} />
        <select className={inputClass} aria-label="Preferred stop" value={t.preferredStop}
          onChange={(e) => patch({ preferredStop: e.target.value as PlatformTrack["preferredStop"] })}>
          <option value="L">stop L</option>
          <option value="M">stop M</option>
          <option value="R">stop R</option>
        </select>
        <select className={inputClass} aria-label="Orientation" value={t.orientation ?? ""}
          onChange={(e) => patch({ orientation: (e.target.value || undefined) as PlatformTrack["orientation"] })}>
          <option value="">no side</option>
          <option value="above">above</option>
          <option value="below">below</option>
        </select>
        <label className="flex items-center gap-1.5 text-xs text-gray-600" title="isTimeTableStop">
          <input type="checkbox" className="h-4 w-4 accent-blue-600" checked={!!t.isTimeTableStop}
            onChange={(e) => patch({ isTimeTableStop: e.target.checked || undefined })} />
          timetable
        </label>
      </div>

      <details className="text-xs text-gray-500">
        <summary className="cursor-pointer">Distances and stop markers ({t.markers.length})</summary>
        <div className="mt-2 space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className={fieldLabel}>From signal, left</span>
              <input type="number" min={0} className={inputClass} value={t.distanceFromSignalLeft}
                onChange={(e) => patch({ distanceFromSignalLeft: num(e.target.value) })} />
            </label>
            <label className="space-y-1">
              <span className={fieldLabel}>From signal, right</span>
              <input type="number" min={0} className={inputClass} value={t.distanceFromSignalRight}
                onChange={(e) => patch({ distanceFromSignalRight: num(e.target.value) })} />
            </label>
          </div>
          {t.markers.map((m, i) => (
            <div key={i} className="grid grid-cols-[4rem_1fr_1fr_auto] items-center gap-2">
              <select className={inputClass} value={m.dir}
                onChange={(e) => setMarker(i, { dir: e.target.value as "L" | "R" })}>
                <option value="L">L</option>
                <option value="R">R</option>
              </select>
              <input type="number" min={0} className={inputClass} aria-label="Distance from left" value={m.distFromLeft}
                onChange={(e) => setMarker(i, { distFromLeft: num(e.target.value) })} />
              <input type="number" min={0} className={inputClass} aria-label="Train length" value={m.trainLength}
                onChange={(e) => setMarker(i, { trainLength: num(e.target.value) })} />
              <button type="button" aria-label="Remove marker"
                onClick={() => patch({ markers: t.markers.filter((_, j) => j !== i) })}
                className="rounded px-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600">×</button>
            </div>
          ))}
          <div className="flex gap-3">
            <button type="button" className={linkBtn}
              onClick={() => patch({ markers: [...t.markers, ...defaultMarkers("L")] })}>+ L markers</button>
            <button type="button" className={linkBtn}
              onClick={() => patch({ markers: [...t.markers, ...defaultMarkers("R")] })}>+ R markers</button>
            <button type="button" className={linkBtn}
              onClick={() => patch({ markers: [...t.markers, { dir: "L", distFromLeft: 100, trainLength: 100 }] })}>+ marker</button>
          </div>
        </div>
      </details>
    </div>
  );
}
