import type { EntityRef, Infra, Panel, Tile, Track } from "../../types";
import { DELTA, opposite, tileGeometry, type Port } from "../infra/spriteInfo";

function step(panel: Panel, x: number, y: number, port: Port) {
  const [dx, dy] = DELTA[port];
  const nx = x + dx;
  const ny = y + dy;
  if (nx < 0 || ny < 0 || nx >= panel.width || ny >= panel.height) return null;

  const tile = panel.tiles[ny]?.[nx];
  if (!tile) return null;

  const entryPort = opposite[port];
  if (!tileGeometry(tile.layers).ports.has(entryPort)) return null;
  return { x: nx, y: ny, tile, entryPort };
}
type Side = "L" | "R";
const flip: Record<Side, Side> = { L: "R", R: "L" };
type TileKind = "track" | "stub" | "spawn" | "none";

const KIND_BY_TRACK_TYPE: Record<Track["type"], TileKind> = {
  Interior: "stub",
  Boundary: "track",
  OrangeLight: "track",
  SpawnPoint: "spawn",
  SpawnPointWithBell: "spawn",
};

export function tileKind(tile: Tile, infra: Infra): TileKind {
  const key = tile.infra.track;
  const track = key ? infra.tracks[key] : undefined;
  return track ? KIND_BY_TRACK_TYPE[track.type] : "none";
}
export function cutEdge(ref: EntityRef, infra: Infra): Side | null {
  if (ref.kind === "signal") {
    const s = infra.signals[ref.key];
    return s ? flip[s.type] : null;
  }
  if (ref.kind === "end") {
    const e = infra.endbuttons[ref.key];
    return e ? e.type : null;
  }
  return null;
}
/** Entities on `tile` that sit on the given edge of it. */
function entitiesOnEdge(tile: Tile, edge: Port, infra: Infra): EntityRef[] {
  return (tile.infra.entities ?? []).filter(
    (ref) => cutEdge(ref, infra) === edge,
  );
}

/** Entities on the border between (x, y) and its neighbour through `port`. */
function cutsOnEdge(
  panel: Panel,
  infra: Infra,
  x: number,
  y: number,
  port: Port,
): EntityRef[] {
  if (port !== "L" && port !== "R") return [];

  const here = panel.tiles[y][x];
  const there = panel.tiles[y]?.[port === "L" ? x - 1 : x + 1];

  return [
    ...entitiesOnEdge(here, port, infra),
    ...(there ? entitiesOnEdge(there, opposite[port], infra) : []),
  ];
}
type OpenEnd = {
  x: number;
  y: number; // tile inside this segment
  port: Port; // which edge of it
  cuts: EntityRef[]; // entities on that border (may be empty)
  neighbour?: { x: number; y: number }; // tile across the border, if any
};
type Segment = {
  trackKey: string;
  tiles: { x: number; y: number }[];
  ends: OpenEnd[];
};
export const key = (x: number, y: number) => `${x},${y}`;

function buildSegments(panel: Panel, infra: Infra): Segment[] {
  const visited = new Set<string>();
  const segments: Segment[] = [];

  for (let y = 0; y < panel.height; y++) {
    for (let x = 0; x < panel.width; x++) {
      const start = panel.tiles[y][x];
      const kind = tileKind(start, infra);
      if (visited.has(key(x, y))) continue;
      if (kind !== "track" && kind !== "spawn") continue;

      const segment: Segment = {
        trackKey: start.infra.track!,
        tiles: [],
        ends: [],
      };
      const todo = [{ x, y }];
      visited.add(key(x, y)); // mark when added, so nothing is queued twice

      while (todo.length > 0) {
        const { x: cx, y: cy } = todo.pop()!;
        segment.tiles.push({ x: cx, y: cy });

        const current = panel.tiles[cy][cx];
        for (const port of tileGeometry(current.layers).ports) {
          const cuts = cutsOnEdge(panel, infra, cx, cy, port);
          const next = step(panel, cx, cy, port);
          if (
            cuts.length > 0 ||
            !next ||
            next.tile.infra.track !== segment.trackKey
          ) {
            segment.ends.push({
              x: cx,
              y: cy,
              port,
              cuts,
              neighbour: next ? { x: next.x, y: next.y } : undefined,
            });
            continue;
          }

          // Same track, no cut: same segment. Skip if we already queued it.
          if (visited.has(key(next.x, next.y))) continue;
          visited.add(key(next.x, next.y));
          todo.push({ x: next.x, y: next.y });
        }
      }

      segments.push(segment);
    }
  }
  return segments;
}
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** Top-left-most tile of a segment, used to order a track's segments. */
const origin = (s: Segment) =>
  s.tiles.reduce((a, t) => (t.x < a.x || (t.x === a.x && t.y < a.y) ? t : a));

