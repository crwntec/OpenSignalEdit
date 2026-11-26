import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import TileGrid from "./components/canvas/TileGrid";
import { RouteValidator } from "./components/layout/RouteValidator";
import { useSpriteCache } from "./hooks/useSpriteCache";
import {
  DEFAULT_SETTINGS,
  type EntityInit,
  type EntityKind,
  type EntityRef,
  type Infra,
  type NeighbourTrackProps,
  type Panel,
  type Tile,
  type TileInfra,
  type Viewport,
} from "./types";
import useLocalStorageState from "./hooks/useLocalStorageState";
import useViewport, { type BrushMods } from "./hooks/useViewport";
// import { exportXML } from "./core/export/export";
import PanelEditor from "./components/panel/PanelEditor";
import InfraEditor, { type Tab } from "./components/infra/InfraEditor";
import { createEntity, deleteEntity, syncStubNames } from "./core/infra/entities";
import { validateLayout, type RouteResult } from "./core/graph/graph";
import { buildLayoutFiles } from "./core/export/layoutFiles";
import SettingsModal from "./components/settings/SettingsModal";
import GameSetup from "./components/settings/GameSetup";
import useHostSettings from "./hooks/useHostSettings";
import { HOST_SETTINGS_EVENT } from "./core/host";
import {
  validateNeighbourName,
  renameNeighbour,
  patchSpawnProps,
} from "./core/infra/neighbours";
import useProject from "./hooks/useProject";
import AppHeader from "./components/layout/AppHeader";
import SpritePalette from "./components/panel/SpritePalette";
import { cloneEntity } from "./core/infra/entities";
import { stubTrackKeys } from "./core/infra/entities";
import type { Branding, Clip, Neighbour } from "./types";
import TimetableEditor from "./components/timetable/TimetableEditor";
import type { TTrain } from "./core/timetable/model";
import { buildTrainsXML } from "./core/timetable/trainsXml";
import { layoutRefs, validateTimetable } from "./core/timetable/validate";
import useTimetableBase from "./hooks/useTimetableBase";
const TILE_W = 96.887;
const TILE_H = 61.002;

const DEFAULT_VIEWPORT: Viewport = {
  x: 35,
  y: 300,
  scale: 0.1,
  width: 1024,
  height: 768,
};
const makeTile = () => ({
  layers: [{ sprite: "empty" as const }],
  selected: false,
  infra: {} as TileInfra,
});

const createDefaultPanel = (): Panel => ({
  tiles: Array.from({ length: 20 }, () =>
    Array.from({ length: 40 }, () => makeTile()),
  ),
  width: 40,
  height: 20,
});
const DEFAULT_INFRA: Infra = {
  nextTrackId: 1,
  nextEntityId: 1,
  tracks: {},
  switches: {},
  signals: {},
  distantSignals: {},
  endbuttons: {},
};

async function packLayout(
  files: Record<string, string>,
  pack: boolean,
  timetable?: string, // trains/data.xml, packed into default_timetable.zip
  branding?: Branding, // enabled: pack into a branded copy of the game folder
) {
  const brand = branding?.enabled
    ? {
        name: branding.name,
        folder: branding.folder,
        exeName: branding.exeName,
        images: { startImage: branding.startImage, appIcon: branding.appIcon, aboutImage: branding.aboutImage },
      }
    : undefined;
  const r = await fetch("/__pack", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ files, pack, timetable, branding: brand }),
  });
  return (await r.json()) as { ok: boolean; log: string };
}
const lastLines = (s: string) => s.trim().split("\n").slice(-3).join(" | ");

