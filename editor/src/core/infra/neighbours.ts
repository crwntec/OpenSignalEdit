import type { Infra } from "../../types";
import { addTrack } from "./trackNames";
import type { NeighbourTrackProps, Track } from "../../types";
import { DEFAULT_NEIGHBOUR_PROPS } from "../../types";

export const spawnTracks = (infra: Infra, neighbour: string): [string, Track][] =>
  keysOf(infra, neighbour).map((k) => [k, infra.tracks[k]]);

export function patchSpawnProps(
  infra: Infra,
  trackKey: string,
  patch: Partial<NeighbourTrackProps>,
): Infra {
  const t = infra.tracks[trackKey];
  if (!t) return infra;
  return {
    ...infra,
    tracks: {
      ...infra.tracks,
      [trackKey]: {
        ...t,
        neighbourProps: { ...DEFAULT_NEIGHBOUR_PROPS, ...t.neighbourProps, ...patch },
      },
    },
  };
}
// No underscores: SPAWN_<NAME>_<n> must stay unambiguous.
export const NEIGHBOUR_RE = /^[A-Z][A-Z0-9]*$/;
export const spawnName = (neighbour: string, n: number) =>
  `SPAWN_${neighbour}_${n}`;

export function validateNeighbourName(name: string, others: string[]): string | null {
  if (!NEIGHBOUR_RE.test(name)) return "Use capital letters and digits, starting with a letter.";
  if (others.some((o) => o.toLowerCase() === name.toLowerCase())) return "Already exists.";
  return null;
}
export function validateAbbreviation(abbr: string, others: string[]): string | null {
  if (!abbr) return "Abbreviation is required.";
  if (!/^[A-Z0-9]{1,6}$/.test(abbr)) return "Use 1–6 letters or digits.";
  if (others.includes(abbr)) return "Abbreviation is already used.";
  return null;
}
const numberOf = (name: string) => Number(name.match(/(\d+)$/)?.[1] ?? 0);

const keysOf = (infra: Infra, neighbour: string) =>
  Object.entries(infra.tracks)
    .filter(([, t]) => t.neighbour === neighbour)
    .sort(([, a], [, b]) => numberOf(a.name) - numberOf(b.name))
    .map(([key]) => key);

/** Closes gaps: SPAWN_X_1, _3 becomes _1, _2. Tiles reference keys, so they are unaffected. */
export function renumber(infra: Infra, neighbour: string): Infra {
  const tracks = { ...infra.tracks };
  keysOf(infra, neighbour).forEach((key, i) => {
    const t = tracks[key];
    const name = spawnName(neighbour, i);
    if (t.name !== name) {
      tracks[key] = {
        ...t,
        name,
        friendlyName: t.friendlyName === t.name ? name : t.friendlyName,
      };
    }
  });
  return { ...infra, tracks };
}

export function createSpawn(infra: Infra, neighbour: string) {
  const used = new Set(keysOf(infra, neighbour).map((k) => numberOf(infra.tracks[k].name)));
  let n = 0;
  while (used.has(n)) n++;
  const name = spawnName(neighbour, n);

  const { infra: next, key } = addTrack(infra, { type: "SpawnPoint" });
  return {
    key,
    infra: {
      ...next,
      tracks: {
        ...next.tracks,
        [key]: { ...next.tracks[key], name, friendlyName: name, type: "SpawnPoint" as const, neighbour },
      },
    },
  };
}

/** Deletes a spawn track and closes the numbering gap. */
export function releaseSpawn(infra: Infra, trackKey: string): Infra {
  const neighbour = infra.tracks[trackKey]?.neighbour;
  if (!neighbour) return infra;
  const tracks = { ...infra.tracks };
  delete tracks[trackKey];
  return renumber({ ...infra, tracks }, neighbour);
}

export function renameNeighbour(infra: Infra, from: string, to: string): Infra {
  const tracks = { ...infra.tracks };
  for (const key of keysOf(infra, from)) {
    const t = tracks[key];
    const name = spawnName(to, numberOf(t.name));
    tracks[key] = {
      ...t,
      neighbour: to,
      name,
      friendlyName: t.friendlyName === t.name ? name : t.friendlyName,
    };
  }
  return { ...infra, tracks };
}

export const spawnCount = (infra: Infra, neighbour: string) => keysOf(infra, neighbour).length;

/** One-time migration: adopt SPAWN_X_n tracks that predate the neighbour field. */
export function adoptSpawnTracks(infra: Infra, known: string[]) {
  const tracks = { ...infra.tracks };
  const names = new Set(known);
  let changed = false;
  for (const [key, t] of Object.entries(tracks)) {
    const m = !t.neighbour && t.type.startsWith("Spawn") && t.name.match(/^SPAWN_([A-Z0-9]+)_\d+$/);
    if (m) {
      tracks[key] = { ...t, neighbour: m[1] };
      names.add(m[1]);
      changed = true;
    }
  }
  return changed ? { infra: { ...infra, tracks }, neighbours: [...names] } : null;
}
