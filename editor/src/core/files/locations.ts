import type { Infra, Panel, PlatformLocation, PlatformTrack, StopMarker } from "../../types";
import { analyzeLayout } from "../graph/graph";

const DECL = '<?xml version="1.0" encoding="utf-8"?>\n';

/* ----------------------------- segments ----------------------------- */

export type SegInfo = { name: string; tiles: { x: number; y: number }[] };
export type SegmentMap = Map<string, SegInfo[]>; // track key -> segments sorted by name

export function buildSegmentMap(panel: Panel, infra: Infra): SegmentMap {
  const { segments, names } = analyzeLayout(panel, infra);
  const map: SegmentMap = new Map();
  segments.forEach((s, i) => {
    const list = map.get(s.trackKey) ?? [];
    list.push({ name: names[i], tiles: s.tiles });
    map.set(s.trackKey, list);
  });
  for (const list of map.values())
    list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return map;
}

/** Same fallback the infrastructure export uses: a track without segments exports under its own name. */
export function segmentsOf(map: SegmentMap, infra: Infra, track: string): SegInfo[] {
  const found = map.get(track);
  if (found) return found;
  const t = infra.tracks[track];
  return t ? [{ name: t.name, tiles: [] }] : [];
}
/* ----------------------------- assignment ----------------------------- */

export type SegRef = { track: string; segment: number; name: string };
const refKey = (r: { track: string; segment: number }) => `${r.track}#${r.segment}`;

