import type {
  Distant,
  EndButton,
  EntityInit,
  EntityKind,
  EntityRef,
  Infra,
  Signal,
  Switch,
} from "../../types";
import { smallestFreeName, validateName } from "../files/names";
import { addTrack } from "./trackNames";

/** kind -> registry on Infra */
export const REGISTRY = {
  signal: "signals",
  distant: "distantSignals",
  end: "endbuttons",
  switch: "switches",
} as const;

// From LoopExample: Esig 80, Asig 60. Other kinds fall back to 60 until checked against Wuerzburg.
const SIGNAL_SPEED: Record<string, number> = { Esig: 80, Asig: 60 };

type Named = { name: string };
const registryOf = (infra: Infra, kind: EntityKind) =>
  infra[REGISTRY[kind]] as Record<string, Named>;

/** Names of the other entities of this kind (excluding `ownKey`). */
const otherNames = (
  infra: Infra,
  kind: EntityKind,
  ownKey?: string,
): string[] =>
  Object.entries((infra[REGISTRY[kind]] ?? {}) as Record<string, Named>)
    .filter(([key]) => key !== ownKey)
    .map(([, entity]) => entity.name);

export const validateEntityName = (
  infra: Infra,
  kind: EntityKind,
  name: string,
  ownKey?: string,
) => validateName(name, otherNames(infra, kind, ownKey));
/**
 * Signals, end buttons and distant signals take their track's name (signal 100 on
 * track 100). Not for switches, not for stub tracks, and never a duplicate.
 */
function suggestedName(
  infra: Infra,
  init: EntityInit,
  trackKey: string,
): string | undefined {
  if (init.name) return init.name;
  if (init.kind === "switch") return undefined;
  const track = infra.tracks[trackKey];
  if (!track || track.type === "Interior") return undefined;
  const base = track.friendlyName || track.name;
  return init.kind === "distant" ? `v${base}` : base;
}
export const stubSpeed = (sw: Switch) =>
  Math.max(sw.speedNormal, sw.speedReverse);
export function syncStubNames(infra: Infra): Infra {
  let changed = false;
  const tracks = { ...infra.tracks };
  for (const sw of Object.values(infra.switches)) {
    const t = tracks[sw.stubTrack];
    if (!t) continue;
    const name = `${sw.name}T`;
    const maxSpeed = stubSpeed(sw);
    if (t.name !== name || t.maxSpeed !== maxSpeed) {
      tracks[sw.stubTrack] = {
        ...t,
        name,
        maxSpeed,
        // keep the display name in step if it followed the old name
        friendlyName: t.friendlyName === t.name ? name : t.friendlyName,
      };
      changed = true;
    }
  }
  return changed ? { ...infra, tracks } : infra;
}
/**
 * Pure. Keys come from one monotonic counter ("signal-3", "end-4"), never reused.
 * A switch also creates its stub track (Interior, 40 m); the caller must put the
 * switch tile on `stubKey`.
 */