const App: React.FC = () => {
  const hostState = useHostSettings();
  const { host } = hostState;
  // In the desktop app the sprite sheet is built from the selected game; reload it when that changes.
  const spriteHref = !hostState.checked
    ? ""
    : host
      ? host.gameDirOk && host.systemDataOk ? `/icons/tiles-sprite.svg?game=${encodeURIComponent(host.gameDir ?? "")}` : ""
      : "/icons/tiles-sprite.svg";
  const {
    cache: spriteCache,
    isLoading: isLoadingSprites,
    loadSprite,
  } = useSpriteCache(spriteHref);
  const [panel, setPanel] = useLocalStorageState(
    "panel-data-v2",
    createDefaultPanel(),
  );
  const [infra, setInfra] = useLocalStorageState("infra-data", DEFAULT_INFRA);
  const [mode, setMode] = useState<"panel" | "infra" | "timetable">("panel");
  const [timetable, setTimetable] = useLocalStorageState<TTrain[]>("timetable-data", []);
  const timetableBase = useTimetableBase();
  const [activeTrack, setActiveTrack] = useState<string | null>(null);
  const [tool, setTool] = useState<"paint" | "pick">("paint");
  const [infraTab, setInfraTab] = useState<Tab>("tracks");
  const [pickedEntity, setPickedEntity] = useState<EntityRef | null>(null);
  const [validation, setValidation] = useState<RouteResult[] | null>(null);
  const [settings, setSettings] = useLocalStorageState(
    "settings",
    DEFAULT_SETTINGS,
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<Viewport>(DEFAULT_VIEWPORT);
  const blank = () => ({
    panel: createDefaultPanel(),
    infra: DEFAULT_INFRA,
    settings: DEFAULT_SETTINGS,
    timetable: [] as TTrain[],
  });

  const project = useProject(
    panel,
    infra,
    settings,
    timetable,
    (p) => {
      setPanel(p.panel);
      setInfra(p.infra);
      setSettings(p.settings);
      setTimetable(p.timetable);
      setActiveTrack(null); // keys from the old project don't exist in the new one
      setPickedEntity(null);
      setValidation(null);
    },
    blank,
  );
  const handleSelect = useCallback(
    (
      clientX: number,
      clientY: number,
      converted = false,
      copyObject: Tile | null = null,
    ) => {
      let tileX: number, tileY: number;

      if (converted) {
        tileX = clientX;
        tileY = clientY;
      } else {
        if (!containerRef.current) return;
        const rect = containerRef.current.getBoundingClientRect();

        const canvasX = clientX - rect.left;
        const canvasY = clientY - rect.top;
        const currentViewport = viewportRef.current;

        tileX = Math.floor(
          (canvasX - currentViewport.x) / currentViewport.scale / TILE_W,
        );
        tileY = Math.floor(
          (canvasY - currentViewport.y) / currentViewport.scale / TILE_H,
        );
      }

      setPanel((prev) => ({
        ...prev,
        tiles: prev.tiles.map((row, y) =>
          row.map((tile, x) => {
            const isTarget = x === tileX && y === tileY;
            const outOfBounds =
              tileX < 0 ||
              tileY < 0 ||
              tileX >= prev.width ||
              tileY >= prev.height;

            if (outOfBounds) return { ...tile, selected: false };
            return {
              ...tile,
              layers: copyObject && isTarget ? copyObject.layers : tile.layers,
              selected: isTarget ? !tile.selected : false,
            };
          }),
        ),
      }));
    },
    [setPanel],
  );

  const handleInfraPaint = useCallback(
    (
      clientX: number,
      clientY: number,
      trackName: string,
      action: "toggle" | "assign" = "assign",
    ) => {
      const container = containerRef.current;
      if (!container) return;

      const rect = container.getBoundingClientRect();
      const vp = viewportRef.current;

      const tileX = Math.floor(
        (clientX - rect.left - vp.x) / vp.scale / TILE_W,
      );
      const tileY = Math.floor((clientY - rect.top - vp.y) / vp.scale / TILE_H);

      setPanel((prev) => {
        if (
          tileX < 0 ||
          tileY < 0 ||
          tileX >= prev.width ||
          tileY >= prev.height
        ) {
          return prev;
        }

        const tile = prev.tiles[tileY]?.[tileX];
        if (!tile) return prev;

        const currentTrack = tile.infra?.track;

        const nextTrack =
          action === "toggle" && currentTrack === trackName
            ? undefined
            : trackName;

        if (currentTrack === nextTrack) return prev;

        return {
          ...prev,
          tiles: prev.tiles.map((row, y) =>
            row.map((currentTile, x) =>
              x === tileX && y === tileY
                ? {
                    ...currentTile,
                    infra: {
                      ...currentTile.infra,
                      track: nextTrack,
                    },
                  }
                : currentTile,
            ),
          ),
        };
      });
    },
    [setPanel],
  );

  const handleInfraPick = useCallback(
    (clientX: number, clientY: number) => {
      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const vp = viewportRef.current;
      const x = Math.floor((clientX - rect.left - vp.x) / vp.scale / TILE_W);
      const y = Math.floor((clientY - rect.top - vp.y) / vp.scale / TILE_H);
      const tile = panel.tiles[y]?.[x];
      if (!tile) return;

      if (infraTab === "tracks") {
        if (tile.infra.track) setActiveTrack(tile.infra.track);
        return;
      }
      const refs = (tile.infra.entities ?? []).filter(
        (r) => r.kind === infraTab,
      );
      if (refs.length === 0) return;
      const i = refs.findIndex(
        (r) => r.key === pickedEntity?.key && r.kind === pickedEntity.kind,
      );
      setPickedEntity(refs[(i + 1) % refs.length]); // cycles when several share a tile
    },
    [panel, infraTab, pickedEntity, setActiveTrack],
  );

  // Painting only makes sense on the Tracks tab; on entity tabs a click must
  // never repaint tiles, so no paint track is handed to the viewport there.
  const paintTrack = infraTab === "tracks" ? activeTrack : null;
  const [pinned, setPinned] = useLocalStorageState<string[]>(
    "pinned-sprites",
    [],
  );
  const [recent, setRecent] = useLocalStorageState<string[]>(
    "recent-sprites",
    [],
  );
  const [brush, setBrush] = useState<string | null>(null);

  const panelRef = useRef(panel);
  panelRef.current = panel;

  const selectBrush = useCallback(
    (s: string | null) => {
      setBrush(s);
      if (s) setRecent((r) => [s, ...r.filter((x) => x !== s)].slice(0, 8));
    },
    [setRecent],
  );

  const handleBrush = useCallback(
    (clientX: number, clientY: number, m: BrushMods) => {
      const container = containerRef.current;
      if (!container || !brush) return;
      const rect = container.getBoundingClientRect();
      const vp = viewportRef.current;
      const x = Math.floor((clientX - rect.left - vp.x) / vp.scale / TILE_W);
      const y = Math.floor((clientY - rect.top - vp.y) / vp.scale / TILE_H);

      if (m.ctrl) {
        // eyedropper
        const top = panelRef.current.tiles[y]?.[x]?.layers.at(-1)?.sprite;
        if (top) selectBrush(top);
        return;
      }

      setPanel((prev) => {
        const tile = prev.tiles[y]?.[x];
        if (!tile) return prev;
        const layers = tile.layers;
        let next = layers;
        if (m.alt) {
          if (layers.length <= 1) return prev; // keep the base layer
          next = layers.slice(0, -1);
        } else if (m.shift && layers.length > 1) {
          const last = layers[layers.length - 1];
          if (last.sprite === brush) return prev;
          next = [
            ...layers.slice(0, -1),
            { ...last, sprite: brush as typeof last.sprite },
          ];
        } else {
          if (layers[layers.length - 1].sprite === brush) return prev;
          next = [
            ...layers,
            { sprite: brush as (typeof layers)[number]["sprite"] },
          ];
        }
        // Copy only the touched row and tile; everything else is shared
        const tiles = prev.tiles.slice();
        const row = tiles[y].slice();
        row[x] = { ...tile, layers: next };
        tiles[y] = row;
        return { ...prev, tiles };
      });
    },
    [brush, setPanel, selectBrush],
  );
  const handleMarquee = useCallback(
    (
      a: { x: number; y: number },
      b: { x: number; y: number },
      moved: boolean,
    ) => {
      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const vp = viewportRef.current;
      const at = (p: { x: number; y: number }) => ({
        x: Math.floor((p.x - rect.left - vp.x) / vp.scale / TILE_W),
        y: Math.floor((p.y - rect.top - vp.y) / vp.scale / TILE_H),
      });
      const ta = at(a),
        tb = at(b);
      const x0 = Math.min(ta.x, tb.x),
        x1 = Math.max(ta.x, tb.x);
      const y0 = Math.min(ta.y, tb.y),
        y1 = Math.max(ta.y, tb.y);

      setPanel((prev) => ({
        ...prev,
        tiles: prev.tiles.map((row, y) =>
          row.map((t, x) => {
            const sel = moved
              ? x >= x0 && x <= x1 && y >= y0 && y <= y1
              : x === ta.x && y === ta.y
                ? !t.selected
                : t.selected; // click = toggle
            return sel === t.selected ? t : { ...t, selected: sel };
          }),
        ),
      }));
    },
    [setPanel],
  );

  const viewport = useViewport(
    DEFAULT_VIEWPORT,
    containerRef,
    handleSelect,
    mode,
    paintTrack,
    tool,
    handleInfraPick,
    handleInfraPaint,
    brush !== null,
    handleBrush,
    handleMarquee,
  );
  useEffect(() => {
    viewportRef.current = viewport.viewport;
  }, [viewport]);

  const handleUpdateTile = useCallback(
    (x: number, y: number, updater: (tile: Tile) => Tile) => {
      setPanel((prev) => ({
        ...prev,
        tiles: prev.tiles.map((row, rowY) =>
          row.map((tile, tileX) =>
            tileX === x && rowY === y ? updater(tile) : tile,
          ),
        ),
      }));
    },
    [setPanel],
  );

  const handleClearSelection = useCallback(() => {
    setPanel((prev) => ({
      ...prev,
      tiles: prev.tiles.map((row) =>
        row.map((tile) => ({ ...tile, selected: false })),
      ),
    }));
  }, [setPanel]);

  const handleUpdateTiles = useCallback(
    (cells: { x: number; y: number }[], updater: (t: Tile) => Tile) => {
      const set = new Set(cells.map((c) => `${c.x},${c.y}`));
      setPanel((prev) => ({
        ...prev,
        tiles: prev.tiles.map((row, y) =>
          row.map((t, x) => (set.has(`${x},${y}`) ? updater(t) : t)),
        ),
      }));
    },
    [setPanel],
  );

  const handlePaste = useCallback(
    (clip: Clip, ax: number, ay: number, withInfra: boolean) => {
      let next = infra;
      const stubs = stubTrackKeys(infra);
      const stubMap = new Map<string, string>(); // old stub -> cloned stub
      const placed = new Map<string, Tile>();

      // Switch tiles first, so their extension tiles can follow the new stub
      const hasSwitch = (t: Tile) =>
        (t.infra.entities ?? []).some((r) => r.kind === "switch");
      const cells = [...clip.cells].sort(
        (a, b) => Number(hasSwitch(b.tile)) - Number(hasSwitch(a.tile)),
      );

      for (const { dx, dy, tile } of cells) {
        const x = ax + dx,
          y = ay + dy;
        if (x < 0 || y < 0 || x >= panel.width || y >= panel.height) continue;

        let tileInfra: TileInfra = {};
        if (withInfra) {
          const old = tile.infra.track;
          const oldTrack = old ? next.tracks[old] : undefined;
          let track: string | undefined =
            !old || !oldTrack || oldTrack.neighbour
              ? undefined // spawn tracks belong to one tile
              : stubs.has(old)
                ? stubMap.get(old) // stubs follow their cloned switch
                : old;

          const entities: EntityRef[] = [];
          for (const ref of tile.infra.entities ?? []) {
            if (ref.kind === "distant" && !track) continue; // a distant needs a track
            const c = cloneEntity(next, ref, track ?? "");
            if (!c) continue;
            next = c.infra;
            entities.push(c.ref);
            if (c.stubKey) {
              if (old) stubMap.set(old, c.stubKey);
              track = c.stubKey;
            }
          }
          tileInfra = {
            ...(track ? { track } : {}),
            ...(entities.length ? { entities } : {}),
          };
        }
        placed.set(`${x},${y}`, {
          ...tile,
          layers: tile.layers.map((l) => ({ ...l })),
          infra: tileInfra,
          selected: true,
        });
      }

      if (next !== infra) setInfra(next);
      setPanel((prev) => ({
        ...prev,
        tiles: prev.tiles.map((row, y) =>
          row.map(
            (t, x) =>
              placed.get(`${x},${y}`) ??
              (t.selected ? { ...t, selected: false } : t),
          ),
        ),
      }));
    },
    [infra, panel.width, panel.height, setInfra, setPanel],
  );

  const handleResetViewport = useCallback(() => {
    viewport.setViewport((prev) => ({
      ...DEFAULT_VIEWPORT,
      width: prev.width,
      height: prev.height,
    }));
  }, [viewport]);

  const resizePanel = useCallback(
    (width: number, height: number) => {
      setPanel((prev) => {
        const newTiles = Array.from({ length: height }, (_, y) =>
          Array.from({ length: width }, (_, x) => {
            if (y < prev.tiles.length && x < prev.tiles[y].length) {
              return prev.tiles[y][x];
            }
            return makeTile();
          }),
        );
        return { ...prev, tiles: newTiles, width, height };
      });
    },
    [setPanel],
  );

  const handleDeleteTrack = useCallback(
    (trackKey: string) => {
      // Remove the track definition.
      setInfra((prev) => {
        const tracks = { ...prev.tracks };
        delete tracks[trackKey];

        return { ...prev, tracks };
      });

      // Remove all tile references to the deleted track.
      setPanel((prev) => ({
        ...prev,
        tiles: prev.tiles.map((row) =>
          row.map((tile) => {
            if (tile.infra?.track !== trackKey) {
              return tile;
            }

            const { track: _removedTrack, ...remainingInfra } = tile.infra;

            return {
              ...tile,
              infra: remainingInfra,
              layers: tile.layers.map((l) =>
                l.visualTrackBind === trackKey
                  ? { ...l, visualTrackBind: undefined }
                  : l,
              ),
            };
          }),
        ),
      }));

      // Update the active track if necessary.
      setActiveTrack((current) => (current === trackKey ? null : current));
    },
    [setInfra, setPanel],
  );

  const entityUsage = useMemo(() => {
    const usage: Record<string, number> = {};
    for (const row of panel.tiles)
      for (const t of row)
        for (const r of t.infra.entities ?? []) {
          const k = `${r.kind}:${r.key}`;
          usage[k] = (usage[k] ?? 0) + 1;
        }
    return usage;
  }, [panel]);

  useEffect(() => {
    const fixed = syncStubNames(infra);
    if (fixed !== infra) setInfra(fixed);
  }, [infra, setInfra]);

  const handleCreateEntity = useCallback(
    (x: number, y: number, init: EntityInit, trackKey?: string) => {
      const {
        infra: next,
        key,
        stubKey,
      } = createEntity(infra, init, trackKey ?? "");
      setInfra(next);
      handleUpdateTile(x, y, (t) => ({
        ...t,
        infra: {
          ...t.infra,
          entities: [...(t.infra.entities ?? []), { kind: init.kind, key }],
          ...(stubKey ? { track: stubKey } : {}),
        },
      }));
    },
    [infra, setInfra, handleUpdateTile],
  );
  const handleDeleteEntity = useCallback(
    (kind: EntityKind, key: string) => {
      const { infra: next, removedTrackKey } = deleteEntity(infra, kind, key);
      setInfra(next);
      setPanel((prev) => ({
        ...prev,
        tiles: prev.tiles.map((row) =>
          row.map((tile) => {
            const before = tile.infra.entities ?? [];
            const entities = before.filter(
              (r) => !(r.kind === kind && r.key === key),
            );
            const dropTrack =
              removedTrackKey !== undefined &&
              tile.infra.track === removedTrackKey;
            if (entities.length === before.length && !dropTrack) return tile;
            const { track: _t, ...rest } = tile.infra;
            return {
              ...tile,
              infra: { ...(dropTrack ? rest : tile.infra), entities },
            };
          }),
        ),
      }));
      if (removedTrackKey)
        setActiveTrack((cur) => (cur === removedTrackKey ? null : cur));
      setPickedEntity((cur) =>
        cur && cur.kind === kind && cur.key === key ? null : cur,
      );
    },
    [infra, setInfra, setPanel],
  );

  // Only computed while the timetable is on screen or exported: segment analysis is not free.
  const ttRefs = useMemo(
    () => (mode === "timetable" ? layoutRefs(panel, infra, settings.locations ?? []) : null),
    [mode, panel, infra, settings.locations],
  );
  const ttIssues = useMemo(
    () =>
      ttRefs
        ? validateTimetable(timetable, ttRefs, settings.stationAbbr, timetableBase.base)
        : [],
    [ttRefs, timetable, settings.stationAbbr, timetableBase.base],
  );
  const ttPlaces = useMemo(
    () =>
      [
        ...settings.neighbours.map((n) => n.abbreviation),
        ...(settings.locations ?? []).map((l) => l.abbr),
      ].filter((x, i, a) => x && a.indexOf(x) === i),
    [settings.neighbours, settings.locations],
  );

  const handleExport = async () => {
    const layout = buildLayoutFiles(panel, infra, settings);
    const issues = validateTimetable(
      timetable,
      layoutRefs(panel, infra, settings.locations ?? []),
      settings.stationAbbr,
      timetableBase.base,
    );
    const results = [
      ...layout.results,
      ...issues.map(({ subject, status, message }) => ({ subject, status, message })),
    ];
    const ok = layout.ok && !issues.some((i) => i.status === "error");
    setValidation(results);
    if (!ok) return; // errors block the export
    const files = layout.files;

    try {
      const packed = await packLayout(
        files,
        true,
        buildTrainsXML(timetable, settings.stationAbbr),
        settings.branding,
      );
      if (packed.ok) window.dispatchEvent(new Event(HOST_SETTINGS_EVENT)); // last export changed
      setValidation([
        ...results,
        {
          subject: "pack",
          status: packed.ok ? "ok" : "error",
          message: lastLines(packed.log),
        },
      ]);
    } catch (e) {
      setValidation([
        ...results,
        {
          subject: "pack",
          status: "error",
          message: `Export needs the desktop app (OpenSignalEdit.exe, or the dev server opened through it): ${String(e)}`,
        },
      ]);
    }
  };

  const handleOpenSettings = () => setSettingsOpen(true);
  const handleValidate = () => setValidation(validateLayout(panel, infra));
  const handlePatchSpawn = (
    trackKey: string,
    patch: Partial<NeighbourTrackProps>,
  ) => setInfra((prev) => patchSpawnProps(prev, trackKey, patch));
  const highlight = useMemo(
    () =>
      infraTab === "tracks"
        ? { track: activeTrack ?? undefined }
        : {
            entity:
              pickedEntity && pickedEntity.kind === infraTab
                ? pickedEntity
                : undefined,
          },
    [infraTab, activeTrack, pickedEntity],
  );

  const handleAddNeighbour = (n: Neighbour) =>
    setSettings((s) => ({ ...s, neighbours: [...s.neighbours, n] }));

  const handleRenameNeighbour = (from: string, to: string) => {
    setInfra((prev) => renameNeighbour(prev, from, to));
    setSettings((s) => ({
      ...s,
      neighbours: s.neighbours.map((n) =>
        n.name === from ? { ...n, name: to } : n,
      ),
    }));
  };
  const handleSetNeighbourAbbr = (name: string, abbreviation: string) =>
    setSettings((s) => ({
      ...s,
      neighbours: s.neighbours.map((n) =>
        n.name === name ? { ...n, abbreviation } : n,
      ),
    }));
  const handleDeleteNeighbour = (name: string) => {
    const keys = Object.entries(infra.tracks)
      .filter(([, t]) => t.neighbour === name)
      .map(([k]) => k);
    if (
      keys.length > 0 &&
      !window.confirm(
        `Delete ${name}? Its ${keys.length} spawn track(s) are deleted and removed from their tiles.`,
      )
    )
      return;
    keys.forEach(handleDeleteTrack); // clears tile references and the active track too
    setSettings((s) => ({
      ...s,
      neighbours: s.neighbours.filter((n) => n.name !== name),
    }));
  };

  return (
    <div className="w-screen h-screen grid grid-cols-[minmax(0,1fr)_auto] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden bg-gray-100">
      {/* Title bar */}
      <AppHeader
        fileName={project.fileName}
        dirty={project.dirty}
        gridWidth={panel.width}
        gridHeight={panel.height}
        zoom={viewport.viewport.scale}
        isLoadingSprites={isLoadingSprites}
        mode={mode}
        onModeChange={setMode}
        onNew={project.newProject}
        onOpen={project.open}
        onSave={() => project.save(false)}
        onSaveAs={() => project.save(true)}
        onSettings={handleOpenSettings}
        onResetView={handleResetViewport}
        onValidate={handleValidate}
        onExport={handleExport}
      />

      {mode === "timetable" && ttRefs && (
        <main className="col-span-2 col-start-1 row-start-2 min-h-0 min-w-0">
          <TimetableEditor
            trains={timetable}
            setTrains={setTimetable}
            refs={ttRefs}
            base={timetableBase.base}
            baseError={timetableBase.error}
            issues={ttIssues}
            stationAbbr={settings.stationAbbr}
            places={ttPlaces}
          />
        </main>
      )}

      {/* Canvas */}
      <div
        className={`relative col-start-1 row-start-2 flex min-h-0 min-w-0 flex-col ${mode === "timetable" ? "hidden" : ""}`}
      >
        {mode === "panel" && (
          <SpritePalette
            pinned={pinned}
            recent={recent}
            brush={brush}
            suggest={
              panel.tiles
                .flat()
                .find((t) => t.selected)
                ?.layers.map((l) => l.sprite) ?? []
            }
            onBrush={selectBrush}
            onPin={(s) => setPinned((p) => (p.includes(s) ? p : [...p, s]))}
            onUnpin={(s) => setPinned((p) => p.filter((x) => x !== s))}
            spriteCache={spriteCache}
            loadSprite={loadSprite}
          />
        )}
        <div
          ref={containerRef}
          tabIndex={0}
          className={`relative min-h-0 min-w-0 flex-1 overflow-hidden bg-gray-200 outline-none ${
            viewport.isDragging
              ? "cursor-grabbing"
              : mode === "infra" || brush
                ? "cursor-crosshair"
                : "cursor-grab"
          }`}
          {...viewport.eventHandlers}
        >
          <TileGrid
            panel={panel}
            enableInfraOverlay={mode === "infra"}
            highlight={mode === "infra" ? highlight : undefined}
            spriteCache={spriteCache}
            viewport={viewport.viewport}
            loadSprite={loadSprite}
            isLoading={isLoadingSprites}
          />
          {viewport.marquee && (
            <div
              className="pointer-events-none absolute border border-blue-500 bg-blue-500/10"
              style={{
                left: Math.min(viewport.marquee.x0, viewport.marquee.x1),
                top: Math.min(viewport.marquee.y0, viewport.marquee.y1),
                width: Math.abs(viewport.marquee.x1 - viewport.marquee.x0),
                height: Math.abs(viewport.marquee.y1 - viewport.marquee.y0),
              }}
            />
          )}
        </div>
      </div>

      <aside
        className={`col-start-2 row-start-2 row-span-2 w-100 min-h-0 ${mode === "timetable" ? "hidden" : ""}`}
      >
        {mode === "timetable" ? null : mode === "panel" ? (
          <PanelEditor
            panel={panel}
            infra={infra}
            setInfra={setInfra}
            onCreateEntity={handleCreateEntity}
            onUpdateTile={handleUpdateTile}
            onUpdateTiles={handleUpdateTiles}
            onPaste={handlePaste}
            onClearSelection={handleClearSelection}
            spriteCache={spriteCache}
            navigation={handleSelect}
            neighbours={settings.neighbours.map((n) => n.name)}
            loadSprite={loadSprite}
            locations={settings.locations}
            onLocationsChange={(locations) =>
              setSettings((s) => ({ ...s, locations }))
            }
            autoblocks={settings.autoblocks ?? []}
            onAutoblocksChange={(autoblocks) =>
              setSettings((s) => ({ ...s, autoblocks }))
            }
          />
        ) : (
          <InfraEditor
            infra={infra}
            entityUsage={entityUsage}
            onDeleteEntity={handleDeleteEntity}
            setInfra={setInfra}
            activeTrack={activeTrack}
            onActiveTrackChange={setActiveTrack}
            onDeleteTrack={handleDeleteTrack}
            tab={infraTab}
            onTabChange={setInfraTab}
            selectedEntity={pickedEntity}
            onSelectEntity={setPickedEntity}
            tool={tool}
            onToolChange={setTool}
          />
        )}
      </aside>

      {/* Bottom panel */}
      {/* In timetable mode the footer only appears once an export has produced results */}
      <footer
        className={`row-start-3 h-56 bg-white border-t px-4 py-3 flex gap-8 min-w-0 ${
          mode !== "timetable" ? "col-start-1" : validation ? "col-span-2 col-start-1" : "hidden"
        }`}
      >
        <RouteValidator results={validation} />
      </footer>
      {host && (!host.gameDirOk || !host.systemDataOk) && (
        <GameSetup host={host} onChange={hostState.setHost} />
      )}
      {settingsOpen && (
        <SettingsModal
          panel={panel}
          settings={settings}
          infra={infra}
          panelSize={{ width: panel.width, height: panel.height }}
          onSave={(draft) =>
            setSettings((prev) => ({ ...draft, neighbours: prev.neighbours }))
          }
          onResize={resizePanel}
          onClose={() => setSettingsOpen(false)}
          neighbours={settings.neighbours}
          onAddNeighbour={handleAddNeighbour}
          onRenameNeighbour={handleRenameNeighbour}
          onSetNeighbourAbbr={handleSetNeighbourAbbr}
          onDeleteNeighbour={handleDeleteNeighbour}
          onPatchSpawn={handlePatchSpawn}
        />
      )}
    </div>
  );
};

export default App;
