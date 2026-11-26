import type { Autoblock, Infra } from "../../types";
import { segmentsOf, type SegmentMap } from "./locations";

export const DIRECTIONS = ["L", "R", "LR", "RL"] as const;
export const MODES = [
  "none", "Call for authorisation", "Auto flipper",
  "Back flipper", "Inbound inform only", "Inbound wrong line",
] as const;

export type End = Autoblock["left"];

function refAt(map: SegmentMap, track: string | undefined, x: number, y: number): End | null {
  if (!track) return null;
  const segs = map.get(track);
  const segment = segs?.findIndex((s) => s.tiles.some((t) => t.x === x && t.y === y)) ?? -1;
  return segment >= 0 ? { track, segment } : null; // stub tiles are not in the map
}

/** Leftmost and rightmost track tile of a selection. */
export function endsOfSelection(
  cells: { x: number; y: number; tile: { infra: { track?: string } } }[],
  map: SegmentMap,
): { left: End | null; right: End | null } {
  const sorted = [...cells].sort((a, b) => a.x - b.x || a.y - b.y);
  const refs = sorted
    .map((c) => refAt(map, c.tile.infra.track, c.x, c.y))
    .filter((r): r is End => !!r);
  return { left: refs[0] ?? null, right: refs[refs.length - 1] ?? null };
}

const clean = (s: string) => s.replace(/[,"\r\n]/g, "").trim(); // commas would break the parser

export function validateBlockId(id: string, others: string[]): string | null {
  if (!id) return "Name is required.";
  if (/[,"]/.test(id)) return "No commas or quotes.";
  if (others.includes(id)) return "Name is already used.";
  return null;
}

/** Rows of routenetwork.txt: node -> [left column, right column]. */
function parseNetwork(text: string) {
  const left = new Map<string, string[]>();
  const right = new Map<string, string[]>();
  for (const line of text.split("\n")) {
    const [id, ...c] = line.split(",");
    if (!id || c.length < 2) continue;
    if (c.length === 2) { left.set(id, [c[0]]); right.set(id, [c[1]]); }
    else { left.set(id, [c[0], c[2]]); right.set(id, [c[1], c[3]]); }
  }
  return right;
}

/**
 * Mirrors ComputeTracks: always move right, pass through signals, end buttons
 * and switches, stop when the target track is found. Gives up after 50 tracks
 * on a path. A visited set stops loops in the graph.
 */
function reachesRight(right: Map<string, string[]>, from: string, to: string): boolean {
  const goal = `T${to}`;
  const seen = new Set<string>();
  const dfs = (node: string, tracks: number): boolean => {
    if (node === goal) return true;
    if (tracks > 50 || seen.has(node)) return false;
    seen.add(node);
    for (const next of right.get(node) ?? [])
      if (next && dfs(next, tracks + (next.startsWith("T") ? 1 : 0))) return true;
    return false;
  };
  return dfs(`T${from}`, 0);
}
export function buildAutomaticBlocksTXT(
  blocks: Autoblock[], infra: Infra, map: SegmentMap, routeText: string,
): { text: string; warnings: string[] } {
  const warnings: string[] = [];
  const lines: string[] = [];
  const nameOf = (e: End) => segmentsOf(map, infra, e.track)[e.segment]?.name;
  const right = parseNetwork(routeText);

  for (const b of blocks) {
    let l = nameOf(b.left), r = nameOf(b.right);
    if (!l || !r) {
      warnings.push(`Auto-block ${b.id}: a track no longer exists; it was skipped.`);
      continue;
    }
    if (!reachesRight(right, l, r)) {
      if (reachesRight(right, r, l)) {
        [l, r] = [r, l]; // selection order was wrong, e.g. a track wrapping around the panel edge
      } else {
        warnings.push(
          `Auto-block ${b.id}: ${r} cannot be reached from ${l} (or the reverse) within 50 tracks; the game would skip it.`,
        );
        continue;
      }
    }
    lines.push(
      `"${clean(b.id)}",${l},${r},"${clean(b.friendlyName)}","${clean(b.abbr)}",${b.direction},-1,-1,-1,-1,-1,-1,${b.mode}`,
    );
  }
  return { text: (lines.length ? lines.join("\n") : "# no automatic blocks") + "\n", warnings };
}
