import { useMemo, useState } from "react";
import type { Infra, Panel, PlatformLocation } from "../../types";
import {
  assignSegments, buildSegmentMap, findAssignment, segmentsAt, unassignSegments,
} from "../../core/files/locations";

const fieldLabel = "text-xs font-medium text-gray-500";
const inputClass =
  "w-full min-w-0 rounded border border-gray-200 bg-white px-2 py-1.5 text-xs text-gray-700 outline-none transition-colors focus:border-blue-400 focus:ring-1 focus:ring-blue-100";

interface Props {
  cells: { x: number; y: number }[];
  panel: Panel;
  infra: Infra;
  locations: PlatformLocation[];
  onChange: (locations: PlatformLocation[]) => void;
}

export default function PlatformAssign({ cells, panel, infra, locations, onChange }: Props) {
  const map = useMemo(() => buildSegmentMap(panel, infra), [panel, infra]);
  const refs = segmentsAt(map, cells);

  const [locSel, setLocSel] = useState("");
  const [platSel, setPlatSel] = useState("");
  const [locName, setLocName] = useState("");
  const [locAbbr, setLocAbbr] = useState("");
  const [platName, setPlatName] = useState("");

  // Fall back to a sensible default when the stored selection no longer exists.
  const locKey =
    locSel === "new" || (locSel !== "" && locations[Number(locSel)])
      ? locSel
      : locations.length ? "0" : "new";
  const newLoc = locKey === "new";
  const platforms = newLoc ? [] : locations[Number(locKey)].platforms;
  const platKey =
    platSel === "new" || (platSel !== "" && platforms[Number(platSel)])
      ? platSel
      : platforms.length ? "0" : "new";
  const newPlat = platKey === "new";

  const where = (r: { track: string; segment: number }) => {
    const a = findAssignment(locations, r);
    return a ? `${locations[a.li].platforms[a.pi].name} (${locations[a.li].abbr || locations[a.li].name})` : null;
  };
  const anyAssigned = refs.some((r) => where(r));

  const apply = () => {
    let next = locations;
    const li = newLoc ? next.length : Number(locKey);
    if (newLoc)
      next = [...next, { name: locName.trim() || "New location", abbr: locAbbr.trim().toUpperCase(), platforms: [] }];

    const pi = newPlat ? next[li].platforms.length : Number(platKey);
    if (newPlat) {
      const n = next[li].platforms.length + 1;
      next = next.map((l, i) =>
        i === li
          ? { ...l, platforms: [...l.platforms, { name: platName.trim() || `Bahnsteig ${n}`, showName: String(n), tracks: [] }] }
          : l,
      );
    }
    onChange(assignSegments(next, refs, li, pi));
    setPlatName("");
    setLocName("");
    setLocAbbr("");
  };

  if (refs.length === 0)
    return (
      <p className="text-xs text-gray-400">
        No track segment under the selection. Assign a track to the tile(s) first.
      </p>
    );

  return (
    <div className="space-y-3">
      <ul className="space-y-0.5 text-xs text-gray-600">
        {refs.map((r) => (
          <li key={`${r.track}#${r.segment}`} className="flex justify-between gap-2">
            <span className="font-mono">{r.name}</span>
            <span className="text-gray-400">{where(r) ?? "no platform"}</span>
          </li>
        ))}
      </ul>

      <div className="space-y-1.5">
        <label htmlFor="pa-loc" className={fieldLabel}>Location</label>
        <select id="pa-loc" className={inputClass} value={locKey}
          onChange={(e) => { setLocSel(e.target.value); setPlatSel(""); }}>
          {locations.map((l, i) => <option key={i} value={i}>{l.name || "Unnamed"} {l.abbr && `(${l.abbr})`}</option>)}
          <option value="new">+ New location</option>
        </select>
        {newLoc && (
          <div className="grid grid-cols-[minmax(0,1fr)_5rem] gap-2">
            <input className={inputClass} placeholder="Location name" aria-label="New location name"
              value={locName} onChange={(e) => setLocName(e.target.value)} />
            <input className={inputClass} placeholder="Abbr." aria-label="New location abbreviation"
              value={locAbbr} onChange={(e) => setLocAbbr(e.target.value)} />
          </div>
        )}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="pa-plat" className={fieldLabel}>Platform</label>
        <select id="pa-plat" className={inputClass} value={platKey} onChange={(e) => setPlatSel(e.target.value)}>
          {platforms.map((p, i) => <option key={i} value={i}>{p.name}</option>)}
          <option value="new">+ New platform</option>
        </select>
        {newPlat && (
          <input className={inputClass} placeholder={`Bahnsteig ${platforms.length + 1}`}
            aria-label="New platform name" value={platName} onChange={(e) => setPlatName(e.target.value)} />
        )}
      </div>

      <div className="flex items-center gap-3">
        <button type="button" onClick={apply}
          className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700">
          Assign {refs.length} segment{refs.length > 1 ? "s" : ""}
        </button>
        {anyAssigned && (
          <button type="button" onClick={() => onChange(unassignSegments(locations, refs))}
            className="text-xs font-semibold text-blue-600 hover:underline">
            Remove from platforms
          </button>
        )}
      </div>
    </div>
  );
}