export function createEntity(infra: Infra, init: EntityInit, trackKey: string) {
  const key = `${init.kind}-${infra.nextEntityId}`;
  const existing = otherNames(infra, init.kind);
  const wanted = suggestedName(infra, init, trackKey);
  const prefix = init.kind === "distant" ? (init.repeater ? "Wdh" : "v") : "";
  const strip = (n: string) =>
    prefix && n.toLowerCase().startsWith(prefix) ? n.slice(prefix.length) : n;

  const name =
    wanted && !existing.some((n) => n.toLowerCase() === wanted.toLowerCase())
      ? wanted
      : prefix + smallestFreeName(existing.map(strip));
  const base: Infra = { ...infra, nextEntityId: infra.nextEntityId + 1 };
  switch (init.kind) {
    case "signal": {
      const signalTypeName = init.signalTypeName ?? "Asig";
      const track = infra.tracks[trackKey];
        const lzbSpeed = track?.lzb ? (track.lzbSpeed ?? track.maxSpeed) : undefined;
      const signal: Signal = {
        name,
        type: init.type,
        signalTypeName,
        classification:
          init.classification ||
          (init.signalTypeName === "Sbk"
            ? "DEMainPermissive"
            : init.signalTypeName === "Sperrsig"
              ? "DEShunt"
              : "DEMain"),
        maxSpeed: lzbSpeed ?? SIGNAL_SPEED[signalTypeName] ?? 60,
      };
      return {
        key,
        infra: { ...base, signals: { ...base.signals, [key]: signal } },
      };
    }
    case "distant": {
      const distant: Distant = {
        name,
        type: init.type,
        distanceFromSignal: 200,
        assignedTrack: trackKey,
        isRepeater: init.repeater ?? false,
      };

      return {
        key,
        infra: {
          ...base,
          distantSignals: {
            ...base.distantSignals,
            [key]: distant,
          },
        },
      };
    }
    case "end": {
      const end: EndButton = { name, type: init.type };
      return {
        key,
        infra: { ...base, endbuttons: { ...base.endbuttons, [key]: end } },
      };
    }
    case "switch": {
      const stub = addTrack(base, { type: "Interior", length: 40 });
      const sw: Switch = {
        name,
        speedNormal: 60,
        speedReverse: 40,
        lengthNormal: 40,
        lengthReverse: 40,
        stubTrack: stub.key,
      };
      return {
        key,
        stubKey: stub.key,
        infra: {
          ...stub.infra,
          switches: { ...stub.infra.switches, [key]: sw },
        },
      };
    }
  }
}

/** Pure. Merges `patch` into one entity. Names must be validated by the caller. */
export function patchEntity(
  infra: Infra,
  kind: EntityKind,
  key: string,
  patch: Record<string, unknown>,
): Infra {
  const registry = registryOf(infra, kind);
  if (!registry[key]) return infra;
  return {
    ...infra,
    [REGISTRY[kind]]: { ...registry, [key]: { ...registry[key], ...patch } },
  };
}

/**
 * Pure. Removes an entity. A switch takes its stub track with it; the caller
 * must then clear tile references to the entity and to `removedTrackKey`.
 */
export function deleteEntity(
  infra: Infra,
  kind: EntityKind,
  key: string,
): { infra: Infra; removedTrackKey?: string } {
  const registry = { ...registryOf(infra, kind) };
  delete registry[key];
  let next: Infra = { ...infra, [REGISTRY[kind]]: registry };

  const stub = kind === "switch" ? infra.switches[key]?.stubTrack : undefined;
  if (stub && next.tracks[stub]) {
    const tracks = { ...next.tracks };
    delete tracks[stub];
    next = { ...next, tracks };
    return { infra: next, removedTrackKey: stub };
  }
  return { infra: next };
}

/** Track keys that belong to a switch; they must not be deleted on their own. */
export const stubTrackKeys = (infra: Infra): Set<string> =>
  new Set(Object.values(infra.switches).map((s) => s.stubTrack));
/** Pure. New entity of the same kind with the same settings and a fresh name. */
export function cloneEntity(infra: Infra, ref: EntityRef, trackKey: string) {
  const src = registryOf(infra, ref.kind)[ref.key] as
    | Record<string, unknown>
    | undefined;
  if (!src) return null;
  const type = src.type as "L" | "R";

  const init: EntityInit =
    ref.kind === "signal"
      ? {
          kind: "signal",
          type,
          signalTypeName: src.signalTypeName as string,
          classification: src.classification as string,
        }
      : ref.kind === "distant"
        ? { kind: "distant", type }
        : ref.kind === "end"
          ? { kind: "end", type }
          : { kind: "switch" };

  const r = createEntity(infra, init, trackKey);
  // The new entity owns its name, stub track and assigned track
  const { name: _n, stubTrack: _s, assignedTrack: _a, ...rest } = src;
  return {
    infra: patchEntity(r.infra, ref.kind, r.key, rest),
    ref: { kind: ref.kind, key: r.key } as EntityRef,
    stubKey: "stubKey" in r ? (r.stubKey as string) : undefined,
  };
}
