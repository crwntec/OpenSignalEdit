import type { TTStop } from "../../core/timetable/model";
import { isSorted, nextStation, sortStops, stationsInOrder, stopAt } from "../../core/timetable/route";
import type { LayoutRefs, Side } from "../../core/timetable/validate";
import { iconBtn, inputClass, linkBtn } from "./ui";

interface Props {
  stops: TTStop[];
  onChange: (stops: TTStop[]) => void;
  refs: LayoutRefs;
  side?: Side; // side the train enters from; orders the stations it is offered
}

const cell = "px-1 py-1 align-middle";

export default function StopsTable({ stops, onChange, refs, side }: Props) {
  const stations = side ? stationsInOrder(refs, side) : [...refs.platforms.keys()];
  for (const s of refs.platforms.keys()) if (!stations.includes(s)) stations.push(s);
  // Editing a stop that was imported verbatim turns it into a modelled stop.
  const set = (i: number, patch: Partial<TTStop>) =>
    onChange(stops.map((s, j) => (j === i ? { ...s, ...patch, raw: undefined } : s)));
  const move = (i: number, d: number) => {
    const next = stops.slice();
    [next[i], next[i + d]] = [next[i + d], next[i]];
    onChange(next);
  };
  const addStop = () => onChange([...stops, stopAt(nextStation(stops, refs, side) ?? "", refs)]);
  const used = new Set(stops.map((s) => s.station.trim()));
  const missing = stations.filter((s) => !used.has(s));
  const addAll = () => {
    const all = [...stops, ...missing.map((s) => stopAt(s, refs))];
    onChange(side ? sortStops(all, refs, side) : all);
  };
  const sorted = !side || isSorted(stops, refs, side);

  return (
    <div className="space-y-2">
      <datalist id="tt-stations">
        {stations.map((s) => <option key={s} value={s} />)}
      </datalist>
      {stops.length === 0 ? (
        <p className="text-xs text-gray-400">No stops. The train runs from its entry track to wherever it is routed.</p>
      ) : (
        <table className="w-full table-fixed text-xs">
          <thead className="text-left text-gray-500">
            <tr>
              <th className="w-6 px-1 font-medium">#</th>
              <th className="px-1 font-medium">Station</th>
              <th className="w-20 px-1 font-medium" title="Stop@Platform: public track number from platforms.xml">Platform</th>
              <th className="w-16 px-1 font-medium" title="Stop@FriendlyName, shown in the game; defaults to the platform">Shown</th>
              <th className="w-28 px-1 font-medium">Arrival</th>
              <th className="w-28 px-1 font-medium">Departure</th>
              <th className="w-16 px-1" />
            </tr>
          </thead>
          <tbody>
            {stops.map((s, i) => {
              const known = refs.platforms.get(s.station.trim());
              const platOptions = known ? [...known] : [];
              if (s.platform && !platOptions.includes(s.platform)) platOptions.push(s.platform);
              return (
                <tr key={i} className="border-t border-gray-100">
                  <td className={`${cell} font-mono text-gray-400`}>{i + 1}</td>
                  <td className={cell}>
                    <input
                      className={`${inputClass} ${known ? "" : "border-amber-300"}`}
                      list="tt-stations"
                      value={s.station}
                      title={known ? undefined : "Not a location of this layout: kept as information only"}
                      onChange={(e) => {
                        const station = e.target.value;
                        const plats = refs.platforms.get(station);
                        set(i, {
                          station,
                          platform: plats && !plats.includes(s.platform ?? "") ? plats[0] : s.platform,
                        });
                      }}
                    />
                  </td>
                  <td className={cell}>
                    <select
                      className={inputClass}
                      value={s.platform ?? ""}
                      onChange={(e) => set(i, { platform: e.target.value || undefined })}
                    >
                      <option value="">none</option>
                      {platOptions.map((p) => <option key={p} value={p}>{p}</option>)}
                    </select>
                  </td>
                  <td className={cell}>
                    <input
                      className={inputClass}
                      placeholder={s.friendlyName === undefined ? s.platform ?? "" : ""}
                      value={s.friendlyName ?? ""}
                      onChange={(e) => set(i, { friendlyName: e.target.value || undefined })}
                    />
                  </td>
                  <td className={cell}>
                    <input type="time" className={inputClass} value={s.arrive ?? ""}
                      onChange={(e) => set(i, { arrive: e.target.value || undefined })} />
                  </td>
                  <td className={cell}>
                    <input type="time" className={inputClass} value={s.depart ?? ""}
                      onChange={(e) => set(i, { depart: e.target.value || undefined })} />
                  </td>
                  <td className={`${cell} whitespace-nowrap text-right`}>
                    <button type="button" className={iconBtn} aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                    <button type="button" className={iconBtn} aria-label="Move down" disabled={i === stops.length - 1} onClick={() => move(i, 1)}>↓</button>
                    <button type="button" className={`${iconBtn} hover:text-red-600`} aria-label="Remove stop"
                      onClick={() => onChange(stops.filter((_, j) => j !== i))}>×</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <button type="button" className={linkBtn} onClick={addStop}>+ Stop</button>
        {missing.length > 1 && (
          <button type="button" className={linkBtn} onClick={addAll}
            title={`Adds ${missing.join(", ")} in the order the train passes them`}>
            + All stations{side ? " in travel order" : ""}
          </button>
        )}
        {!sorted && side && (
          <button type="button" className={linkBtn} onClick={() => onChange(sortStops(stops, refs, side))}
            title="Orders the stops at layout stations the way the train passes them">
            Sort in travel order
          </button>
        )}
      </div>
      <p className="text-[11px] text-gray-400">
        No platform = information only (e.g. stations beyond the layout). Leave arrival empty for a start, departure empty for a terminus; both empty = pass.
      </p>
    </div>
  );
}