function nameSegments(segments: Segment[], infra: Infra): string[] {
  const names: string[] = new Array(segments.length);
  const byTrack = new Map<string, number[]>();
  segments.forEach((s, i) =>
    byTrack.set(s.trackKey, [...(byTrack.get(s.trackKey) ?? []), i]),
  );

  for (const [trackKey, indices] of byTrack) {
    const track = infra.tracks[trackKey];
    if (KIND_BY_TRACK_TYPE[track.type] === "spawn" && indices.length === 1) {
      names[indices[0]] = track.name; // portals keep their name, e.g. SPAWN_WEST_0
      continue;
    }
    indices.sort((a, b) => {
      const oa = origin(segments[a]);
      const ob = origin(segments[b]);
      return oa.x - ob.x || oa.y - ob.y;
    });
    indices.forEach((segIdx, n) => {
      names[segIdx] = `${track.name}${LETTERS[n]}T`; // 100 -> 100AT, 100BT
    });
  }
  return names;
}
export type RouteResult = {
  subject: string; // a segment, signal or node name
  status: "ok" | "warning" | "error";
  message: string;
};
// function logicalSide(tile: Tile, port: Port): Side {
//   if (port === "L" || port === "R") return port;
//   const horizontal = [...tileGeometry(tile.layers).ports].find(
//     (p) => p === "L" || p === "R",
//   );
//   return horizontal ? flip[horizontal] : "R";
// }
/** Follows one arm of a switch through its stub tiles to the border where it ends. */
export type Branch = "base" | "normal" | "reverse";
type Arm = { end: OpenEnd; path: { x: number; y: number }[] };
function walkArm(
  panel: Panel,
  infra: Infra,
  sx: number,
  sy: number,
  port: Port,
  stubTrack: string,
): Arm | null {
  const path: { x: number; y: number }[] = [];
  let x = sx;
  let y = sy;
  let exit = port;

  for (let i = 0; i < 500; i++) {
    const cuts = cutsOnEdge(panel, infra, x, y, exit);
    const next = step(panel, x, y, exit);

    // The arm ends: a cut, nothing connected, or a tile of another track.
    if (cuts.length > 0 || !next || next.tile.infra.track !== stubTrack) {
      return {
        end: {
          x,
          y,
          port: exit,
          cuts,
          neighbour: next ? { x: next.x, y: next.y } : undefined,
        },
        path,
      };
    }

    // Still inside the stub: leave through the port we did not enter by.
    const others = [...tileGeometry(next.tile.layers).ports].filter(
      (p) => p !== next.entryPort,
    );
    if (others.length !== 1) return null; // a second switch tile, or a dead-end stub tile
    x = next.x;
    y = next.y;
    path.push({ x, y });
    exit = others[0];
  }
  return null; // loop guard
}

type SwitchInfo = {
  key: string;
  name: string;
  geo: { stem: Port; normal: Port; reverse: Port; };
  stubTrack: string;
  stemPort: Port;
  pos: { x: number; y: number };
  arms: Record<Branch, Arm | null>;
};

