// Layout references for the timetable editor and the checks the game would otherwise
// fail on at load time (Schedule.AddItemsFromXMLTimetable, ParseRawPlatformData).
import type { Infra, Panel, PlatformLocation } from "../../types";
import type { RouteResult } from "../graph/graph";
import { buildSegmentMap, segmentsOf } from "../files/locations";
import { parseTime, trainLabel, type TTrain } from "./model";

/** Panel side a spawn track sits on: "L" = trains enter from the left and run rightwards. */
export type Side = "L" | "R";

export type SpawnTrack = {
  name: string;
  neighbour?: string;
  direction?: "Left" | "Right";
  side?: Side; // undefined when the track has no tiles on the panel
  y?: number;
};

export type LayoutRefs = {
  spawnTracks: SpawnTrack[];
  allTracks: Set<string>;
  /** Location name -> public platform numbers (Stop@Platform). */
  platforms: Map<string, string[]>;
  /** Location name -> mean panel x of its platform tracks (or its index in Settings → Locations
   *  when not all are placed), for ordering stops by direction. */
  stationX: Map<string, number>;
  /** Spawn track a new train entering from that side gets (right-hand running: the lower
   *  track on the left, the upper track on the right). */
  defaultSpawn: Partial<Record<Side, string>>;
};

const natural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

export function layoutRefs(panel: Panel, infra: Infra, locations: PlatformLocation[]): LayoutRefs {
  const map = buildSegmentMap(panel, infra);
  const spawnTracks: (SpawnTrack & { x?: number })[] = [];
  const allTracks = new Set<string>();
  const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined);
  for (const [key, t] of Object.entries(infra.tracks)) {
    for (const seg of segmentsOf(map, infra, key)) {
      allTracks.add(seg.name);
      if (t.type.startsWith("SpawnPoint"))
        spawnTracks.push({
          name: seg.name, neighbour: t.neighbour, direction: t.spawnDirection,
          x: mean(seg.tiles.map((c) => c.x)), y: mean(seg.tiles.map((c) => c.y)),
        });
    }
  }
  spawnTracks.sort((a, b) => natural(a.name, b.name));

  // Sides: split at the middle between the outermost spawn tracks (or the panel middle).
  const xs = spawnTracks.flatMap((s) => (s.x === undefined ? [] : [s.x]));
  const mid = xs.length >= 2 && Math.min(...xs) !== Math.max(...xs)
    ? (Math.min(...xs) + Math.max(...xs)) / 2
    : panel.width / 2;
  for (const s of spawnTracks) if (s.x !== undefined) s.side = s.x < mid ? "L" : "R";

  const defaultSpawn: LayoutRefs["defaultSpawn"] = {};
  for (const side of ["L", "R"] as const) {
    const list = spawnTracks.filter((s) => s.side === side);
    list.sort((a, b) => (side === "L" ? (b.y ?? 0) - (a.y ?? 0) : (a.y ?? 0) - (b.y ?? 0)));
    if (list[0]) defaultSpawn[side] = list[0].name;
  }

  const platforms = new Map<string, string[]>();
  const stationX = new Map<string, number>();
  for (const loc of locations) {
    const set = new Set<string>();
    const tx: number[] = [];
    for (const p of loc.platforms)
      for (const t of p.tracks) {
        if (t.public) set.add(t.public);
        const seg = segmentsOf(map, infra, t.track)[t.segment];
        for (const c of seg?.tiles ?? []) tx.push(c.x);
      }
    platforms.set(loc.name, [...set].sort(natural));
    const x = mean(tx);
    if (x !== undefined) stationX.set(loc.name, x);
  }
  // Locations whose platforms are not drawn on the panel have no position: then the order
  // of Settings → Locations counts as left to right for all of them.
  if (stationX.size < locations.length) {
    stationX.clear();
    locations.forEach((l, i) => stationX.set(l.name, i));
  }
  return {
    spawnTracks: spawnTracks.map((s) => { const out: SpawnTrack = { ...s }; delete (out as { x?: number }).x; return out; }),
    allTracks, platforms, stationX, defaultSpawn,
  };
}

export type BaseInfo = {
  dir: string;
  templates: { id: number; description: string }[];
  physics: { id: number; name: string }[];
  activityCodes: string[];
};

export type TrainIssue = RouteResult & { key: string };

/** Strips the L_/R_ direction override the game accepts on EP@Track. */
export const bareEntryTrack = (track: string) => track.replace(/^[LR]_/, "");

