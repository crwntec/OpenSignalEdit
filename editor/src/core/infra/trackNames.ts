import type { Infra, Track } from "../../types";
import { smallestFreeName, validateName } from "../files/names";

/**
 * key  = "track-7": opaque, stable, never shown, never reused (monotonic counter).
 * name = "007":     what the user sees; only exporters write it (routenetwork adds the `T`).
 */

const keyNumber = (key: string): number => {
  const m = /^track-(\d+)$/.exec(key);
  return m ? Number(m[1]) : 0;
};

const othersOf = (tracks: Record<string, Track>, ownKey?: string) =>
  Object.entries(tracks)
    .filter(([k]) => k !== ownKey)
    .map(([, t]) => t.name);

export function validateTrackName(
  name: string,
  tracks: Record<string, Track>,
  ownKey?: string,
): string | null {
  return validateName(name, othersOf(tracks, ownKey));
}

export const defaultTrackName = (tracks: Record<string, Track>) =>
  smallestFreeName(othersOf(tracks));

/** Pure. `overrides` lets createEntity make switch stubs (Interior, length 40). */
export function addTrack(
  infra: Infra,
  overrides: Partial<Track> = {},
): { infra: Infra; key: string } {
  let n = infra.nextTrackId;
  while (`track-${n}` in infra.tracks) n++;

  const key = `track-${n}`;
  const name = defaultTrackName(infra.tracks);

  // Find the last created track using its stable key.
  const lastTrack = Object.entries(infra.tracks)
    .sort((a, b) => keyNumber(b[0]) - keyNumber(a[0]))[0]?.[1];

  const track: Track = {
    name,
    friendlyName: name,
    type: "Boundary",

    // Copy settings from the last track, or use defaults.
    length: lastTrack?.length ?? 100,
    maxSpeed: lastTrack?.maxSpeed ?? 40,
    lzb: lastTrack?.lzb ?? false,
    lzbSpeed: lastTrack?.lzbSpeed,

    wrongLine: "Normal",
    logicalGroup: "LG001",

    ...overrides,
  };

  return {
    key,
    infra: {
      ...infra,
      nextTrackId: n + 1,
      tracks: { ...infra.tracks, [key]: track },
    },
  };
}

/** Stable colour per key (golden-angle spacing on the key's number). */
export function trackHue(key: string): number {
  const n = keyNumber(key);
  if (n > 0) return Math.round((n * 137.508) % 360);
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 360;
}
