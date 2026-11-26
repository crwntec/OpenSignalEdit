export type SpriteRole = "signal" | "combined" | "end" | "distant" | "switch" | "other";
const SIGNAL_KINDS: Record<string, string> = { entrance: "Esig", exit: "Asig", block: "Sbk", shunt: "Sperrsig" };

export type SpriteInfo = {
  role: SpriteRole;
  signalTypeName: string | null;
  side: "L" | "R" | null;
  direction: "L" | "R" | null;
};

export function spriteInfo(name: string): SpriteInfo[] {
  const keys = name.split("_");
  const side = keys.includes("left") ? "L" : keys.includes("right") ? "R" : null;

  let role: SpriteRole = "other";
  let signalTypeName: string | null = null;

  if (keys[0] === "switch") role = "switch";
  else if (keys[0] === "signal") {
    if (keys[1] === "distant") role = "distant";
    else if (keys[1] === "end") role = "end";
    else {
      role = keys.includes("distant") ? "combined" : "signal";
      signalTypeName = SIGNAL_KINDS[keys[1]] ?? null;
    }
  }

  const sprite: SpriteInfo = { role, signalTypeName, side, direction: side };

  if (keys.includes("both") && ["signal", "combined", "distant", "end"].includes(role)) {
    return [
      { ...sprite, side: "L", direction: "L" },
      { ...sprite, side: "R", direction: "R" },
    ];
  }
  return [sprite];
}
export type Port = "L" | "R" | "U" | "D" | "UL" | "UR" | "DL" | "DR";
export type Geometry = {
  ports: Port[]
  switch?: { stem: Port; normal: Port; reverse: Port }
}

export const opposite: Record<Port, Port> = {
  L: "R", R: "L", U: "D", D: "U", UL: "DR", DR: "UL", UR: "DL", DL: "UR",
};

export const DELTA: Record<Port, [number, number]> = {
  L: [-1, 0], R: [1, 0], U: [0, -1], D: [0, 1],
  UL: [-1, -1], UR: [1, -1], DL: [-1, 1], DR: [1, 1],
};

const WORD: Record<string, Port> = {
  left: "L", right: "R",
  topleft: "UL", topright: "UR", bottomleft: "DL", bottomright: "DR",
};

type SwitchPorts = { stem: Port; normal: Port; reverse: Port };

// 30° switches. Confirmed: left_down30 stem, topleft_down30 (all three legs).
// Everything else is inferred, see the notes below.
const SWITCH30: Record<string, SwitchPorts> = {
  switch_left_down30:       { stem: "L",  normal: "R",  reverse: "DR" },
  switch_left_up30:         { stem: "L",  normal: "R",  reverse: "UR" },
  switch_right_down30:      { stem: "R",  normal: "L",  reverse: "DL" },
  switch_right_up30:        { stem: "R",  normal: "L",  reverse: "UL" },
  switch_topleft_down30:    { stem: "UL", normal: "DR", reverse: "R"  },
  switch_topright_down30:   { stem: "UR", normal: "DL", reverse: "L"  },
  switch_bottomleft_up30:   { stem: "DR", normal: "UL", reverse: "L" },
  switch_bottomright_up30:  { stem: "DL", normal: "UR", reverse: "R" },
};

const CORNER = "left|right|topleft|topright|bottomleft|bottomright";
const DIAG30 = new RegExp(`^(${CORNER})_(${CORNER})30`);

export function spriteGeometry(name: string): Geometry | null {
  const keys = name.split("_");

  if (keys[0] === "switch") {
    // Trailing variants such as "_darkterritory" don't change the geometry.
    const sw30 = SWITCH30[keys.slice(0, 3).join("_")];
    if (sw30) {
      return {
        ports: [sw30.stem, sw30.normal, sw30.reverse],
        switch: sw30,
      };
    }

    const stem: Port | null = keys[1] === "left" ? "L" : keys[1] === "right" ? "R" : null;
    const vertical = /^(up|down)/.exec(keys[2] ?? "")?.[1];
    if (!stem || !vertical) return null;
    const normal = opposite[stem];
    const reverse: Port = vertical === "up" ? "U" : "D";
    return {
      ports: [stem, normal, reverse],
      switch: { stem, normal, reverse },
    };
  }

  if (keys[0] === "straight" || (keys[0] === "static" && keys[1] === "straight")) {
    return { ports: ["L", "R"] };
  }

  // Plain 30° pieces: topleft_right30, left_topright30, topleft_bottomright30, ...
  const d30 = DIAG30.exec(name);
  if (d30) return { ports: [WORD[d30[1]], WORD[d30[2]]] };

  const diag = /^(left|right)_(up|down)60/.exec(name);
  if (diag) {
    return {
      ports: [diag[1] === "left" ? "L" : "R", diag[2] === "up" ? "U" : "D"],
    };
  }

  return null;
}
export function tileGeometry(layers: { sprite: string }[]) {
  const ports = new Set<Port>();
  let sw: Geometry["switch"];
  for (const l of layers) {
    const g = spriteGeometry(l.sprite);
    g?.ports.forEach((p) => ports.add(p));
    if (g?.switch) sw = g.switch;
  }
  return { ports, switch: sw };
}
export const canBindTrack = (s: string) =>
  s.startsWith("PANEL") || s.includes("station_button") || ((s.includes("numberdescriptor") || s.includes("preannouncement")) && s.includes("notrack"));

export const mustBindTrack = (s: string) =>
  s.includes("station_button") || (s.includes("numberdescriptor") || s.includes("preannouncement")) && s.includes("notrack");
