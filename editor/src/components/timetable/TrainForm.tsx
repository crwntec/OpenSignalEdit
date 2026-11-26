import { useState } from "react";
import {
  DAY_LETTERS, DAY_NAMES, daysFromFlags, flagsFromDays,
  type TTPeriod, type TTrain,
} from "../../core/timetable/model";
import { isSorted, otherSide, sideLabel, sortStops, trainSide } from "../../core/timetable/route";
import { bareEntryTrack, type BaseInfo, type LayoutRefs, type Side, type TrainIssue } from "../../core/timetable/validate";
import SearchSelect from "./SearchSelect";
import StopsTable from "./StopsTable";
import {
  Field, Section, STATUS_DOT, buttonClass, dangerButton, iconBtn, inputClass, linkBtn, primaryButton,
} from "./ui";

interface Props {
  train: TTrain;
  onChange: (t: TTrain) => void;
  onDuplicate: () => void;
  onCounter: () => void;
  onRepeat: (count: number, everyMin: number, numberStep: number) => void;
  onDelete: () => void;
  refs: LayoutRefs;
  base: BaseInfo | null;
  issues: TrainIssue[];
  stationAbbr: string;
  places: string[]; // suggestions for Start_NX / End_NX / HeadedTowards
  series: TTrain[]; // members of this train's series (incl. itself), sorted by entry
  similar: TTrain[]; // other unlinked trains of the same line and direction
  groupEdit: boolean;
  setGroupEdit: (on: boolean) => void;
  onLink: () => void;
  onUnlink: () => void;
  onSelect: (key: string) => void;
}

const int = (v: string, fallback = 0) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? n : fallback;
};
const lines = (v: string) => v.split("\n").map((s) => s.trim()).filter(Boolean);

/** One entry per line; committed on blur so blank lines can be typed. */
function LinesInput({ value, onCommit, placeholder }: {
  value: string[]; onCommit: (v: string[]) => void; placeholder?: string;
}) {
  const [text, setText] = useState(value.join("\n"));
  return (
    <textarea rows={2} className={inputClass} value={text} placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => { const v = lines(text); setText(v.join("\n")); onCommit(v); }} />
  );
}

const DAY_PRESETS: [string, string][] = [
  ["Daily", "MTWTFSS"],
  ["Mon–Fri", "MTWTF--"],
  ["Sat+Sun", "-----SS"],
];

