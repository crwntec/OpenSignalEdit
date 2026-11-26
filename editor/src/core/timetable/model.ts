// Timetable model for UNIVERSAL/trains/data.xml (root <ArrayOfTTrain>).
// Field meanings were traced in Signalling.decompiled.cs (TTrain, TStop, TEntryPoint,
// TScheduleRules, Schedule.AddItemsFromXMLTimetable, TimeTableItem.ParseRawPlatformData).

/** One <Stop>. Only HH:mm of the times is used by the game (RawPlatformDataString). */
export type TTStop = {
  station: string; // Stop@Station = platforms.xml Location@name
  platform?: string; // Stop@Platform = platforms.xml Track@public of that location
  friendlyName?: string; // Stop@FriendlyName shown in the game; undefined = same as platform, "" = none
  arrive?: string; // "HH:mm"
  depart?: string; // "HH:mm"
  cta?: number; // Stop@CTA, default 0
  raw?: string; // imported stop with child elements the editor does not model; written verbatim, edits drop it
};

/** One <Period>; empty start/end = open-ended. */
export type TTPeriod = { start?: string; end?: string }; // "YYYY-MM-DD"

export type TTEntry = {
  track: string; // EP@Track: spawn track name, optionally "L_"/"R_" prefixed
  time: string; // "HH:mm:ss"
  day: number; // EP@Day
  steering: string; // EP@steering
  remarks: string; // EP@remarks (overrides train remarks for this layout)
};

export type TTrain = {
  key: string; // editor-only identity, not exported
  series?: string; // editor-only: trains made by "Repeat" share it and can be edited together
  id: number; // TTrain@ID (database id, unique)
  trainId: string; // TTrain@TrainID (train number)
  appendix: string; // TTrain@Appendix
  type: string; // TTrain@Type
  template: number; // TTrain@Template (consist template id)
  phys: number; // TTrain@Phys (physics id)
  origin: string;
  destination: string;
  startNX: string;
  endNX: string;
  headedTowards: string;
  days: string; // <Running Days="MTWTFSS"/>, '-' = not running, index 0 = Monday
  periods: TTPeriod[]; // <PeriodsRunning>; empty = runs only on dates listed in <DaysRunning>
  entry: TTEntry; // EP for this layout
  stops: TTStop[];
  maxSpeed?: number;
  remarks: string; // <Remarks>
  codes: string[]; // <Code>
  inactivityCodes: string[]; // <InactivityCode>
  exemptFromDelays: boolean;
  canLeaveEarly: boolean;
  skip: boolean;
  fac: boolean;
  // Everything the editor does not model, kept verbatim so imported trains round-trip.
  extraAttrs: Record<string, string>;
  extraElements: { tag: string; xml: string }[];
  rulesExtra: string[]; // raw children of <Rules> besides PeriodsRunning/Running
  otherEntries: string[]; // raw <EP> elements for other layouts
};

export const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"] as const;
export const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

export const newKey = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

/** Writes the canonical Days string from a 7-flag array. */
export const daysFromFlags = (flags: boolean[]) =>
  DAY_LETTERS.map((l, i) => (flags[i] ? l : "-")).join("");
export const flagsFromDays = (days: string) =>
  Array.from({ length: 7 }, (_, i) => (days[i] ?? "-") !== "-");

/* ----------------------------- time helpers ----------------------------- */

const TIME_RE = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/;

/** Seconds since midnight, or null if not a valid time. */
export function parseTime(s: string | undefined): number | null {
  if (!s) return null;
  const m = TIME_RE.exec(s.trim());
  if (!m) return null;
  const h = +m[1], mi = +m[2], se = m[3] ? +m[3] : 0;
  if (h > 23 || mi > 59 || se > 59) return null;
  return h * 3600 + mi * 60 + se;
}

const pad = (n: number) => String(n).padStart(2, "0");
export function formatTime(sec: number, withSeconds = false): string {
  const s = ((Math.round(sec) % 86400) + 86400) % 86400;
  const base = `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}`;
  return withSeconds ? `${base}:${pad(s % 60)}` : base;
}

/** Shifts an optional "HH:mm[:ss]" string by minutes; keeps the original precision. */
export function shiftTime(s: string | undefined, minutes: number): string | undefined {
  const t = parseTime(s);
  if (t === null) return s;
  return formatTime(t + minutes * 60, (s ?? "").split(":").length === 3);
}

/* ----------------------------- constructors ----------------------------- */

export function nextId(trains: TTrain[]): number {
  return trains.reduce((m, t) => Math.max(m, t.id), 0) + 1;
}

export function newTrain(trains: TTrain[], spawnTrack = ""): TTrain {
  return {
    key: newKey(),
    id: nextId(trains),
    trainId: "",
    appendix: "",
    type: "",
    template: 0,
    phys: 16,
    origin: "",
    destination: "",
    startNX: "",
    endNX: "",
    headedTowards: "",
    days: "MTWTFSS",
    periods: [{}],
    entry: { track: spawnTrack, time: "06:00:00", day: 0, steering: "", remarks: "" },
    stops: [],
    remarks: "",
    codes: [],
    inactivityCodes: [],
    exemptFromDelays: false,
    canLeaveEarly: false,
    skip: false,
    fac: false,
    extraAttrs: {},
    extraElements: [],
    rulesExtra: [],
    otherEntries: [],
  };
}

/** Increments the trailing number of a train number ("RE 4711" + 2 -> "RE 4713"). */
export function bumpTrainId(trainId: string, step: number): string {
  const m = /^(.*?)(\d+)(\D*)$/.exec(trainId);
  if (!m) return trainId;
  const n = String(Math.max(0, Number(m[2]) + step)).padStart(m[2].length, "0");
  return m[1] + n + m[3];
}

/** Copy shifted in time by `minutes`, with a fresh key and ID. */
export function cloneTrain(
  t: TTrain,
  id: number,
  minutes: number,
  trainIdStep: number,
): TTrain {
  return {
    ...structuredClone(t),
    key: newKey(),
    id,
    trainId: bumpTrainId(t.trainId, trainIdStep),
    entry: { ...t.entry, time: shiftTime(t.entry.time, minutes) ?? t.entry.time },
    stops: t.stops.map((s) => ({
      ...s,
      arrive: shiftTime(s.arrive, minutes),
      depart: shiftTime(s.depart, minutes),
      raw: minutes ? undefined : s.raw, // raw stops carry their own times
    })),
  };
}

/** Fills fields missing from older saves. */
export function normalizeTrain(raw: Partial<TTrain>, fallbackId: number): TTrain {
  const base = newTrain([]);
  return {
    ...base,
    ...raw,
    key: raw.key || newKey(),
    id: typeof raw.id === "number" ? raw.id : fallbackId,
    entry: { ...base.entry, ...(raw.entry ?? {}) },
    periods: raw.periods ?? [{}],
    stops: raw.stops ?? [],
    codes: raw.codes ?? [],
    inactivityCodes: raw.inactivityCodes ?? [],
    extraAttrs: raw.extraAttrs ?? {},
    extraElements: raw.extraElements ?? [],
    rulesExtra: raw.rulesExtra ?? [],
    otherEntries: raw.otherEntries ?? [],
  };
}

export const entrySeconds = (t: TTrain) => parseTime(t.entry.time) ?? 0;
export const trainLabel = (t: TTrain) =>
  `${t.trainId || "?"}${t.appendix ? ` (${t.appendix})` : ""}`;
