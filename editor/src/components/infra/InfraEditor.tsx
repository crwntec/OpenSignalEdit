import { useEffect, useState } from "react";
import type { EntityKind, EntityRef, Infra, Track, TrackType } from "../../types";
import { addTrack, validateTrackName } from "../../core/infra/trackNames";
import { REGISTRY } from "../../core/infra/entities";
import NameInput from "../NameInput";
import EntityForm from "./EntityForm";

export type Tab = "tracks" | EntityKind;

type InfraEditorProps = {
  infra: Infra;
  setInfra: React.Dispatch<React.SetStateAction<Infra>>;
  activeTrack: string | null;
  onActiveTrackChange: (track: string | null) => void;
  onDeleteTrack: (trackKey: string) => void;
  /** `${kind}:${key}` -> number of tiles that reference the entity */
  entityUsage: Record<string, number>;
  onDeleteEntity: (kind: EntityKind, key: string) => void;
  tab: Tab;
  onTabChange: (tab: Tab) => void;
  selectedEntity: EntityRef | null;
  onSelectEntity: (ref: EntityRef | null) => void;
  tool: "paint" | "pick";
  onToolChange: (tool: "paint" | "pick") => void;
};

const TABS: { id: Tab; label: string }[] = [
  { id: "tracks", label: "Tracks" },
  { id: "signal", label: "Signals" },
  { id: "distant", label: "Distants" },
  { id: "end", label: "End buttons" },
  { id: "switch", label: "Switches" },
];

const ENTITY_PLURAL: Record<EntityKind, string> = {
  signal: "signals",
  distant: "distant signals",
  end: "end buttons",
  switch: "switches",
};

const sectionHeading =
  "text-xs font-bold text-gray-400 uppercase tracking-widest";
const fieldLabel = "text-xs font-medium text-gray-500";
const inputClass =
  "w-full min-w-0 rounded border border-gray-200 bg-white px-2 py-1.5 text-xs text-gray-700 outline-none transition-colors focus:border-blue-400 focus:ring-1 focus:ring-blue-100";
const buttonClass =
  "rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 transition-colors hover:bg-gray-100";

const trackTypes: TrackType[] = [
  "Interior",
  "Boundary",
  "OrangeLight",
  "SpawnPoint",
  "SpawnPointWithBell",
];

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, undefined, { numeric: true });

export default function InfraEditor({
  infra,
  setInfra,
  activeTrack,
  onActiveTrackChange,
  onDeleteTrack,
  entityUsage,
  onDeleteEntity,
  tab,
  onTabChange,
  selectedEntity,
  onSelectEntity,
  tool,
  onToolChange,
}: InfraEditorProps) {
  const tracks = infra.tracks ?? {};
  const trackKeys = Object.keys(tracks);

  // Keep the parent's active track selection valid (painting depends on it).
  useEffect(() => {
    if (activeTrack && tracks[activeTrack]) return;
    onActiveTrackChange(trackKeys[0] ?? null);
  }, [activeTrack, tracks, trackKeys.join("|"), onActiveTrackChange]);

  const count = (id: Tab) =>
    id === "tracks"
      ? trackKeys.length
      : Object.keys(infra[REGISTRY[id]] ?? {}).length;

  const tabClass = (id: Tab) =>
    `flex-1 px-1 py-2.5 text-xs ${
      tab === id
        ? "border-b-2 border-blue-600 font-semibold text-blue-700"
        : "text-gray-600 hover:bg-gray-50"
    }`;

  return (
    <div className="flex h-full min-h-0 w-full flex-col border-l bg-white font-sans shadow-lg">
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-gray-300 bg-gray-50 px-4">
        <h2 className="font-bold text-gray-800">Infrastructure</h2>
      </div>

      <div className="flex shrink-0 gap-1 border-b bg-gray-50 px-4 py-2">
        {(["paint", "pick"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => onToolChange(t)}
            className={`rounded px-2.5 py-1 text-xs font-semibold ${
              tool === t
                ? "bg-blue-600 text-white"
                : "bg-white text-gray-600 border border-gray-300"
            }`}
          >
            {t === "paint" ? "Paint" : "Select"}
          </button>
        ))}
        <span className="ml-auto self-center text-[10px] text-gray-400">
          Alt+click selects
        </span>
      </div>

      <div className="flex shrink-0 border-b">
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            className={tabClass(id)}
            onClick={() => onTabChange(id)}
          >
            {label} ({count(id)})
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {tab === "tracks" ? (
          <TracksTab
            infra={infra}
            setInfra={setInfra}
            activeTrack={activeTrack}
            onActiveTrackChange={onActiveTrackChange}
            onDeleteTrack={onDeleteTrack}
          />
        ) : (
          <EntityTab
            key={tab}
            kind={tab}
            infra={infra}
            setInfra={setInfra}
            usage={entityUsage}
            onDelete={onDeleteEntity}
            selectedKey={
              selectedEntity?.kind === tab ? selectedEntity.key : null
            }
            onSelect={(key) => onSelectEntity({ kind: tab, key })}
          />
        )}
      </div>

      <div className="shrink-0 border-t p-4">
        <p className="text-xs text-gray-400">
          {tab === "tracks"
            ? "Paint: click or drag on the canvas to assign the active track. Select (or Alt+click): pick a tile's track. Hold Space or use the middle mouse button to pan."
            : "Select a tile on the canvas to pick its entity (click again to cycle). Entities are created from tiles: add the sprite in Panel mode, then use the Infrastructure tab."}
        </p>
      </div>
    </div>
  );
}

