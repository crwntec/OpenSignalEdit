import type { Infra } from "../../types";
import { segmentsOf, type SegmentMap } from "../files/locations";
export const isTypingTarget = (e: KeyboardEvent): boolean =>
  e.target instanceof HTMLInputElement ||
  e.target instanceof HTMLTextAreaElement ||
  (e.target instanceof HTMLElement && e.target.isContentEditable);

export function boundTrackName(
  key: string, x: number, y: number, infra: Infra, map: SegmentMap,
): string | null {
  const segs = segmentsOf(map, infra, key);
  if (segs.length === 0) return null;
  let best = segs[0].name, bestD = Infinity;
  for (const s of segs)
    for (const t of s.tiles) {
      const d = (t.x - x) ** 2 + (t.y - y) ** 2;
      if (d < bestD) { bestD = d; best = s.name; }
    }
  return best;
}