export function validateTimetable(
  trains: TTrain[],
  refs: LayoutRefs,
  stationAbbr: string,
  base: BaseInfo | null,
): TrainIssue[] {
  const out: TrainIssue[] = [];
  const spawn = new Set(refs.spawnTracks.map((s) => s.name));
  const ids = new Map<number, number>();
  trains.forEach((t) => ids.set(t.id, (ids.get(t.id) ?? 0) + 1));
  const templates = base ? new Set(base.templates.map((x) => x.id)) : null;
  const physics = base ? new Set(base.physics.map((x) => x.id)) : null;

  if (!stationAbbr.trim() && trains.length)
    out.push({ key: "", subject: "timetable", status: "error",
      message: "Settings: station abbreviation is empty; EP@Layout must equal StationABBR." });

  for (const t of trains) {
    const subject = `train ${trainLabel(t)}`;
    const add = (status: TrainIssue["status"], message: string) =>
      out.push({ key: t.key, subject, status, message });

    if (!t.trainId.trim()) add("error", "Train number is empty.");
    if (/[\r\n]/.test(t.trainId)) add("error", "Train number contains a line break.");
    if (!Number.isInteger(t.id) || t.id < 0) add("error", "ID must be a non-negative integer.");
    else if ((ids.get(t.id) ?? 0) > 1) add("error", `ID ${t.id} is used by more than one train.`);

    // Entry point
    const track = bareEntryTrack(t.entry.track.trim());
    if (!track) add("error", "No entry track: the train never appears.");
    else if (t.entry.track.trim().toUpperCase() !== "ORDER") {
      if (refs.allTracks.has(track) && !spawn.has(track))
        add("error", `Entry track "${track}" is not a spawn track; the game aborts loading the timetable.`);
      else if (!spawn.has(track))
        add("error", `Entry track "${track}" does not exist in the layout; the train is silently dropped.`);
    }
    if (parseTime(t.entry.time) === null) add("error", `Entry time "${t.entry.time}" is not HH:mm[:ss].`);

    // Running days / periods
    if (!/^[A-Z-]{7}$/.test(t.days)) add("error", `Running days "${t.days}" must be 7 characters.`);
    else if (t.days === "-------") add("warning", "Runs on no weekday.");
    if (t.periods.length === 0 && !t.rulesExtra.some((x) => x.startsWith("<DaysRunning")))
      add("warning", "No running period and no DaysRunning dates: the train never runs.");
    for (const p of t.periods)
      if (p.start && p.end && p.start > p.end) add("warning", "A running period ends before it starts.");

    if (templates && !templates.has(t.template))
      add("warning", `Consist template ${t.template} is not in the base timetable.`);
    if (physics && !physics.has(t.phys))
      add("warning", `Physics ${t.phys} is not in the base timetable.`);

    // Stops (RawPlatformDataString is comma separated, times are HH:mm)
    let last = -1;
    const entry = parseTime(t.entry.time) ?? 0;
    t.stops.forEach((s, i) => {
      const where = `stop ${i + 1} (${s.station || "?"})`;
      if (!s.station.trim()) add("error", `${where}: station is empty.`);
      if (/,/.test(s.station + (s.platform ?? "") + (s.friendlyName ?? "")))
        add("error", `${where}: commas are not allowed (the game splits stop data on ',').`);
      const known = refs.platforms.get(s.station.trim());
      if (s.platform) {
        if (!known) add("warning", `${where}: "${s.station}" is not a location of this layout; the stop is ignored.`);
        else if (!known.includes(s.platform.trim()))
          add("warning", `${where}: platform "${s.platform}" is not a public track number of ${s.station} (${known.join(", ") || "none"}).`);
      }
      for (const [label, v] of [["arrival", s.arrive], ["departure", s.depart]] as const) {
        if (v && parseTime(v) === null) add("error", `${where}: ${label} "${v}" is not HH:mm.`);
      }
      const arr = parseTime(s.arrive), dep = parseTime(s.depart);
      if (arr !== null && dep !== null && dep < arr && arr - dep < 12 * 3600)
        add("warning", `${where}: departure is before arrival.`);
      // Times relative to the entry time, so trains running past midnight still compare correctly
      const rel = (v: number) => (v - entry + 86400 + 3600) % 86400;
      for (const v of [arr, dep]) {
        if (v === null) continue;
        if (rel(v) < last) add("warning", `${where}: time is earlier than the previous stop.`);
        last = Math.max(last, rel(v));
      }
    });
  }
  return out;
}
