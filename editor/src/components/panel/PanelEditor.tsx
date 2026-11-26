import { useMemo, useState } from "react";
import type {
  Autoblock,
  Clip,
  EntityInit,
  Infra,
  Panel,
  PlatformLocation,
  SelectedTile,
  SpriteCache,
  Tile,
} from "../../types";
import useGlobalKeyboardShortcut from "../../hooks/useGlobalKeyboardShortcut";
import { isTypingTarget } from "../../core/editing/utils";
import { LayerTab } from "./LayerTab";
import { InfrastructureTab } from "../infra/InfrastructureTab";
import { makeClip } from "../../core/editing/clipboard";
import PlatformAssign from "../assign/PlatformAssign";
import { AutoblockAssign } from "../assign/AutoblockAssign";
import { mustBindTrack, canBindTrack } from "../../core/infra/spriteInfo";

interface PanelEditorProps {
  panel: Panel;
  infra: Infra;
  setInfra: React.Dispatch<React.SetStateAction<Infra>>;
  onUpdateTile: (x: number, y: number, updater: (tile: Tile) => Tile) => void;
  onCreateEntity: (
    x: number,
    y: number,
    init: EntityInit,
    trackKey?: string,
  ) => void;
  onClearSelection: () => void;
  spriteCache: SpriteCache;
  navigation: (
    x: number,
    y: number,
    converted: boolean,
    copyObject: Tile | null,
  ) => void;
  loadSprite: (spriteName: string) => Promise<void>;
  neighbours: string[];
  onUpdateTiles: (
    cells: { x: number; y: number }[],
    updater: (t: Tile) => Tile,
  ) => void;
  onPaste: (clip: Clip, x: number, y: number, withInfra: boolean) => void;
  locations: PlatformLocation[];
  onLocationsChange: (l: PlatformLocation[]) => void;
  autoblocks: Autoblock[];
  onAutoblocksChange: (a: Autoblock[]) => void;
}

type TabId = "layers" | "infrastructure";