function analyzeSwitches(panel: Panel, infra: Infra) {
  const problems: RouteResult[] = [];
  const found = new Map<string, { x: number; y: number }>();
  panel.tiles.forEach((row, y) =>
    row.forEach((tile, x) => {
      for (const ref of tile.infra.entities ?? [])
        if (ref.kind === "switch") found.set(ref.key, { x, y });
    }),
  );

  const switches: SwitchInfo[] = [];
  for (const [swKey, pos] of found) {
    const sw = infra.switches[swKey];
    const geo = tileGeometry(panel.tiles[pos.y][pos.x].layers).switch;
    if (!sw || !geo) {
      problems.push({
        subject: swKey,
        status: "error",
        message: "switch tile has no switch sprite",
      });
      continue;
    }
    const tileTrack = panel.tiles[pos.y][pos.x].infra.track;
    if (tileTrack !== sw.stubTrack) {
      problems.push({
        subject: `W${sw.name}`,
        status: "error",
        message: `switch tile is on track ${infra.tracks[tileTrack ?? ""]?.name ?? "none"}, expected ${infra.tracks[sw.stubTrack]?.name}`,
      });
      continue;
    }
    const walk = (port: Port) =>
      walkArm(panel, infra, pos.x, pos.y, port, sw.stubTrack);
    switches.push({
      key: swKey,
      name: sw.name,
      stubTrack: sw.stubTrack,
      pos,
      geo: geo,
      stemPort: geo.stem,
      arms: {
        base: walk(geo.stem),
        normal: walk(geo.normal),
        reverse: walk(geo.reverse),
      },
    });
  }
  return { switches, problems };
}
function stubPath(panel: Panel, sx: number, sy: number, port: Port, stubTrack: string) {
  const path: { x: number; y: number }[] = [];
  let x = sx, y = sy, exit = port;
  for (let i = 0; i < 500; i++) {
    const next = step(panel, x, y, exit);
    if (!next || next.tile.infra.track !== stubTrack) break;
    const others = [...tileGeometry(next.tile.layers).ports].filter((p) => p !== next.entryPort);
    if (others.length !== 1) break;
    x = next.x; y = next.y;
    path.push({ x, y });
    exit = others[0];
  }
  return path;
}
export function analyzeLayout(panel: Panel, infra: Infra) {
  const segments = buildSegments(panel, infra);
  const names = nameSegments(segments, infra);
  const segmentAt = new Map<string, number>();
  segments.forEach((s, i) =>
    s.tiles.forEach((t) => segmentAt.set(key(t.x, t.y), i)),
  );

  const { switches, problems: switchProblems } = analyzeSwitches(panel, infra);
  const stubOwner = new Map<string, { switchName: string; branch: Branch }>();
  for (const sw of switches)
    for (const branch of ["base", "normal", "reverse"] as const) {
      const port = branch === "base" ? sw.geo.stem : sw.geo[branch];
      for (const t of stubPath(panel, sw.pos.x, sw.pos.y, port, sw.stubTrack))
        stubOwner.set(key(t.x, t.y), { switchName: sw.name, branch });
    }

  return { segments, names, segmentAt, switches, switchProblems, stubOwner };
}
export type RouteNetwork = { text: string; problems: RouteResult[] };
export function generateRouteNetwork(panel: Panel, infra: Infra): RouteNetwork {
  const { segments, names, segmentAt, switches, switchProblems } =
    analyzeLayout(panel, infra);
  const rows = new Map<string, string>(); // node id -> row text
  const problems: RouteResult[] = [];
  const hasBuffer = (t?: Tile) =>
    !!t?.layers.some((l) => l.sprite.includes("buffer"));
  const isBufferEnd = (end: OpenEnd) => {
    const dx = end.port === "L" ? -1 : end.port === "R" ? 1 : 0;
    const dy = end.port === "U" ? -1 : end.port === "D" ? 1 : 0;
    const adjacent = panel.tiles[end.y + dy]?.[end.x + dx];
    return (
      (hasBuffer(adjacent) && tileKind(adjacent!, infra) === "none") ||
      (!end.neighbour && hasBuffer(panel.tiles[end.y][end.x]))
    );
  };

  // Open ends of ordinary tracks. A track that leaves the panel and re-enters
  // elsewhere shows up as exactly two of these, one per segment.
  const openEnds = new Map<string, { seg: number; end: OpenEnd }[]>();
  segments.forEach((seg, i) => {
    if (KIND_BY_TRACK_TYPE[infra.tracks[seg.trackKey].type] !== "track") return;
    for (const end of seg.ends) {
      if (end.neighbour || isBufferEnd(end)) continue;
      const list = openEnds.get(seg.trackKey) ?? [];
      list.push({ seg: i, end });
      openEnds.set(seg.trackKey, list);
    }
  });
  const nodeAcross = (trackKey: string, end: OpenEnd): string | null => {
    const dx = end.port === "L" ? -1 : end.port === "R" ? 1 : 0;
    const dy = end.port === "U" ? -1 : end.port === "D" ? 1 : 0;
    const adjacent = panel.tiles[end.y + dy]?.[end.x + dx];
    // Buffer sprite on an otherwise empty neighbour tile
    if (hasBuffer(adjacent) && tileKind(adjacent!, infra) === "none")
      return "BUFFER";
    // Buffer variant sprite on the track tile itself (e.g. *_buffer), open edge
    if (!end.neighbour && hasBuffer(panel.tiles[end.y][end.x])) return "BUFFER";
    if (!end.neighbour) {
      if (KIND_BY_TRACK_TYPE[infra.tracks[trackKey].type] === "spawn")
        return "DESPAWN";
      const pair = openEnds.get(trackKey);
      if (pair?.length === 2) {
        const other = pair.find((p) => p.end !== end);
        const self = pair.find((p) => p.end === end);
        if (other && self && other.seg !== self.seg)
          return `T${names[other.seg]}`;
      }
      return null;
    }
    const { x, y } = end.neighbour;
    const tile = panel.tiles[y][x];
    if (tileKind(tile, infra) === "stub") {
      const sw = Object.values(infra.switches).find(
        (s) => s.stubTrack === tile.infra.track,
      );
      return sw ? `W${sw.name}` : null;
    }
    const idx = segmentAt.get(key(x, y));
    return idx === undefined ? null : `T${names[idx]}`;
  };
  const entityNode = (ref: EntityRef): string =>
    ref.kind === "signal"
      ? `S${infra.signals[ref.key]?.name}`
      : `E${infra.endbuttons[ref.key]?.name}`;
  const rank = (r: EntityRef) => (r.kind === "end" ? 0 : 1); // placeholder, see below
  const outward = (me: string, trackKey: string, end: OpenEnd) => {
    const across = nodeAcross(trackKey, end);
    const chain = [...end.cuts]
      .sort(
        (a, b) =>
          rank(a) - rank(b) || entityNode(a).localeCompare(entityNode(b)),
      )
      .map(entityNode); // file order, left to right
    if (end.port === "L") chain.reverse(); // outward order for a left end
    return [me, ...chain, across];
  };
  const writeChainRows = (nodes: (string | null)[]) => {
    for (let k = 1; k < nodes.length - 1; k++) {
      const id = nodes[k],
        l = nodes[k - 1],
        r = nodes[k + 1];
      if (id && l && r) rows.set(id, `${id},${l},${r}`);
    }
  };
  segments.forEach((seg, i) => {
    const me = `T${names[i]}`;
    let left: string | null = null;
    let right: string | null = null;
    const isSpawn =
      KIND_BY_TRACK_TYPE[infra.tracks[seg.trackKey].type] === "spawn";

    for (const end of seg.ends) {
      if (end.port !== "L" && end.port !== "R") {
        problems.push({
          subject: me,
          status: "warning",
          message: `ports ${end.port} not supported yet`,
        });
        continue;
      }
      const out = outward(me, seg.trackKey, end);
      const nodes = end.port === "R" ? out : [...out].reverse();

      if (end.port === "R") right = out[1];
      else left = out[1]; // nearest node outward, same for both sides

      // Rows for the entities in the middle of the chain.
      writeChainRows(nodes);
    }

    if (isSpawn && (left === null) !== (right === null)) {
      left ??= "DESPAWN";
      right ??= "DESPAWN";
    }

    if (!left || !right)
      problems.push({
        subject: me,
        status: "error",
        message: "missing left or right neighbour",
      });
    else rows.set(me, `${me},${left},${right}`);
  });
  const switchTiles = new Map<string, { x: number; y: number }>();
  panel.tiles.forEach((row, y) =>
    row.forEach((tile, x) => {
      for (const ref of tile.infra.entities ?? [])
        if (ref.kind === "switch") switchTiles.set(ref.key, { x, y });
    }),
  );

  for (const sw of switches) {
    const me = `W${sw.name}`;
    const arm = (b: Branch): string | null => {
      const a = sw.arms[b];
      if (!a) return null;
      const out = outward(me, sw.stubTrack, a.end);
      writeChainRows(a.end.port === "L" ? [...out].reverse() : out);
      return out[1];
    };

    const stemNode = arm("base");
    const normalNode = arm("normal");
    const reverseNode = arm("reverse");

    const missing = [
      ["stem", stemNode],
      ["normal", normalNode],
      ["reverse", reverseNode],
    ]
      .filter(([, n]) => !n)
      .map(([k]) => k);
    if (missing.length > 0) {
      problems.push({
        subject: me,
        status: "error",
        message: `arm does not lead anywhere: ${missing.join(", ")}`,
      });
      continue;
    }
    const side = ["R", "UR", "DR"].includes(sw.stemPort) ? "R" : "L";
    rows.set(
      me,
      side === "R"
        ? [me, normalNode, stemNode, reverseNode, stemNode].join(",")
        : [me, stemNode, normalNode, stemNode, reverseNode].join(","),
    );
  }
  const NO_ROW_NEEDED = new Set(["DESPAWN", "BUFFER", "DERAIL"]);
  const defined = new Set(rows.keys());
  const referenced = new Set<string>();
  for (const row of rows.values()) {
    for (const id of row.split(",").slice(1)) referenced.add(id);
  }
  for (const id of referenced) {
    if (!NO_ROW_NEEDED.has(id) && !defined.has(id)) {
      problems.push({
        subject: id,
        status: "error",
        message: "is referenced by a neighbour but has no row",
      });
    }
  }

  for (const [swKey, sw] of Object.entries(infra.switches)) {
    if (!switchTiles.has(swKey)) {
      problems.push({
        subject: `W${sw.name}`,
        status: "warning",
        message: "switch is not placed on any tile",
      });
    }
  }
  return {
    text: [...rows.values()].sort().join("\n"),
    problems: [...switchProblems, ...problems],
  };
}
export function summarizeLayout(
  text: string,
  problems: RouteResult[],
): RouteResult[] {
  const nodes = text ? text.split("\n").length : 0;
  if (nodes === 0 && problems.length === 0)
    return [
      {
        subject: "layout",
        status: "warning",
        message: "no tracks assigned to tiles, nothing to validate",
      },
    ];
  const hasError = problems.some((p) => p.status === "error");
  return [
    {
      subject: "layout",
      status: hasError ? "error" : "ok",
      message: `${nodes} network rows, ${problems.length} problem${problems.length === 1 ? "" : "s"}`,
    },
    ...problems,
  ];
}

export function validateLayout(panel: Panel, infra: Infra): RouteResult[] {
  const { text, problems } = generateRouteNetwork(panel, infra);
  return summarizeLayout(text, problems);
}
