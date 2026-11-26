import type { Infra, Steering, SteeringEntry } from "../../types";
import { patchEntity } from "../../core/infra/entities";
import { defaultSteering, nextSteeringId } from "../../core/infra/steering";

const fieldLabel = "text-xs font-medium text-gray-500";
const inputClass =
  "w-full min-w-0 rounded border border-gray-200 bg-white px-2 py-1.5 text-xs text-gray-700 outline-none transition-colors focus:border-blue-400 focus:ring-1 focus:ring-blue-100";

type Target = NonNullable<SteeringEntry["target"]>;
const encode = (t?: Target) => (t ? `${t.kind}:${t.key}` : "");
const decode = (v: string): Target | undefined => {
  const i = v.indexOf(":");
  return i < 0 ? undefined : { kind: v.slice(0, i) as Target["kind"], key: v.slice(i + 1) };
};
const sorted = <T extends { name: string }>(o: Record<string, T>) =>
  Object.entries(o).sort(([, a], [, b]) => a.name.localeCompare(b.name, undefined, { numeric: true }));

export default function SteeringEditor({ infra, setInfra, signalKey }: {
  infra: Infra;
  setInfra: React.Dispatch<React.SetStateAction<Infra>>;
  signalKey: string;
}) {
  const sig = infra.signals[signalKey];
  if (!sig) return null;
  const st = sig.steering;
  const signals = sorted(infra.signals).filter(([k]) => k !== signalKey);
  const ends = sorted(infra.endbuttons);

  const toggle = (on: boolean) =>
    setInfra((prev) => {
      const s = prev.signals[signalKey];
      if (!s) return prev;
      return patchEntity(prev, "signal", signalKey, { steering: on ? defaultSteering(s) : undefined });
    });
  const edit = (fn: (s: Steering) => Steering) =>
    setInfra((prev) => {
      const cur = prev.signals[signalKey]?.steering;
      return cur ? patchEntity(prev, "signal", signalKey, { steering: fn(cur) }) : prev;
    });
  const editEntry = (i: number, ch: Partial<SteeringEntry>) =>
    edit((s) => ({ ...s, entries: s.entries.map((e, j) => (j === i ? { ...e, ...ch } : e)) }));

  const check = (label: string, value: boolean, on: (v: boolean) => void) => (
    <label className="flex items-center gap-2 text-xs text-gray-600">
      <input type="checkbox" checked={value} onChange={(e) => on(e.target.checked)}
        className="h-4 w-4 shrink-0 accent-blue-600" />
      {label}
    </label>
  );

  return (
    <div className="space-y-3 rounded-md border border-gray-200 p-3">
      {check("Selbststellbetrieb (SB)", !!st, toggle)}

      {st && (
        <>
          <div className="grid grid-cols-2 gap-3">
            {check("On by default", st.onByDefault, (v) => edit((s) => ({ ...s, onByDefault: v })))}
            {check("On route touched", st.onRouteTouched, (v) => edit((s) => ({ ...s, onRouteTouched: v })))}
          </div>

          <div className="space-y-1.5">
            <label htmlFor={`st-dist-${signalKey}`} className={fieldLabel}>Trigger distance (m)</label>
            <input
              id={`st-dist-${signalKey}`}
              type="number"
              min={0}
              placeholder="none"
              className={inputClass}
              value={st.distance ?? ""}
              onChange={(e) =>
                edit((s) => ({
                  ...s,
                  distance: e.target.value === "" ? undefined : Math.max(0, Math.round(Number(e.target.value))),
                }))
              }
            />
          </div>

          <div className="space-y-2">
            <span className={fieldLabel}>Routes</span>
            {st.entries.map((e, i) => {
              const dup = st.entries.filter((x) => x.id === e.id).length > 1;
              const missing =
                e.target && !(e.target.kind === "signal" ? infra.signals[e.target.key] : infra.endbuttons[e.target.key]);
              return (
                <div key={i} className="space-y-2 rounded border border-gray-200 p-2">
                  <div className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] gap-2">
                    <input
                      className={inputClass}
                      placeholder="ID"
                      aria-label="Steering ID"
                      value={e.id}
                      onChange={(ev) => editEntry(i, { id: ev.target.value.trim() })}
                    />
                    <select
                      className={inputClass}
                      aria-label="Route target"
                      value={encode(e.target)}
                      onChange={(ev) => editEntry(i, { target: decode(ev.target.value) })}
                    >
                      <option value="">Target…</option>
                      {missing && <option value={encode(e.target)}>Missing target</option>}
                      <optgroup label="Signals">
                        {signals.map(([k, s]) => <option key={k} value={`signal:${k}`}>{s.name}</option>)}
                      </optgroup>
                      <optgroup label="End buttons">
                        {ends.map(([k, b]) => <option key={k} value={`end:${k}`}>{b.name}</option>)}
                      </optgroup>
                    </select>
                    <button
                      type="button"
                      aria-label="Remove route"
                      onClick={() => edit((s) => ({ ...s, entries: s.entries.filter((_, j) => j !== i) }))}
                      className="rounded px-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600"
                    >
                      ×
                    </button>
                  </div>
                  {dup && <p className="text-xs text-red-600">This ID is already used by another route.</p>}
                  {missing && <p className="text-xs text-red-600">The target no longer exists.</p>}
                  <details className="text-xs text-gray-500">
                    <summary className="cursor-pointer">Overlap</summary>
                    <div className="mt-1.5 space-y-1.5">
                      {check("Short overlap", !!e.shortOverlap, (v) => editEntry(i, { shortOverlap: v || undefined }))}
                      {check("Alternative overlap", !!e.altOverlap, (v) => editEntry(i, { altOverlap: v || undefined }))}
                      <select
                        className={inputClass}
                        aria-label="Overlap direction"
                        value={e.overlapDir ?? ""}
                        onChange={(ev) =>
                          editEntry(i, { overlapDir: (ev.target.value || undefined) as SteeringEntry["overlapDir"] })
                        }
                      >
                        <option value="">Overlap direction: default</option>
                        <option value="Left">Left</option>
                        <option value="Right">Right</option>
                      </select>
                    </div>
                  </details>
                </div>
              );
            })}
            <button
              type="button"
              onClick={() => edit((s) => ({ ...s, entries: [...s.entries, { id: nextSteeringId(s.entries) }] }))}
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              + Add route
            </button>
          </div>
        </>
      )}
    </div>
  );
}
