import type { IconName } from "./icons";

export type LayerState = {
  sprite: IconName;
  colorcode?: string;
  trackDescription?: string;
  visualTrackBind?: string;
};
export type TrackType =
  | "Interior"
  | "Boundary"
  | "OrangeLight"
  | "SpawnPoint"
  | "SpawnPointWithBell";

export type Track = {
  name: string;
  friendlyName: string;
  type: TrackType;
  length: number;
  maxSpeed: number;
  spawnDirection?: "Left" | "Right";
  wrongLine: "Normal";
  logicalGroup: string;
  lzb: boolean;
  lzbSpeed?: number;
  neighbour?: string;
  neighbourProps?: NeighbourTrackProps;
};
export type EntityKind = "signal" | "distant" | "end" | "switch";
export type Side = "L" | "R";

export type EntityRef = {
  kind: EntityKind;
  key: string;
};

type Named = { name: string };
type Sided = Named & { type: Side };

type EntityInitByKind = {
  signal: { type: Side; signalTypeName?: string; classification?: string };
  distant: { type: Side; repeater?: boolean };
  end: { type: Side };
  switch: Record<never, never>;
};

export type EntityInit = {
  [K in keyof EntityInitByKind]: {
    kind: K;
    name?: string;
  } & EntityInitByKind[K];
}[keyof EntityInitByKind];
export type SteeringEntry = {
  id: string; // steeringID; "" is allowed once per signal
  target?: { kind: "signal" | "end"; key: string };
  shortOverlap?: boolean;
  altOverlap?: boolean;
  overlapDir?: "Left" | "Right";
};

export type Steering = {
  onByDefault: boolean;
  onRouteTouched: boolean;
  distance?: number; // integer metres, omitted when unset
  entries: SteeringEntry[];
};

export type Signal = Sided & {
  signalTypeName: string;
  classification: string;
  maxSpeed: number;
  canBeDisabled?: boolean;
  steering?: Steering;
};

export type Distant = Sided & {
  distanceFromSignal: number;
  assignedTrack: string;
  isRepeater: boolean;
};

export type EndButton = Sided;

export type Switch = Named & {
  speedNormal: number;
  speedReverse: number;
  lengthNormal: number;
  lengthReverse: number;
  stubTrack: string;
};

export type Infra = {
  nextTrackId: number;
  nextEntityId: number;
  tracks: Record<string, Track>;
  signals: Record<string, Signal>;
  distantSignals: Record<string, Distant>;
  endbuttons: Record<string, EndButton>;
  switches: Record<string, Switch>;
};
export type TileInfra = {
  track?: string;
  entities?: EntityRef[];
  sbet?: (string | null)[];
};

export type Tile = {
  layers: LayerState[];
  selected: boolean;
  infra: TileInfra;
};

export type Panel = {
  tiles: Tile[][];
  width: number;
  height: number;
};

export interface Viewport {
  x: number;
  y: number;
  scale: number;
  width: number;
  height: number;
}
export type ColorPart = { id: string; fill: string; path: Path2D; sig: string };
export type SpriteAssets = {
  base: ImageBitmap;
  top: ImageBitmap;
  width: number;
  height: number;
  viewBox: { x: number; y: number; w: number; h: number };
  bounds: { x: number; y: number; w: number; h: number };
  textBox?: { x: number; y: number; w: number; h: number };
  parts: ColorPart[];
};
export type SpriteCache = Record<string, SpriteAssets>;

export type SelectedTile = { x: number; y: number; tile: Tile };
export type NeighbourTrackProps = {
  isNormalTrack: boolean;
  isWrongLineTrack: boolean;
  blockCallForAuth: boolean;
  blockAutoFlip: boolean;
  blockBackFlip: boolean;
  blockInboundIsInformOnly: boolean;
  blockInboundIsWrongLine: boolean;
  neighbourPrefersPhone: boolean;
};

// Same defaults the exporter used before
export const DEFAULT_NEIGHBOUR_PROPS: NeighbourTrackProps = {
  isNormalTrack: true,
  isWrongLineTrack: false,
  blockCallForAuth: false,
  blockAutoFlip: false,
  blockBackFlip: false,
  blockInboundIsInformOnly: false,
  blockInboundIsWrongLine: false,
  neighbourPrefersPhone: false,
};

/** XML tag and UI label for each flag, in export order. */
export const NEIGHBOUR_PROP_FIELDS: [
  keyof NeighbourTrackProps,
  string,
  string,
][] = [
  ["isNormalTrack", "IsNormalTrack", "Normal track"],
  ["isWrongLineTrack", "IsWrongLineTrack", "Wrong line track"],
  ["blockCallForAuth", "BlockCallForAuth", "Block call for authorisation"],
  ["blockAutoFlip", "BlockAutoFlip", "Block auto flip"],
  ["blockBackFlip", "BlockBackFlip", "Block back flip"],
  [
    "blockInboundIsInformOnly",
    "BlockInboundIsInformOnly",
    "Inbound is inform only",
  ],
  [
    "blockInboundIsWrongLine",
    "BlockInboundIsWrongLine",
    "Inbound is wrong line",
  ],
  ["neighbourPrefersPhone", "NeighbourPrefersPhone", "Neighbour prefers phone"],
  ];
export type Neighbour = { name: string; abbreviation: string; }
export type Autoblock = {
  id: string;                // col 0, unique, no commas
  friendlyName: string;      // col 3
  abbr: string;              // col 4
  left: { track: string; segment: number };   // same reference style as PlatformTrack
  right: { track: string; segment: number };
  direction: "L" | "R" | "LR" | "RL";
  mode: 0 | 1 | 2 | 3 | 4 | 5;
};
export type Settings = {
  stationName: string;
  stationAbbr: string;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  neighbours: Neighbour[];
  locations: PlatformLocation[];
  autoblocks: Autoblock[];
  branding?: Branding;
};

/** Export into a renamed copy of the game folder (see packer/Program.cs, "Branding"). */
export type Branding = {
  enabled: boolean;
  name: string; // window title
  folder: string; // copy folder, created next to the game folder
  exeName?: string; // new exe / assembly name without ".exe"; empty = keep the original
  startImage?: string; // data: URLs
  appIcon?: string;
  aboutImage?: string;
};

export const DEFAULT_SETTINGS: Settings = {
  stationName: "Example Stn",
  stationAbbr: "EXA",
  neighbours: [],
  locations: [],
  autoblocks: [],
  year: 2026,
  month: 10,
  day: 4,
  hour: 12,
  minute: 0,
};

export type Clip = {
  w: number;
  h: number;
  cells: { dx: number; dy: number; tile: Tile }[];
};

export type StopMarker = {
  dir: "L" | "R";
  distFromLeft: number;
  trainLength: number;
};

export type PlatformTrack = {
  track: string;    // infra track key
  segment: number;  // index among that track's segments, sorted by name (A, B, C…)
  public: string;
  preferredStop: "L" | "M" | "R";
  distanceFromSignalLeft: number;
  distanceFromSignalRight: number;
  orientation?: "above" | "below";
  isTimeTableStop?: boolean;
  markers: StopMarker[];
};

export type Platform = { name: string; showName?: string; tracks: PlatformTrack[] };

export type PlatformLocation = {
  name: string;
  abbr: string;
  staffChangeMinTime?: number;
  platforms: Platform[];
};