const ARROW_DELTAS: Record<string, [number, number]> = {
  ArrowRight: [1, 0],
  ArrowLeft: [-1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

const PanelEditor: React.FC<PanelEditorProps> = ({
  panel,
  infra,
  neighbours,
  setInfra,
  onUpdateTile,
  onCreateEntity,
  onClearSelection,
  spriteCache,
  navigation,
  loadSprite,
  onPaste,
  onUpdateTiles,
  locations,
  onLocationsChange,
  autoblocks,
  onAutoblocksChange,
}) => {
  const [activeTab, setActiveTab] = useState<TabId>("layers");
  const [clipboard, setClipboard] = useState<Clip | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [bindScope, setBindScope] = useState<"required" | "all">("required");
  const [bindOverwrite, setBindOverwrite] = useState(false);

  const selectedTiles = useMemo(() => {
    const tiles: SelectedTile[] = [];
    panel.tiles.forEach((row, y) =>
      row.forEach((tile, x) => {
        if (tile.selected) tiles.push({ x, y, tile });
      }),
    );
    return tiles;
  }, [panel]);

  const selectedTile = selectedTiles.length === 1 ? selectedTiles[0] : null;
  const nearbyTracks: string[] = selectedTile
    ? (
        [
          [0, -1],
          [0, 1],
          [-1, 0],
          [1, 0],
        ] as const
      )
        .map(
          ([dx, dy]) =>
            panel.tiles[selectedTile.y + dy]?.[selectedTile.x + dx]?.infra
              .track,
        )
        .filter((k): k is string => !!k)
    : [];
  const doCopy = () => {
    const c = makeClip(selectedTiles);
    if (c) setClipboard(c);
  };
  const doPaste = (withInfra: boolean) => {
    if (!clipboard || selectedTiles.length === 0) return;
    onPaste(
      clipboard,
      Math.min(...selectedTiles.map((t) => t.x)),
      Math.min(...selectedTiles.map((t) => t.y)),
      withInfra,
    );
  };
  const doClear = () =>
    onUpdateTiles(selectedTiles, () => ({
      layers: [{ sprite: "empty" as const }],
      selected: true,
      infra: {},
    }));
  // Tile-level shortcuts work on every tab, so they live here, not in a tab.
  useGlobalKeyboardShortcut(
    [
      {
        keys: Object.keys(ARROW_DELTAS),
        handler: (e) => {
          if (!selectedTile || isTypingTarget(e)) return false;
          const [dx, dy] = ARROW_DELTAS[e.key];
          navigation(
            selectedTile.x + dx,
            selectedTile.y + dy,
            true,
            e.ctrlKey ? selectedTile.tile : null,
          );
          return true;
        },
      },
      {
        keys: ["Delete"],
        handler: (e) => {
          if (selectedTiles.length === 0 || isTypingTarget(e)) return false;
          doClear();
          return true;
        },
      },
      {
        keys: ["c"],
        ctrl: true,
        handler: (e) => {
          if (selectedTiles.length === 0 || isTypingTarget(e)) return false;
          doCopy();
          return true;
        },
      },
      {
        keys: ["v", "V"],
        ctrl: true,
        handler: (e) => {
          if (!clipboard || selectedTiles.length === 0 || isTypingTarget(e))
            return false;
          doPaste(!e.shiftKey);
          return true;
        },
      },
    ],
    !modalOpen,
  );
  const matches = (sprite: string) =>
    bindScope === "required" ? mustBindTrack(sprite) : canBindTrack(sprite);

  const bindable = selectedTiles.reduce(
    (n, { tile }) =>
      n +
      tile.layers.filter(
        (l) => matches(l.sprite) && (bindOverwrite || !l.visualTrackBind),
      ).length,
    0,
  );
  const doBind = (key: string | undefined) =>
    onUpdateTiles(selectedTiles, (t) => ({
      ...t,
      layers: t.layers.map((l) => {
        if (!matches(l.sprite)) return l;
        if (key && l.visualTrackBind && !bindOverwrite) return l; // keep existing binds
        const { visualTrackBind: _old, ...rest } = l;
        return key ? { ...rest, visualTrackBind: key } : rest;
      }),
    }));
  if (selectedTiles.length === 0) return null;

  const tabClass = (id: TabId) =>
    `flex-1 py-2.5 text-sm ${
      activeTab === id
        ? "border-b-2 border-blue-600 font-semibold text-blue-700"
        : "text-gray-600 hover:bg-gray-50"
    }`;

  return (
    <div className="w-full h-full bg-white border-l shadow-lg flex flex-col font-sans">
      <div className="h-14 border-b border-gray-400 px-4 flex items-center justify-between shrink-0 bg-gray-50">
        <h2 className="font-bold text-gray-800">
          {selectedTile
            ? `Tile (${selectedTile.x}, ${selectedTile.y})`
            : `${selectedTiles.length} tiles selected`}
        </h2>
      </div>

      {selectedTile ? (
        <>
          <div className="flex border-b shrink-0">
            <button
              className={tabClass("layers")}
              onClick={() => setActiveTab("layers")}
            >
              Layers
            </button>
            <button
              className={tabClass("infrastructure")}
              onClick={() => setActiveTab("infrastructure")}
            >
              Infrastructure
            </button>
          </div>

          {activeTab === "layers" ? (
            <LayerTab
              // New tile -> fresh tab state (editing index, open modal, ...)
              key={`${selectedTile.x},${selectedTile.y}`}
              selected={selectedTile}
              infra={infra}
              updateTile={(updater) =>
                onUpdateTile(selectedTile.x, selectedTile.y, updater)
              }
              spriteCache={spriteCache}
              loadSprite={loadSprite}
              onModalOpenChange={setModalOpen}
            />
          ) : (
            <InfrastructureTab
              key={`${selectedTile.x},${selectedTile.y}`}
              selected={selectedTile}
              nearbyTracks={nearbyTracks}
              infra={infra}
              panel={panel}
              locations={locations}
              onLocationsChange={onLocationsChange}
              neighbours={neighbours}
              setInfra={setInfra}
              updateTile={(updater) =>
                onUpdateTile(selectedTile.x, selectedTile.y, updater)
              }
              onCreateEntity={(init, trackKey) =>
                onCreateEntity(selectedTile.x, selectedTile.y, init, trackKey)
              }
            />
          )}
        </>
      ) : (
        <div className="flex-1 min-h-0 space-y-4 overflow-y-auto p-4 text-sm">
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ["Copy", doCopy, false],
                ["Clear tiles", doClear, false],
                ["Paste", () => doPaste(true), !clipboard],
                ["Paste layers only", () => doPaste(false), !clipboard],
              ] as const
            ).map(([label, fn, off]) => (
              <button
                key={label}
                type="button"
                disabled={off}
                onClick={fn}
                className="rounded-md border border-gray-300 bg-white px-2 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-100 disabled:opacity-40"
              >
                {label}
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="bulk-track"
              className="text-xs font-medium text-gray-500"
            >
              Assign track to all
            </label>
            <select
              id="bulk-track"
              value=""
              className="w-full rounded border border-gray-200 bg-white px-2 py-1.5 text-xs"
              onChange={(e) => {
                const key = e.target.value;
                if (!key) return;
                onUpdateTiles(selectedTiles, (t) => ({
                  ...t,
                  infra: { ...t.infra, track: key },
                }));
              }}
            >
              <option value="">Choose…</option>
              {Object.entries(infra.tracks)
                .filter(([, t]) => !t.neighbour)
                .sort(([, a], [, b]) =>
                  a.name.localeCompare(b.name, undefined, { numeric: true }),
                )
                .map(([key, t]) => (
                  <option key={key} value={key}>
                    {t.name}
                  </option>
                ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="bulk-bind"
              className="text-xs font-medium text-gray-500"
            >
              Bind layers to track (connection only)
            </label>
            <div className="grid grid-cols-2 gap-2">
              <select
                className="rounded border border-gray-200 bg-white px-2 py-1.5 text-xs"
                value={bindScope}
                onChange={(e) =>
                  setBindScope(e.target.value as "required" | "all")
                }
              >
                <option value="required">Number descriptors (notrack)</option>
                <option value="all">All bindable (incl. PANEL*)</option>
              </select>
              <label className="flex items-center gap-1.5 text-xs text-gray-600">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-blue-600"
                  checked={bindOverwrite}
                  onChange={(e) => setBindOverwrite(e.target.checked)}
                />
                Overwrite existing
              </label>
            </div>
            <select
              id="bulk-bind"
              value=""
              disabled={bindable === 0}
              className="w-full rounded border border-gray-200 bg-white px-2 py-1.5 text-xs disabled:opacity-40"
              onChange={(e) => {
                if (e.target.value) doBind(e.target.value);
              }}
            >
              <option value="">
                {bindable === 0
                  ? "No matching layers"
                  : `Choose… (${bindable} layer${bindable === 1 ? "" : "s"})`}
              </option>
              {Object.entries(infra.tracks)
                .sort(([, a], [, b]) =>
                  a.name.localeCompare(b.name, undefined, { numeric: true }),
                )
                .map(([key, t]) => (
                  <option key={key} value={key}>
                    {t.name}
                  </option>
                ))}
            </select>
            <button
              type="button"
              onClick={() => doBind(undefined)}
              className="text-xs font-semibold text-red-600 hover:underline"
            >
              Clear binds on matching layers
            </button>
          </div>
          <div className="space-y-2">
            <h3 className="text-xs font-bold text-gray-400 uppercase tracking-widest">
              Platforms
            </h3>
            <PlatformAssign
              cells={selectedTiles}
              panel={panel}
              infra={infra}
              locations={locations}
              onChange={onLocationsChange}
            />
          </div>
          <div className="space-y-2">
            <h3 className="text-xs font-bold text-gray-400 uppercase tracking-widest">
              Auto-Blocks
            </h3>
            <AutoblockAssign
              cells={selectedTiles}
              panel={panel}
              infra={infra}
              autoblocks={autoblocks}
              onChange={onAutoblocksChange}
            />
          </div>
          <p className="text-xs text-gray-400">
            Shift+drag selects a rectangle, Shift+click toggles one tile. Ctrl+V
            pastes everything, Ctrl+Shift+V pastes layers only.
          </p>
        </div>
      )}

      <div className="p-4 border-t shrink-0">
        <button
          onClick={onClearSelection}
          className="w-full py-2 bg-gray-100 text-gray-600 rounded-md font-semibold text-sm hover:bg-gray-200"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
};

export default PanelEditor;