/** Segments that have at least one tile in the given cells. */
export function segmentsAt(map: SegmentMap, cells: { x: number; y: number }[]): SegRef[] {
  const want = new Set(cells.map((c) => `${c.x},${c.y}`));
  const out: SegRef[] = [];
  for (const [track, segs] of map)
    segs.forEach((s, segment) => {
      if (s.tiles.some((t) => want.has(`${t.x},${t.y}`))) out.push({ track, segment, name: s.name });
    });
  return out.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

export function findAssignment(
  locations: PlatformLocation[], ref: { track: string; segment: number },
): { li: number; pi: number } | null {
  for (let li = 0; li < locations.length; li++)
    for (let pi = 0; pi < locations[li].platforms.length; pi++)
      if (locations[li].platforms[pi].tracks.some((t) => refKey(t) === refKey(ref))) return { li, pi };
  return null;
}

function stripRefs(locations: PlatformLocation[], refs: SegRef[], carried?: Map<string, PlatformTrack>) {
  const drop = new Set(refs.map(refKey));
  return locations.map((l) => ({
    ...l,
    platforms: l.platforms.map((p) => ({
      ...p,
      tracks: p.tracks.filter((t) => {
        const k = refKey(t);
        if (!drop.has(k)) return true;
        carried?.set(k, t);
        return false;
      }),
    })),
  }));
}

export function unassignSegments(locations: PlatformLocation[], refs: SegRef[]): PlatformLocation[] {
  return stripRefs(locations, refs);
}

/** Moves the segments into platform [li][pi]. Segments already assigned elsewhere keep their settings. */
export function assignSegments(
  locations: PlatformLocation[], refs: SegRef[], li: number, pi: number,
): PlatformLocation[] {
  const carried = new Map<string, PlatformTrack>();
  const next = stripRefs(locations, refs, carried);
  const added = refs.map(
    (r): PlatformTrack =>
      carried.get(refKey(r)) ?? {
        track: r.track,
        segment: r.segment,
        public: /\d+/.exec(r.name)?.[0].replace(/^0+(?=\d)/, "") ?? "",
        preferredStop: "M",
        distanceFromSignalLeft: 0,
        distanceFromSignalRight: 0,
        markers: [],
      },
  );
  const target = next[li].platforms[pi];
  next[li].platforms[pi] = { ...target, tracks: [...target.tracks, ...added] };
  return next;
}

/* ----------------------------- helpers ----------------------------- */

export const ascii = (s: string) =>
  s.replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue")
    .replace(/Ä/g, "Ae").replace(/Ö/g, "Oe").replace(/Ü/g, "Ue").replace(/ß/g, "ss");

/** Values copied from the Würzburg sample, not derived from geometry. Tune them per platform. */
export const defaultMarkers = (dir: "L" | "R"): StopMarker[] =>
  dir === "L"
    ? [{ dir, distFromLeft: 170, trainLength: 100 }, { dir, distFromLeft: 120, trainLength: 210 }]
    : [{ dir, distFromLeft: 50, trainLength: 100 }, { dir, distFromLeft: 100, trainLength: 210 }];

/* ----------------------------- export ----------------------------- */

export function buildPlatformsXML(
  infra: Infra, locations: PlatformLocation[], map: SegmentMap,
): { xml: string; warnings: string[] } {
  const warnings: string[] = [];
  const doc = document.implementation.createDocument(null, "PlatformLocations");
  const root = doc.documentElement;
  const add = (
    parent: Element, tag: string, attrs: Record<string, string | undefined> = {}, text?: string,
  ) => {
    const el = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== "") el.setAttribute(k, v);
    if (text !== undefined) el.textContent = text;
    parent.appendChild(el);
    return el;
  };

  const seen = new Map<string, string>();
  const stations: { loc: PlatformLocation; tracks: string[] }[] = [];
  const abbrs = new Set<string>();

  for (const loc of locations) {
    if (!loc.abbr) warnings.push(`Location "${loc.name}" has no abbreviation.`);
    else if (abbrs.has(loc.abbr)) warnings.push(`Abbreviation ${loc.abbr} is used by more than one location.`);
    abbrs.add(loc.abbr);

    const lEl = add(root, "Location", { name: loc.name, abbr: loc.abbr });
    if (loc.staffChangeMinTime != null)
      add(lEl, "StaffChangeMinTime", undefined, String(loc.staffChangeMinTime));

    const names: string[] = [];
    for (const p of loc.platforms) {
      const pEl = add(lEl, "Platform", { name: p.name, showName: p.showName });
      const markers: { track: string; m: StopMarker }[] = [];

      for (const t of p.tracks) {
        const name = segmentsOf(map, infra, t.track)[t.segment]?.name;
        if (!name) {
          warnings.push(`${loc.name} / ${p.name}: a platform track no longer exists; it was skipped.`);
          continue;
        }
        const k = `${t.track}#${t.segment}`;
        const where = `${loc.name} / ${p.name}`;
        if (seen.has(k)) warnings.push(`Track ${name} is in two platforms (${seen.get(k)} and ${where}).`);
        else seen.set(k, where);
        if (!t.public) warnings.push(`Track ${name} (${where}) has no public number.`);

        add(pEl, "Track", {
          name,
          public: t.public,
          preferredStop: t.preferredStop,
          distanceFromSignalLeft: String(t.distanceFromSignalLeft),
          distanceFromSignalRight: String(t.distanceFromSignalRight),
          orientation: t.orientation,
          isTimeTableStop: t.isTimeTableStop ? "true" : undefined,
        });
        names.push(name);
        for (const m of t.markers) markers.push({ track: name, m });
      }
      for (const { track, m } of markers)
        add(pEl, "StopMarker", {
          track,
          dir: m.dir,
          distFromLeft: String(m.distFromLeft),
          trainLength: String(m.trainLength),
        });
    }
    if (names.length > 0) stations.push({ loc, tracks: [...new Set(names)] });
  }

  if (stations.length > 0) {
    const lsEl = add(root, "Locations");
    for (const { loc, tracks } of stations) {
      const sEl = add(lsEl, "Station", { name: loc.name, en: ascii(loc.name), de: loc.name, abbr: loc.abbr });
      for (const name of tracks) add(sEl, "Track", { name });
    }
  }
  return { xml: DECL + new XMLSerializer().serializeToString(doc), warnings };
}
