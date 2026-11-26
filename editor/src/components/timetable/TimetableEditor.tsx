import { useMemo, useRef, useState } from "react";
import {
  cloneTrain, entrySeconds, newKey, newTrain, nextId, trainLabel, type TTrain,
} from "../../core/timetable/model";
import {
  applyToSeries, counterTrain, lineSignature, seriesOf, sideLabel, stationsInOrder, stopAt, trainSide,
} from "../../core/timetable/route";
import { buildTrainsXML, parseTrainsXML } from "../../core/timetable/trainsXml";
import {
  bareEntryTrack, type BaseInfo, type LayoutRefs, type Side, type TrainIssue,
} from "../../core/timetable/validate";
import TrainForm from "./TrainForm";
import { STATUS_DOT, buttonClass, inputClass, primaryButton } from "./ui";

interface Props {
  trains: TTrain[];
  setTrains: React.Dispatch<React.SetStateAction<TTrain[]>>;
  refs: LayoutRefs;
  base: BaseInfo | null;
  baseError: string | null;
  issues: TrainIssue[];
  stationAbbr: string;
  places: string[];
}

const sortTrains = (list: TTrain[]) =>
  [...list].sort(
    (a, b) => a.entry.day - b.entry.day || entrySeconds(a) - entrySeconds(b) || a.id - b.id,
  );