/* ----------------------------- Tracks ----------------------------- */

function TracksTab({
  infra,
  setInfra,
  activeTrack,
  onActiveTrackChange,
  onDeleteTrack,
}: Pick<
  InfraEditorProps,
  "infra" | "setInfra" | "activeTrack" | "onActiveTrackChange" | "onDeleteTrack"
>) {
  const tracks = infra.tracks;
  const trackKeys = Object.keys(tracks).sort((a, b) =>
    byName(tracks[a], tracks[b]),
  );
  const activeTrackKey =
    activeTrack && tracks[activeTrack] ? activeTrack : null;
  const selectedTrack = activeTrackKey ? tracks[activeTrackKey] : undefined;

  // Switch stub tracks belong to their switch and are deleted with it.
  const stubOwner: Record<string, string> = {};
  for (const sw of Object.values(infra.switches))
    stubOwner[sw.stubTrack] = sw.name;

  const [filter, setFilter] = useState("");
  const q = filter.trim().toLowerCase();
  const show = (k: string) =>
    k === activeTrackKey || !q || tracks[k].name.toLowerCase().includes(q);

  const stubKeys = trackKeys.filter((k) => stubOwner[k] && show(k));
  const spawnKeys = trackKeys.filter((k) => tracks[k].neighbour && show(k));
  const normalKeys = trackKeys.filter(
    (k) => !stubOwner[k] && !tracks[k].neighbour && show(k),
  );
  const activeIn = (list: string[]) =>
    !!activeTrackKey && list.includes(activeTrackKey);

  const renderRow = (key: string) => {
    const track = tracks[key];
    const isActive = activeTrackKey === key;
    const owner = stubOwner[key];
    return (
      <div
        key={key}
        className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-3 py-2.5 transition-colors ${
          isActive ? "bg-blue-50" : "hover:bg-gray-50"
        }`}
      >
        <button
          type="button"
          onClick={() => onActiveTrackChange(key)}
          className="min-w-0 text-left"
          title={`Edit ${track.name}`}
        >
          <span className="block truncate text-sm font-medium text-gray-800">
            {track.name}
          </span>
          <span className="mt-0.5 block truncate text-xs text-gray-400">
            {owner
              ? `Stub of switch ${owner}`
              : `${track.type} · ${track.length} m · ${track.maxSpeed} km/h`}
          </span>
        </button>
        <div className="flex items-center gap-2">
          <input
            type="radio"
            name="active-track"
            aria-label={`Set ${track.name} as active track`}
            checked={isActive}
            onChange={() => onActiveTrackChange(key)}
            className="h-4 w-4 accent-blue-600"
          />
          <button
            type="button"
            onClick={() => onDeleteTrack(key)}
            disabled={owner !== undefined}
            aria-label={`Delete ${track.name}`}
            title={
              owner
                ? `Delete switch ${owner} to remove this stub`
                : "Delete track"
            }
            className="rounded px-1.5 py-1 text-gray-400 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-gray-400"
          >
            ×
          </button>
        </div>
      </div>
    );
  };

  const updateTrack = (key: string, changes: Partial<Track>) =>
    setInfra((prev) => ({
      ...prev,
      tracks: { ...prev.tracks, [key]: { ...prev.tracks[key], ...changes } },
    }));

  const handleAddTrack = () => {
    // Reads the prop: one click, one render, so it cannot go stale.
    const { infra: next, key } = addTrack(infra);
    setInfra(next);
    onActiveTrackChange(key);
  };

  return (
    <div className="space-y-5">
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className={sectionHeading}>Tracks</h3>
          <button
            type="button"
            onClick={handleAddTrack}
            className={buttonClass}
          >
            + New track
          </button>
        </div>

        {trackKeys.length === 0 ? (
          <div className="rounded-md border border-dashed border-gray-300 p-5 text-center">
            <p className="text-sm text-gray-500">No tracks defined yet.</p>
            <p className="mt-1 text-xs text-gray-400">
              Create a track, then paint tiles with it.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {trackKeys.length > 10 && (
              <input
                className={inputClass}
                placeholder="Filter tracks…"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
            )}

            <div className="max-h-80 overflow-y-auto rounded-md border border-gray-200">
              <div className="divide-y divide-gray-100">{normalKeys.map(renderRow)}</div>

              {stubKeys.length > 0 && (
                <details open={!!q || activeIn(stubKeys)} className="border-t border-gray-200">
                  <summary className="cursor-pointer bg-gray-50 px-3 py-1.5 text-xs font-semibold text-gray-500">
                    Switch stubs ({stubKeys.length})
                  </summary>
                  <div className="divide-y divide-gray-100">{stubKeys.map(renderRow)}</div>
                </details>
              )}

              {spawnKeys.length > 0 && (
                <details open={!!q || activeIn(spawnKeys)} className="border-t border-gray-200">
                  <summary className="cursor-pointer bg-gray-50 px-3 py-1.5 text-xs font-semibold text-gray-500">
                    Spawn tracks ({spawnKeys.length})
                  </summary>
                  <div className="divide-y divide-gray-100">{spawnKeys.map(renderRow)}</div>
                </details>
              )}

              {normalKeys.length + stubKeys.length + spawnKeys.length === 0 && (
                <p className="p-3 text-xs text-gray-400">No tracks match.</p>
              )}
            </div>
          </div>
        )}
      </section>

      {selectedTrack && activeTrackKey && (
        <>
          <div className="border-t border-gray-100" />
          <section className="space-y-4">
            <h3 className={sectionHeading}>Track properties</h3>

            <div className="space-y-1.5">
              <label htmlFor="track-name" className={fieldLabel}>
                Name
              </label>
              <NameInput
                id="track-name"
                value={selectedTrack.name}
                validate={(n) => validateTrackName(n, tracks, activeTrackKey)}
                onCommit={(name) =>
                  updateTrack(activeTrackKey, {
                    name,
                    ...(!selectedTrack.friendlyName ||
                    selectedTrack.friendlyName === selectedTrack.name
                      ? { friendlyName: name }
                      : {}),
                  })
                }
              />
            </div>
            <details className="rounded-md border border-gray-200">
              <summary className="cursor-pointer px-3 py-2 text-xs font-medium text-gray-600 hover:bg-gray-50">
                Friendly name
                <span className="ml-1 font-normal text-gray-400">
                  (optional)
                </span>
              </summary>

              <div className="space-y-1.5 border-t border-gray-100 p-3">
                <label htmlFor="track-friendly-name" className={fieldLabel}>
                  Display name
                </label>
                <input
                  id="track-friendly-name"
                  className={inputClass}
                  value={selectedTrack.friendlyName ?? selectedTrack.name}
                  onChange={(e) =>
                    updateTrack(activeTrackKey, {
                      friendlyName: e.target.value,
                    })
                  }
                  placeholder={selectedTrack.name}
                />
                <p className="text-xs text-gray-400">
                  Name displayed in the exported infrastructure.
                </p>
              </div>
            </details>

            <div className="space-y-1.5">
              <label htmlFor="track-type" className={fieldLabel}>
                Track type
              </label>
              <select
                id="track-type"
                className={inputClass}
                value={selectedTrack.type}
                onChange={(e) =>
                  updateTrack(activeTrackKey, {
                    type: e.target.value as TrackType,
                  })
                }
              >
                {trackTypes.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="track-length" className={fieldLabel}>
                  Length (m)
                </label>
                <input
                  id="track-length"
                  type="number"
                  min="0"
                  className={inputClass}
                  value={selectedTrack.length}
                  onChange={(e) =>
                    updateTrack(activeTrackKey, {
                      length: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="track-speed" className={fieldLabel}>
                  Max speed (km/h)
                </label>
                <input
                  id="track-speed"
                  type="number"
                  min="0"
                  className={inputClass}
                  value={selectedTrack.maxSpeed}
                  onChange={(e) =>
                    updateTrack(activeTrackKey, {
                      maxSpeed: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                />
              </div>
              {(() => {
                const lzbOn = selectedTrack.lzb ?? false;
                return (
                  <div
                    className={`rounded-md border col-span-full p-3 space-y-3 transition-colors ${
                      lzbOn
                        ? "border-blue-200 bg-blue-50/40"
                        : "border-gray-200"
                    }`}
                  >
                    <label
                      htmlFor="track-lzb"
                      className="flex cursor-pointer items-center justify-between gap-3"
                    >
                      <span>
                        <span className="block text-xs font-semibold text-gray-700">
                          LZB
                        </span>
                      </span>
                      <input
                        id="track-lzb"
                        type="checkbox"
                        checked={lzbOn}
                        onChange={(e) =>
                          updateTrack(activeTrackKey, {
                            lzb: e.target.checked,
                            lzbSpeed:
                              selectedTrack.lzbSpeed ?? selectedTrack.maxSpeed,
                          })
                        }
                        className="h-4 w-4 shrink-0 accent-blue-600"
                      />
                    </label>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="track-lzb-speed"
                        className={`${fieldLabel} ${lzbOn ? "" : "opacity-50"}`}
                      >
                        Max speed LZB (km/h)
                      </label>
                      <input
                        id="track-lzb-speed"
                        type="number"
                        min="0"
                        disabled={!lzbOn}
                        className={`${inputClass} disabled:bg-gray-50 disabled:text-gray-400`}
                        value={selectedTrack.lzbSpeed ?? ""}
                        onChange={(e) =>
                          updateTrack(activeTrackKey, {
                            lzbSpeed: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                      />
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="logical-group" className={fieldLabel}>
                Logical group
              </label>
              <input
                id="logical-group"
                className={inputClass}
                value={selectedTrack.logicalGroup}
                onChange={(e) =>
                  updateTrack(activeTrackKey, { logicalGroup: e.target.value })
                }
                placeholder="Group name"
              />
            </div>

            {(selectedTrack.type === "SpawnPoint" ||
              selectedTrack.type === "SpawnPointWithBell") && (
              <div className="space-y-1.5">
                <label htmlFor="spawn-direction" className={fieldLabel}>
                  Spawn direction
                </label>
                <select
                  id="spawn-direction"
                  className={inputClass}
                  value={selectedTrack.spawnDirection ?? "Left"}
                  onChange={(e) =>
                    updateTrack(activeTrackKey, {
                      spawnDirection: e.target.value as "Left" | "Right",
                    })
                  }
                >
                  <option value="Left">Left</option>
                  <option value="Right">Right</option>
                </select>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

/* ----------------------------- Entities ----------------------------- */

function summarize(infra: Infra, kind: EntityKind, key: string): string {
  if (kind === "signal") {
    const s = infra.signals[key];
    return s ? `${s.signalTypeName} · type ${s.type} · ${s.maxSpeed} km/h` : "";
  }
  if (kind === "distant") {
    const d = infra.distantSignals?.[key];
    if (!d) return "";
    const track = infra.tracks[d.assignedTrack]?.name ?? "missing track";
    return `type ${d.type} · ${d.distanceFromSignal} m · ${track}${d.isRepeater ? " · repeater" : ""}`;
  }
  if (kind === "end") {
    const e = infra.endbuttons[key];
    return e ? `type ${e.type}` : "";
  }
  const w = infra.switches[key];
  return w
    ? `${w.speedNormal}/${w.speedReverse} km/h · stub ${infra.tracks[w.stubTrack]?.name ?? "missing"}`
    : "";
}

function EntityTab({
  kind,
  infra,
  setInfra,
  usage,
  onDelete,
  selectedKey,
  onSelect,
}: {
  kind: EntityKind;
  infra: Infra;
  setInfra: React.Dispatch<React.SetStateAction<Infra>>;
  usage: Record<string, number>;
  onDelete: (kind: EntityKind, key: string) => void;
  selectedKey: string | null;
  onSelect: (key: string) => void;
}) {
  const registry = (infra[REGISTRY[kind]] ?? {}) as Record<
    string,
    { name: string }
  >;
  const rows = Object.entries(registry).sort(([, a], [, b]) => byName(a, b));
  const activeKey =
    selectedKey && registry[selectedKey] ? selectedKey : (rows[0]?.[0] ?? null);

  const handleDelete = (key: string) => {
    const name = registry[key].name;
    if (
      kind === "switch" &&
      !window.confirm(`Delete switch ${name}? Its stub track is deleted too.`)
    )
      return;
    onDelete(kind, key);
  };

  if (rows.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-gray-300 p-5 text-center">
        <p className="text-sm text-gray-500">No {ENTITY_PLURAL[kind]} yet.</p>
        <p className="mt-1 text-xs text-gray-400">
          Select a tile with a matching sprite in Panel mode and create it in
          the Infrastructure tab.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="overflow-hidden rounded-md border border-gray-200">
        <div className="divide-y divide-gray-100">
          {rows.map(([key, entity]) => {
            const used = usage[`${kind}:${key}`] ?? 0;
            return (
              <div
                key={key}
                className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-3 py-2.5 transition-colors ${
                  activeKey === key ? "bg-blue-50" : "hover:bg-gray-50"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelect(key)}
                  className="min-w-0 text-left"
                >
                  <span className="block truncate text-sm font-medium text-gray-800">
                    {entity.name}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-gray-400">
                    {summarize(infra, kind, key)}
                  </span>
                </button>
                <div className="flex items-center gap-2">
                  {used === 0 && (
                    <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                      unplaced
                    </span>
                  )}
                  {used > 1 && (
                    <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                      on {used} tiles
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDelete(key)}
                    aria-label={`Delete ${entity.name}`}
                    title={`Delete ${entity.name}`}
                    className="rounded px-1.5 py-1 text-gray-400 hover:bg-red-50 hover:text-red-600"
                  >
                    ×
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {activeKey && (
        <>
          <div className="border-t border-gray-100" />
          <EntityForm
            key={`${kind}:${activeKey}`}
            infra={infra}
            setInfra={setInfra}
            kind={kind}
            entityKey={activeKey}
          />
        </>
      )}
    </div>
  );
}