export default function TrainForm(p: Props) {
  const { train: t, onChange, refs, base } = p;
  const set = (patch: Partial<TTrain>) => onChange({ ...t, ...patch });
  const setEntry = (patch: Partial<TTrain["entry"]>) => set({ entry: { ...t.entry, ...patch } });
  const [repeat, setRepeat] = useState({ open: false, count: 4, every: 60, step: 2 });

  const flags = flagsFromDays(t.days);
  const dirPrefix = /^([LR])_/.exec(t.entry.track)?.[1] ?? "";
  const bareTrack = bareEntryTrack(t.entry.track);
  const spawnKnown = refs.spawnTracks.some((s) => s.name === bareTrack);
  const side = trainSide(t, refs);
  const sides = (["L", "R"] as const).filter((x) => refs.defaultSpawn[x]);

  /** Changes the spawn track; a change of side turns the stops round if they were in travel order. */
  const setSpawn = (name: string) => {
    const track = (dirPrefix ? `${dirPrefix}_` : "") + name;
    const next = refs.spawnTracks.find((s) => s.name === name)?.side;
    const stops = side && next && side !== next && isSorted(t.stops, refs, side)
      ? sortStops(t.stops, refs, next)
      : t.stops;
    set({ entry: { ...t.entry, track }, stops });
  };
  const setSide = (x: Side) => { const name = refs.defaultSpawn[x]; if (name) setSpawn(name); };

  const setPeriod = (i: number, patch: TTPeriod) =>
    set({ periods: t.periods.map((x, j) => (j === i ? { ...x, ...patch } : x)) });

  const extraTags = [
    ...Object.keys(t.extraAttrs).map((k) => `@${k}`),
    ...t.extraElements.map((e) => `<${e.tag}>`),
    ...t.rulesExtra.map(() => "<Rules/…>"),
    ...t.otherEntries.map(() => "<EP other layout>"),
    ...t.stops.filter((s) => s.raw).map(() => "<Stop with Through/Optional>"),
  ];
  const extraSummary = Object.entries(
    extraTags.reduce<Record<string, number>>((m, k) => ((m[k] = (m[k] ?? 0) + 1), m), {}),
  ).map(([k, n]) => (n > 1 ? `${k} ×${n}` : k));

  return (
    <div className="space-y-6">
      {/* Title + actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold text-gray-900">
            {t.type ? `${t.type} ` : ""}{t.trainId || "New train"}
            {t.appendix && <span className="ml-2 text-sm font-normal text-gray-400">{t.appendix}</span>}
          </h2>
          <p className="truncate text-xs text-gray-500">
            {t.origin || "?"} → {t.destination || "?"} · enters {t.entry.time.slice(0, 5)} at {bareTrack || "?"}
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" className={buttonClass} onClick={p.onDuplicate}>Duplicate</button>
          <button type="button" className={buttonClass} disabled={!side} onClick={p.onCounter}
            title="New train in the opposite direction: other side, stops reversed without times, origin and destination swapped">
            Counter train
          </button>
          <button type="button" className={buttonClass} onClick={() => setRepeat((r) => ({ ...r, open: !r.open }))}>
            Repeat…
          </button>
          <button type="button" className={dangerButton} onClick={p.onDelete}>Delete</button>
        </div>
      </div>

      {repeat.open && (
        <div className="flex flex-wrap items-end gap-3 rounded-md border border-blue-200 bg-blue-50/60 p-3">
          <Field label="Copies" className="w-20">
            <input type="number" min={1} max={200} className={inputClass} value={repeat.count}
              onChange={(e) => setRepeat((r) => ({ ...r, count: Math.max(1, int(e.target.value, 1)) }))} />
          </Field>
          <Field label="Every (min)" className="w-24">
            <input type="number" className={inputClass} value={repeat.every}
              onChange={(e) => setRepeat((r) => ({ ...r, every: int(e.target.value) }))} />
          </Field>
          <Field label="Train number +" hint="Added to the trailing number of the train number per copy" className="w-28">
            <input type="number" className={inputClass} value={repeat.step}
              onChange={(e) => setRepeat((r) => ({ ...r, step: int(e.target.value) }))} />
          </Field>
          <button type="button" className={primaryButton}
            onClick={() => { p.onRepeat(repeat.count, repeat.every, repeat.step); setRepeat((r) => ({ ...r, open: false })); }}>
            Create {repeat.count} {repeat.count === 1 ? "copy" : "copies"}
          </button>
          <span className="text-[11px] text-gray-500">
            Shifts entry and all stop times; days, stops and stock are copied. The copies form a series you can edit together.
          </span>
        </div>
      )}

      {p.series.length > 1 && (
        <div className={`space-y-1.5 rounded-md border p-3 text-xs ${p.groupEdit ? "border-violet-200 bg-violet-50/60" : "border-gray-200 bg-gray-50"}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 font-semibold text-gray-800">
              <input type="checkbox" checked={p.groupEdit} onChange={(e) => p.setGroupEdit(e.target.checked)} />
              Edit all {p.series.length} trains of this series
            </label>
            <button type="button" className={linkBtn} onClick={p.onUnlink}>Remove this train from the series</button>
          </div>
          <div className="flex flex-wrap gap-1">
            {p.series.map((x) => (
              <button key={x.key} type="button" onClick={() => p.onSelect(x.key)}
                className={`rounded px-1.5 py-0.5 font-mono ${x.key === t.key ? "bg-violet-600 text-white" : "bg-white text-gray-600 ring-1 ring-gray-200 hover:bg-gray-100"}`}>
                {x.trainId || "?"} {x.entry.time.slice(0, 5)}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-gray-500">
            {p.groupEdit
              ? "Changes apply to every train of the series. Times move by the same amount, so the trains stay the same interval apart; train numbers stay individual."
              : "Changes apply to this train only."}
          </p>
        </div>
      )}
      {p.series.length <= 1 && p.similar.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-600">
          <span>
            {p.similar.length} other {p.similar.length === 1 ? "train runs" : "trains run"} the same line and direction
            ({p.similar.slice(0, 6).map((x) => x.trainId || "?").join(", ")}{p.similar.length > 6 ? ", …" : ""}).
          </span>
          <button type="button" className={linkBtn} onClick={p.onLink}>Link as series</button>
        </div>
      )}

      {p.issues.length > 0 && (
        <ul className="space-y-1 rounded-md border border-gray-200 bg-gray-50 p-2 text-xs">
          {p.issues.map((i, n) => (
            <li key={n} className="flex items-start gap-2">
              <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[i.status]}`} />
              <span className={i.status === "error" ? "text-red-700" : "text-amber-800"}>{i.message}</span>
            </li>
          ))}
        </ul>
      )}

      <Section title="Train">
        <div className="grid grid-cols-6 gap-3">
          <Field label="Train number" hint="TrainID" className="col-span-2">
            <input className={inputClass} value={t.trainId} onChange={(e) => set({ trainId: e.target.value })} />
          </Field>
          <Field label="Type" hint="Type, e.g. ICE, RE, GC" className="col-span-2">
            <input className={inputClass} value={t.type} onChange={(e) => set({ type: e.target.value })} />
          </Field>
          <Field label="Appendix" hint="Appendix: tells variants with the same train number apart">
            <input className={inputClass} value={t.appendix} onChange={(e) => set({ appendix: e.target.value })} />
          </Field>
          <Field label="ID" hint="ID: unique database id">
            <input type="number" min={0} className={inputClass} value={t.id}
              onChange={(e) => set({ id: Math.max(0, int(e.target.value)) })} />
          </Field>
          <Field label="Origin" className="col-span-3">
            <input className={inputClass} value={t.origin} onChange={(e) => set({ origin: e.target.value })} />
          </Field>
          <Field label="Destination" className="col-span-3">
            <input className={inputClass} value={t.destination} onChange={(e) => set({ destination: e.target.value })} />
          </Field>
        </div>
      </Section>

      <Section title="Rolling stock">
        <div className="grid grid-cols-6 gap-3">
          <Field label="Consist template" hint="Template: consisttemplates/data.xml" className="col-span-3">
            {base ? (
              <SearchSelect value={t.template} onChange={(template) => set({ template })} placeholder="Search by name or id…"
                options={base.templates.map((x) => ({ value: x.id, label: x.description }))} />
            ) : (
              <input type="number" className={inputClass} value={t.template} onChange={(e) => set({ template: int(e.target.value) })} />
            )}
          </Field>
          <Field label="Physics" hint="Phys: physics/<id>.xml" className="col-span-2">
            {base ? (
              <SearchSelect value={t.phys} onChange={(phys) => set({ phys })} placeholder="Search…"
                options={base.physics.map((x) => ({ value: x.id, label: x.name }))} />
            ) : (
              <input type="number" className={inputClass} value={t.phys} onChange={(e) => set({ phys: int(e.target.value) })} />
            )}
          </Field>
          <Field label="Max speed" hint="MaxSpeed in km/h, optional. Empty: the slowest vehicle of the consist sets the limit (most Würzburg trains leave it out).">
            <input type="number" min={0} className={inputClass} placeholder="by vehicles" value={t.maxSpeed ?? ""}
              onChange={(e) => set({ maxSpeed: e.target.value === "" ? undefined : Math.max(0, int(e.target.value)) })} />
          </Field>
        </div>
      </Section>

      <Section title={`Entry (${p.stationAbbr || "no station abbreviation"})`}>
        {sides.length === 2 && (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-gray-500">Enters from</span>
            <div className="inline-flex overflow-hidden rounded-md border border-gray-200" role="group">
              {sides.map((x) => (
                <button key={x} type="button" aria-pressed={side === x} onClick={() => setSide(x)}
                  className={`px-3 py-1 font-semibold ${side === x ? "bg-blue-600 text-white" : "bg-white text-gray-600 hover:bg-gray-50"}`}>
                  {x === "L" ? `${sideLabel(refs, x)} (left) →` : `← ${sideLabel(refs, x)} (right)`}
                </button>
              ))}
            </div>
            {side && <span className="text-gray-400">runs towards {sideLabel(refs, otherSide(side))}</span>}
          </div>
        )}
        <div className="grid grid-cols-6 gap-3">
          <Field label="Spawn track" hint="EP@Track" className="col-span-2">
            <select className={`${inputClass} ${spawnKnown ? "" : "border-red-300"}`} value={bareTrack}
              onChange={(e) => setSpawn(e.target.value)}>
              {!spawnKnown && <option value={bareTrack}>{bareTrack || "— choose —"}{bareTrack ? " (missing)" : ""}</option>}
              {(["L", "R", undefined] as const).map((x) => {
                const list = refs.spawnTracks.filter((s) => s.side === x);
                if (!list.length) return null;
                return (
                  <optgroup key={x ?? "-"} label={x ? `From ${sideLabel(refs, x)} (${x === "L" ? "left" : "right"})` : "Not on the panel"}>
                    {list.map((s) => (
                      <option key={s.name} value={s.name}>
                        {s.name}{x && s.name === refs.defaultSpawn[x] ? " (entry track)" : ""}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
          </Field>
          <Field label="Direction" hint="L_/R_ prefix on EP@Track forces the spawn direction">
            <select className={inputClass} value={dirPrefix}
              onChange={(e) => setEntry({ track: (e.target.value ? `${e.target.value}_` : "") + bareTrack })}>
              <option value="">track default</option>
              <option value="L">Left</option>
              <option value="R">Right</option>
            </select>
          </Field>
          <Field label="Time" hint="EP@Time; also used as SortingTime">
            <input type="time" step={1} className={inputClass} value={t.entry.time}
              onChange={(e) => setEntry({ time: e.target.value })} />
          </Field>
          <Field label="Day offset" hint="EP@Day">
            <input type="number" className={inputClass} value={t.entry.day}
              onChange={(e) => setEntry({ day: int(e.target.value) })} />
          </Field>
          <Field label="Steering" hint="EP@steering: steering ID used on entry">
            <input className={inputClass} value={t.entry.steering} onChange={(e) => setEntry({ steering: e.target.value })} />
          </Field>
        </div>
        <datalist id="tt-places">{p.places.map((x) => <option key={x} value={x} />)}</datalist>
        <div className="grid grid-cols-6 gap-3">
          <Field label="Start NX" hint="Start_NX: Ril100 code of the station the train starts at, usually outside the layout (e.g. EMST). If it equals the first stop's station, the game treats the train as starting there." className="col-span-2">
            <input className={inputClass} list="tt-places" value={t.startNX} onChange={(e) => set({ startNX: e.target.value })} />
          </Field>
          <Field label="End NX" hint="End_NX: Ril100 code of the station the train ends at, may be outside the layout (e.g. HO). Used as the destination in radio messages." className="col-span-2">
            <input className={inputClass} list="tt-places" value={t.endNX} onChange={(e) => set({ endNX: e.target.value })} />
          </Field>
          <Field label="Headed towards" hint="HeadedTowards: compared with the exit track's headed-towards values" className="col-span-2">
            <input className={inputClass} list="tt-places" value={t.headedTowards} onChange={(e) => set({ headedTowards: e.target.value })} />
          </Field>
        </div>
      </Section>

      <Section title="Stops">
        <StopsTable stops={t.stops} onChange={(stops) => set({ stops })} refs={refs} side={side} />
      </Section>

      <Section
        title="Runs on"
        aside={
          <div className="flex gap-2">
            {DAY_PRESETS.map(([label, days]) => (
              <button key={label} type="button" className={linkBtn} onClick={() => set({ days })}>{label}</button>
            ))}
          </div>
        }
      >
        <div className="flex gap-1" role="group" aria-label="Running days">
          {DAY_LETTERS.map((_, i) => (
            <button
              key={i}
              type="button"
              aria-pressed={flags[i]}
              title={DAY_NAMES[i]}
              onClick={() => set({ days: daysFromFlags(flags.map((f, j) => (j === i ? !f : f))) })}
              className={`h-8 w-10 rounded-md text-xs font-semibold transition-colors ${
                flags[i] ? "bg-blue-600 text-white hover:bg-blue-500" : "border border-gray-200 bg-white text-gray-400 hover:bg-gray-50"
              }`}
            >
              {DAY_NAMES[i].slice(0, 2)}
            </button>
          ))}
          <span className="ml-2 self-center font-mono text-xs text-gray-400">{t.days}</span>
        </div>
        <div className="space-y-1.5">
          {t.periods.length === 0 && (
            <p className="text-xs text-amber-800">
              No running period: the game runs this train only on the dates listed in DaysRunning.
            </p>
          )}
          {t.periods.map((per, i) => (
            <div key={i} className="flex items-center gap-2 text-xs text-gray-500">
              <span className="w-16">{i === 0 ? "Period" : ""}</span>
              <input type="date" className={`${inputClass} w-36`} value={per.start?.slice(0, 10) ?? ""}
                onChange={(e) => setPeriod(i, { start: e.target.value ? `${e.target.value}T00:00:00` : undefined })} />
              <span>to</span>
              <input type="date" className={`${inputClass} w-36`} value={per.end?.slice(0, 10) ?? ""}
                onChange={(e) => setPeriod(i, { end: e.target.value ? `${e.target.value}T23:59:59` : undefined })} />
              {!per.start && !per.end && <span className="text-gray-400">unlimited</span>}
              {t.periods.length > 1 && (
                <button type="button" className={`${iconBtn} hover:text-red-600`} aria-label="Remove period"
                  onClick={() => set({ periods: t.periods.filter((_, j) => j !== i) })}>×</button>
              )}
            </div>
          ))}
          <button type="button" className={linkBtn} onClick={() => set({ periods: [...t.periods, {}] })}>+ Period</button>
        </div>
      </Section>

      <Section title="Operation">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Remarks" hint="Remarks: instructions shown with the train">
            <textarea rows={3} className={inputClass} value={t.remarks} onChange={(e) => set({ remarks: e.target.value })} />
          </Field>
          <Field label="Entry remarks" hint="EP@remarks: replaces the remarks for this layout">
            <textarea rows={3} className={inputClass} value={t.entry.remarks} onChange={(e) => setEntry({ remarks: e.target.value })} />
          </Field>
          <Field label="Activity codes" hint="Code, one per line">
            <LinesInput key={t.key} value={t.codes} onCommit={(codes) => set({ codes })}
              placeholder={base?.activityCodes.slice(0, 3).join("\n")} />
          </Field>
          <Field label="Inactivity codes" hint="InactivityCode, one per line">
            <LinesInput key={t.key} value={t.inactivityCodes} onCommit={(inactivityCodes) => set({ inactivityCodes })} />
          </Field>
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-gray-700">
          {([
            ["exemptFromDelays", "Exempt from delays"],
            ["canLeaveEarly", "Can leave early"],
            ["fac", "Optional extra train (Fac)"],
            ["skip", "Skip (disabled)"],
          ] as const).map(([k, label]) => (
            <label key={k} className="flex items-center gap-1.5">
              <input type="checkbox" checked={t[k]} onChange={(e) => set({ [k]: e.target.checked } as Partial<TTrain>)} />
              {label}
            </label>
          ))}
        </div>
      </Section>

      {extraSummary.length > 0 && (
        <Section title="Kept from import">
          <p className="text-xs text-gray-500">
            Not editable here, written back unchanged: <span className="font-mono">{extraSummary.join(", ")}</span>
          </p>
          <button type="button" className={linkBtn}
            onClick={() => set({ extraAttrs: {}, extraElements: [], rulesExtra: [], otherEntries: [],
              stops: t.stops.map((s) => ({ ...s, raw: undefined })) })}>
            Drop these
          </button>
        </Section>
      )}
    </div>
  );
}