function download(name: string, text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/xml" }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

export default function TimetableEditor(p: Props) {
  const { trains, setTrains, refs, issues } = p;
  const [selected, setSelected] = useState<string | null>(trains[0]?.key ?? null);
  const [filter, setFilter] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [groupEdit, setGroupEdit] = useState(true);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const byKey = useMemo(() => {
    const m = new Map<string, TrainIssue["status"]>();
    for (const i of issues) {
      if (i.status === "ok") continue;
      if (m.get(i.key) !== "error") m.set(i.key, i.status);
    }
    return m;
  }, [issues]);

  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const sorted = sortTrains(trains);
    if (!q) return sorted;
    return sorted.filter((t) =>
      [t.trainId, t.type, t.origin, t.destination, t.startNX, t.endNX, t.entry.track, ...t.stops.map((s) => s.station)]
        .some((v) => v.toLowerCase().includes(q)),
    );
  }, [trains, filter]);

  const current = trains.find((t) => t.key === selected) ?? null;
  const errors = issues.filter((i) => i.status === "error").length;
  const warnings = issues.filter((i) => i.status === "warning").length;

  const series = useMemo(() => (current ? sortTrains(seriesOf(current, trains)) : []), [current, trains]);
  const similar = useMemo(() => {
    if (!current || current.series) return [];
    const sig = lineSignature(current);
    return sortTrains(trains.filter((x) => x.key !== current.key && !x.series && lineSignature(x) === sig));
  }, [current, trains]);
  // Start/End NX values already in use are the best suggestions for the next train.
  const places = useMemo(
    () => [...new Set([...p.places, ...trains.flatMap((t) => [t.startNX, t.endNX])].filter(Boolean))].sort(),
    [p.places, trains],
  );
  const sides = (["L", "R"] as const).filter((x) => refs.defaultSpawn[x]);

  const update = (t: TTrain) =>
    setTrains((list) => {
      const before = list.find((x) => x.key === t.key);
      return groupEdit && before && t.series
        ? applyToSeries(before, t, list)
        : list.map((x) => (x.key === t.key ? t : x));
    });
  const setSeries = (keys: Set<string>, id: string | undefined) =>
    setTrains((list) => list.map((x) => (keys.has(x.key) ? { ...x, series: id } : x)));
  const add = (list: TTrain[]) => {
    setTrains((prev) => [...prev, ...list]);
    if (list[0]) setSelected(list[0].key);
  };

  /** New train entering from `side`; line data comes from the selected or last train from that side. */
  const handleNew = (side?: Side) => {
    const sameSide = (x: TTrain) => !side || trainSide(x, refs) === side;
    const tmpl = current && sameSide(current) ? current : [...trains].reverse().find(sameSide);
    const t = newTrain(trains, (side && refs.defaultSpawn[side]) ?? refs.spawnTracks[0]?.name ?? "");
    if (tmpl) {
      Object.assign(t, {
        type: tmpl.type, template: tmpl.template, phys: tmpl.phys, maxSpeed: tmpl.maxSpeed, days: tmpl.days,
        origin: tmpl.origin, destination: tmpl.destination, startNX: tmpl.startNX, endNX: tmpl.endNX,
        headedTowards: tmpl.headedTowards, periods: structuredClone(tmpl.periods),
      });
      t.entry.track = side ? t.entry.track : tmpl.entry.track;
      t.stops = tmpl.stops.filter((s) => !s.raw).map((s) => ({ ...s, arrive: undefined, depart: undefined }));
    } else if (side) {
      t.stops = stationsInOrder(refs, side).map((s) => stopAt(s, refs));
    } else if (current) {
      t.type = current.type; t.template = current.template; t.phys = current.phys; t.days = current.days;
    }
    add([t]);
  };

  const handleRepeat = (src: TTrain, count: number, every: number, step: number) => {
    const id0 = nextId(trains);
    const seriesId = src.series ?? newKey();
    const linked = { ...src, series: seriesId };
    setTrains((list) => list.map((x) => (x.key === src.key ? linked : x)));
    add(Array.from({ length: count }, (_, i) => cloneTrain(linked, id0 + i, every * (i + 1), step * (i + 1))));
    setSelected(src.key);
  };

  const handleDelete = (t: TTrain) => {
    if (!window.confirm(`Delete train ${trainLabel(t)}?`)) return;
    const order = visible.map((x) => x.key);
    const i = order.indexOf(t.key);
    setTrains((list) => list.filter((x) => x.key !== t.key));
    setSelected(order[i + 1] ?? order[i - 1] ?? null);
  };

  const handleImport = async (file: File) => {
    try {
      const { trains: imported, warnings: w } = parseTrainsXML(await file.text(), p.stationAbbr);
      if (imported.length === 0) { setNotice(`${file.name}: no trains found.`); return; }
      const replace = trains.length === 0 || window.confirm(
        `Import ${imported.length} trains from ${file.name}.\n\nOK = replace the ${trains.length} existing trains\nCancel = append them`,
      );
      let next = imported;
      if (!replace) { // keep IDs unique when appending
        let id = nextId(trains);
        const used = new Set(trains.map((t) => t.id));
        next = imported.map((t) => (used.has(t.id) ? { ...t, id: id++ } : t));
      }
      setTrains((prev) => (replace ? next : [...prev, ...next]));
      setSelected(next[0].key);
      setNotice(`Imported ${imported.length} trains from ${file.name}.` +
        (w.length ? ` ${w.length} note(s): ${w.slice(0, 2).join(" ")}${w.length > 2 ? " …" : ""}` : ""));
    } catch (e) {
      setNotice(`Import failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  return (
    <div className="flex h-full min-h-0 bg-white">
      {/* Train list */}
      <div className="flex w-[30rem] shrink-0 flex-col border-r border-gray-200">
        <div className="space-y-2 border-b border-gray-200 p-3">
          <div className="flex flex-wrap items-center gap-2">
            {sides.length === 2 ? (
              sides.map((x) => (
                <button key={x} type="button" className={primaryButton} onClick={() => handleNew(x)}
                  title={`New train entering from ${x === "L" ? "the left" : "the right"} on ${refs.defaultSpawn[x]}`}>
                  {x === "R" ? `+ ← from ${sideLabel(refs, x)}` : `+ from ${sideLabel(refs, x)} →`}
                </button>
              ))
            ) : (
              <button type="button" className={primaryButton} onClick={() => handleNew()}>+ Train</button>
            )}
            <button type="button" className={buttonClass} onClick={() => fileRef.current?.click()}>Import data.xml…</button>
            <button type="button" className={buttonClass} disabled={trains.length === 0}
              onClick={() => download("data.xml", buildTrainsXML(trains, p.stationAbbr))}>
              Download data.xml
            </button>
            <input ref={fileRef} type="file" accept=".xml,application/xml,text/xml" className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void handleImport(f); }} />
          </div>
          <input className={inputClass} placeholder="Filter by number, type, station, track…" value={filter}
            onChange={(e) => setFilter(e.target.value)} />
          <p className="text-[11px] text-gray-500">
            {trains.length} trains
            {errors > 0 && <span className="text-red-600"> · {errors} errors</span>}
            {warnings > 0 && <span className="text-amber-700"> · {warnings} warnings</span>}
            {" · "}
            {p.base ? (
              <span title={p.base.dir}>base: {p.base.templates.length} consists, {p.base.physics.length} physics</span>
            ) : (
              <span className="text-amber-700" title={p.baseError ?? undefined}>base timetable not loaded</span>
            )}
          </p>
          {notice && (
            <p className="flex items-start justify-between gap-2 rounded bg-blue-50 px-2 py-1 text-[11px] text-blue-800">
              <span>{notice}</span>
              <button type="button" aria-label="Dismiss" onClick={() => setNotice(null)}>×</button>
            </p>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {trains.length === 0 ? (
            <div className="space-y-2 p-6 text-center text-sm text-gray-500">
              <p>No trains yet.</p>
              <p className="text-xs">
                Add a train or import an existing <span className="font-mono">trains/data.xml</span>. Spawn tracks and
                platforms come from the layout and Settings → Locations.
              </p>
            </div>
          ) : (
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-gray-50 text-left text-gray-500 shadow-[0_1px_0_#e5e7eb]">
                <tr>
                  <th className="w-5 py-1.5" />
                  <th className="py-1.5 pr-2 font-medium">Train</th>
                  <th className="py-1.5 pr-2 font-medium">Entry</th>
                  <th className="py-1.5 pr-2 font-medium">Track</th>
                  <th className="py-1.5 pr-2 font-medium">Days</th>
                  <th className="py-1.5 pr-3 text-right font-medium">Stops</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((t) => {
                  const st = byKey.get(t.key);
                  const active = t.key === selected;
                  const inSeries = !active && !!current?.series && t.series === current.series;
                  return (
                    <tr key={t.key} onClick={() => setSelected(t.key)} aria-selected={active}
                      className={`cursor-pointer border-b border-gray-100 ${active ? "bg-blue-50" : inSeries ? "bg-violet-50/70 hover:bg-violet-50" : "hover:bg-gray-50"} ${t.skip ? "text-gray-400" : "text-gray-700"}`}>
                      <td className="py-1.5 pl-2">
                        <span className={`block h-2 w-2 rounded-full ${st ? STATUS_DOT[st] : "bg-transparent"}`}
                          title={st ? `${st}s, see details` : undefined} />
                      </td>
                      <td className="max-w-0 truncate py-1.5 pr-2">
                        <span className="font-semibold">{t.trainId || "?"}</span>
                        {t.appendix && <span className="text-gray-400"> {t.appendix}</span>}
                        <span className="ml-1.5 text-gray-400">{t.type}</span>
                        {t.series && <span className="ml-1.5 text-violet-500" title="Part of a series">⟳</span>}
                      </td>
                      <td className="py-1.5 pr-2 font-mono tabular-nums">
                        {t.entry.day ? `+${t.entry.day} ` : ""}{t.entry.time.slice(0, 5)}
                      </td>
                      <td className="max-w-0 truncate py-1.5 pr-2 font-mono">{bareEntryTrack(t.entry.track) || "—"}</td>
                      <td className="py-1.5 pr-2 font-mono text-gray-500">{t.days}</td>
                      <td className="py-1.5 pr-3 text-right tabular-nums">{t.stops.filter((s) => s.platform).length}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Details */}
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
        {current ? (
          <div className="mx-auto max-w-4xl p-6">
            <TrainForm
              key={current.key}
              train={current}
              onChange={update}
              onDuplicate={() => add([{ ...cloneTrain(current, nextId(trains), 0, 0), series: undefined }])}
              onCounter={() => add([counterTrain(current, nextId(trains), refs)])}
              onRepeat={(c, e, s) => handleRepeat(current, c, e, s)}
              onDelete={() => handleDelete(current)}
              refs={refs}
              base={p.base}
              issues={issues.filter((i) => i.key === current.key)}
              stationAbbr={p.stationAbbr}
              places={places}
              series={series}
              similar={similar}
              groupEdit={groupEdit}
              setGroupEdit={setGroupEdit}
              onLink={() => setSeries(new Set([current.key, ...similar.map((x) => x.key)]), newKey())}
              onUnlink={() => {
                const rest = series.filter((x) => x.key !== current.key);
                setSeries(new Set([current.key, ...(rest.length === 1 ? [rest[0].key] : [])]), undefined);
              }}
              onSelect={setSelected}
            />
          </div>
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-gray-400">
            Select a train to edit it.
          </div>
        )}
      </div>
    </div>
  );
}
