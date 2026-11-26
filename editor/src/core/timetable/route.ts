// Direction-aware helpers for building train routes, and the series created by "Repeat".
import { bumpTrainId, newKey, parseTime, shiftTime, type TTStop, type TTrain } from "./model";
import { bareEntryTrack, type LayoutRefs, type Side } from "./validate";

export const otherSide = (s: Side): Side => (s === "L" ? "R" : "L");

/** Side of the layout a train enters from, taken from its spawn track. */
export function trainSide(t: TTrain, refs: LayoutRefs): Side | undefined {
  const name = bareEntryTrack(t.entry.track);
  return refs.spawnTracks.find((s) => s.name === name)?.side;
}

/** Neighbour name(s) on one side, for labels such as "from SUDMUEHLE". */
export function sideLabel(refs: LayoutRefs, side: Side): string {
  const names = [...new Set(refs.spawnTracks.filter((s) => s.side === side).map((s) => s.neighbour).filter(Boolean))];
  return names.join("/") || (side === "L" ? "left" : "right");
}

/** Layout stations in the order a train entering from `side` passes them. */
export function stationsInOrder(refs: LayoutRefs, side: Side): string[] {
  const list = [...refs.stationX.entries()].sort((a, b) => a[1] - b[1]).map(([n]) => n);
  return side === "L" ? list : list.reverse();
}

/**
 * Puts the stops at layout stations into travel order. Stops at places outside the layout
 * keep their slots, so information-only stops before and after the area stay where they are.
 */
export function sortStops(stops: TTStop[], refs: LayoutRefs, side: Side): TTStop[] {
  const pos = (s: TTStop) => refs.stationX.get(s.station.trim());
  const slots = stops.flatMap((s, i) => (pos(s) === undefined ? [] : [i]));
  const known = slots.map((i) => stops[i]).sort((a, b) => (pos(a)! - pos(b)!) * (side === "L" ? 1 : -1));
  const out = stops.slice();
  slots.forEach((slot, k) => (out[slot] = known[k]));
  return out;
}

export const isSorted = (stops: TTStop[], refs: LayoutRefs, side: Side) =>
  sortStops(stops, refs, side).every((s, i) => s === stops[i]);

/** The next layout station in travel direction that has no stop yet. */
export function nextStation(stops: TTStop[], refs: LayoutRefs, side: Side | undefined): string | undefined {
  const order = side ? stationsInOrder(refs, side) : [...refs.platforms.keys()];
  const used = new Set(stops.map((s) => s.station.trim()));
  const last = [...stops].reverse().find((s) => order.includes(s.station.trim()));
  const from = last ? order.indexOf(last.station.trim()) + 1 : 0;
  return order.slice(from).find((s) => !used.has(s)) ?? order.find((s) => !used.has(s));
}

/** Stop at a station, with the platform the reference train used there or the first one. */
export function stopAt(station: string, refs: LayoutRefs, like?: TTStop[]): TTStop {
  const prev = like?.find((s) => s.station === station);
  return { station, platform: prev?.platform ?? refs.platforms.get(station)?.[0] };
}

/** Train running the opposite way: other side's default spawn, stops reversed without times. */
export function counterTrain(t: TTrain, id: number, refs: LayoutRefs): TTrain {
  const side = trainSide(t, refs);
  const track = side ? refs.defaultSpawn[otherSide(side)] ?? "" : t.entry.track;
  return {
    ...structuredClone(t),
    key: newKey(),
    id,
    series: undefined,
    trainId: bumpTrainId(t.trainId, 1),
    origin: t.destination,
    destination: t.origin,
    startNX: t.endNX,
    endNX: t.startNX,
    headedTowards: "",
    entry: { ...t.entry, track },
    stops: [...t.stops].reverse().map((s) => ({ ...s, arrive: undefined, depart: undefined, raw: undefined })),
  };
}

/* ------------------------------- series -------------------------------- */

/** Members of the train's series, sorted by entry time; just the train itself if it has none. */
export function seriesOf(t: TTrain, trains: TTrain[]): TTrain[] {
  if (!t.series) return [t];
  return trains.filter((x) => x.series === t.series);
}

/** Same line and direction: what a series is made of, used to link trains created before series existed. */
export const lineSignature = (t: TTrain) =>
  JSON.stringify([t.type, bareEntryTrack(t.entry.track), t.origin, t.destination, t.startNX, t.endNX,
    t.stops.map((s) => [s.station, s.platform])]);

const minutesOf = (time: string) => (parseTime(time) ?? 0) / 60;

/**
 * Applies an edit of one series member to the others. Every other member becomes a copy of
 * the edited train, shifted by the time it ran apart from it before the edit, and keeps its
 * own identity and train number.
 */
export function applyToSeries(before: TTrain, after: TTrain, trains: TTrain[]): TTrain[] {
  if (!after.series) return trains.map((x) => (x.key === after.key ? after : x));
  const base = minutesOf(before.entry.time) + before.entry.day * 1440;
  return trains.map((x) => {
    if (x.key === after.key) return after;
    if (x.series !== after.series) return x;
    const offset = minutesOf(x.entry.time) + x.entry.day * 1440 - base;
    const total = minutesOf(after.entry.time) + after.entry.day * 1440 + offset;
    return {
      ...structuredClone(after),
      key: x.key,
      id: x.id,
      trainId: x.trainId,
      entry: {
        ...after.entry,
        time: shiftTime(after.entry.time, offset) ?? after.entry.time,
        day: Math.floor(total / 1440),
      },
      stops: after.stops.map((s) => ({
        ...s,
        arrive: shiftTime(s.arrive, offset),
        depart: shiftTime(s.depart, offset),
        raw: offset ? undefined : s.raw,
      })),
    };
  });
}
