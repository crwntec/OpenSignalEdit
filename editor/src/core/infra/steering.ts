import type { Infra, Signal, Steering, SteeringEntry, Tile } from "../../types";

export const SBET_MAX = 6;
const SBET_SPRITE = /^PANELSBETINDICATORS(\d)/;
const DECL = '<?xml version="1.0" encoding="utf-8"?>\n';

/** Lights on this tile's SBET sprite (PANELSBETINDICATORS3 -> 3), 0 if none. */
export function sbetSlotCount(tile: Tile): number {
  for (const l of tile.layers) {
    const m = SBET_SPRITE.exec(l.sprite);
    if (m) return Math.min(Number(m[1]), SBET_MAX);
  }
  return 0;
}

// Guess from your sample: entrance signals trigger by distance, the rest on route touch.
export const defaultSteering = (sig: Signal): Steering =>
  sig.signalTypeName === "Esig"
    ? { onByDefault: true, onRouteTouched: false, distance: 2500, entries: [{ id: "" }] }
    : { onByDefault: true, onRouteTouched: true, entries: [{ id: "" }] };

export function nextSteeringId(entries: { id: string }[]): string {
  if (entries.length === 0) return "";
  const used = new Set(entries.map((e) => e.id));
  let n = 1;
  while (used.has(String(n))) n++;
  return String(n);
}

/** Value for the Tile's SBETLights attribute, or undefined if the tile has no SBET sprite. */
export function sbetLights(
  tile: Tile, infra: Infra, problems: string[], where: string,
): string | undefined {
  const n = sbetSlotCount(tile);
  if (n === 0) return undefined;
  const out: string[] = [];
  for (let i = 0; i < SBET_MAX; i++) {
    const key = i < n ? tile.infra.sbet?.[i] : null;
    if (!key) { out.push(""); continue; }
    const sig = infra.signals[key];
    if (!sig) {
      problems.push(`SBET group at ${where}: light ${i + 1} points at a signal that no longer exists.`);
      out.push("");
    } else out.push(sig.name);
  }
  return out.join(";");
}

/** xml is null when no signal has steering, so the file is only written when needed. */
export function buildSteeringXML(infra: Infra): { xml: string | null; problems: string[] } {
  const problems: string[] = [];
  const doc = document.implementation.createDocument(null, "Steering");
  const root = doc.documentElement;
  const nameOf = (t: NonNullable<SteeringEntry["target"]>) =>
    t.kind === "signal" ? infra.signals[t.key]?.name : infra.endbuttons[t.key]?.name;

  for (const sig of Object.values(infra.signals)) {
    const st = sig.steering;
    if (!st) continue;
    const el = doc.createElement("Signal");
    el.setAttribute("description", sig.name);
    el.setAttribute("onByDefault", String(st.onByDefault));
    el.setAttribute("onRouteTouched", String(st.onRouteTouched));
    if (st.distance && st.distance > 0) el.setAttribute("distance", String(Math.round(st.distance)));

    const seen = new Set<string>();
    for (const e of st.entries) {
      if (seen.has(e.id)) {
        problems.push(`Steering of signal ${sig.name}: steeringID "${e.id}" is used twice.`);
        continue;
      }
      seen.add(e.id);
      const name = e.target ? nameOf(e.target) : undefined;
      if (!e.target || !name) {
        problems.push(`Steering of signal ${sig.name}: entry "${e.id}" has no valid target.`);
        continue;
      }
      const en = doc.createElement("entry");
      en.setAttribute("steeringID", e.id);
      en.setAttribute("endSignal", e.target.kind === "signal" ? name : "");
      en.setAttribute("endButton", e.target.kind === "end" ? name : "");
      if (e.shortOverlap) en.setAttribute("shortOverlap", "true"); // loader compares to "true"
      if (e.altOverlap) en.setAttribute("altOverlap", "true");
      if (e.overlapDir) en.setAttribute("overlapDir", e.overlapDir);
      el.appendChild(en);
    }
    root.appendChild(el);
  }
  if (!root.hasChildNodes()) return { xml: null, problems };
  return { xml: DECL + new XMLSerializer().serializeToString(doc), problems };
}
