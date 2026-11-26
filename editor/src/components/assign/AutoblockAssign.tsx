import { useMemo, useState } from "react";
import type { Autoblock, Infra, Panel, SelectedTile } from "../../types";
import { buildSegmentMap, segmentsOf } from "../../core/files/locations";
import { DIRECTIONS, MODES, endsOfSelection, validateBlockId } from "../../core/files/autoblocks";

const input = "w-full min-w-0 rounded border border-gray-200 bg-white px-2 py-1.5 text-xs text-gray-700";

interface Props {
  cells: SelectedTile[];
  panel: Panel;
  infra: Infra;
  autoblocks: Autoblock[];
  onChange: (a: Autoblock[]) => void;
}

export function AutoblockAssign({ cells, panel, infra, autoblocks, onChange }: Props) {
  const map = useMemo(() => buildSegmentMap(panel, infra), [panel, infra]);
  const { left, right } = useMemo(() => endsOfSelection(cells, map), [cells, map]);
  const [id, setId] = useState("");
  const [abbr, setAbbr] = useState("");
  const [direction, setDirection] = useState<Autoblock["direction"]>("R");
  const [mode, setMode] = useState<Autoblock["mode"]>(0);

  const label = (e: typeof left) =>
    e ? segmentsOf(map, infra, e.track)[e.segment]?.name ?? "?" : "–";
  const idError = id ? validateBlockId(id, autoblocks.map((b) => b.id)) : null;
  const sameEnd = !!left && !!right && left.track === right.track && left.segment === right.segment;
  const canCreate = !!left && !!right && !sameEnd && !!id && !idError;

  const patch = (i: number, c: Partial<Autoblock>) =>
    onChange(autoblocks.map((b, j) => (j === i ? { ...b, ...c } : b)));

  return (
    <div className="space-y-2">
      <p className="text-xs text-gray-500">
        From <span className="font-mono">{label(left)}</span> to{" "}
        <span className="font-mono">{label(right)}</span>
      </p>
      {sameEnd && <p className="text-xs text-amber-700">Select tiles of at least two different segments.</p>}

      <div className="grid grid-cols-[minmax(0,1fr)_5rem] gap-2">
        <input className={input} placeholder="Name (e.g. Würzburg - Veitshöchheim)" value={id}
          onChange={(e) => setId(e.target.value)} />
        <input className={input} placeholder="Abbr." value={abbr} onChange={(e) => setAbbr(e.target.value)} />
      </div>
      {idError && <p className="text-xs text-red-600">{idError}</p>}
      <div className="grid grid-cols-2 gap-2">
        <select className={input} value={direction} onChange={(e) => setDirection(e.target.value as Autoblock["direction"])}>
          {DIRECTIONS.map((d) => <option key={d} value={d}>direction {d}</option>)}
        </select>
        <select className={input} value={mode} onChange={(e) => setMode(Number(e.target.value) as Autoblock["mode"])}>
          {MODES.map((m, i) => <option key={m} value={i}>{m}</option>)}
        </select>
      </div>
      <button type="button" disabled={!canCreate}
        onClick={() => {
          if (!left || !right) return;
          onChange([...autoblocks, { id, friendlyName: id, abbr, left, right, direction, mode }]);
          setId(""); setAbbr("");
        }}
        className="w-full rounded-md bg-blue-600 px-2 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:bg-gray-300">
        Create auto-block
      </button>

      {autoblocks.map((b, i) => (
        <div key={b.id} className="space-y-1.5 rounded border border-gray-200 p-2">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-xs font-semibold text-gray-700">{b.id}</span>
            <button type="button" aria-label={`Delete ${b.id}`}
              onClick={() => onChange(autoblocks.filter((_, j) => j !== i))}
              className="rounded px-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600">×</button>
          </div>
          <p className="font-mono text-xs text-gray-400">{label(b.left)} → {label(b.right)}</p>
          <div className="grid grid-cols-3 gap-2">
            <input className={input} value={b.abbr} onChange={(e) => patch(i, { abbr: e.target.value })} />
            <select className={input} value={b.direction} onChange={(e) => patch(i, { direction: e.target.value as Autoblock["direction"] })}>
              {DIRECTIONS.map((d) => <option key={d}>{d}</option>)}
            </select>
            <select className={input} value={b.mode} onChange={(e) => patch(i, { mode: Number(e.target.value) as Autoblock["mode"] })}>
              {MODES.map((m, k) => <option key={m} value={k}>{k}</option>)}
            </select>
          </div>
        </div>
      ))}
    </div>
  );
}
