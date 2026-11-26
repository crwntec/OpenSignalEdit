// core/clipboard.ts
import type { Clip, SelectedTile } from "../../types";

export function makeClip(sel: SelectedTile[]): Clip | null {
  if (sel.length === 0) return null;
  const x0 = Math.min(...sel.map((s) => s.x)), x1 = Math.max(...sel.map((s) => s.x));
  const y0 = Math.min(...sel.map((s) => s.y)), y1 = Math.max(...sel.map((s) => s.y));
  return {
    w: x1 - x0 + 1,
    h: y1 - y0 + 1,
    cells: sel.map(({ x, y, tile }) => ({
      dx: x - x0,
      dy: y - y0,
      tile: {
        ...tile,
        layers: tile.layers.map((l) => ({ ...l })),
        infra: structuredClone(tile.infra),
      },
    })),
  };
}
