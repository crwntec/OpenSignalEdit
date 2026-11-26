import { useEffect, useState } from "react";
import { DEFAULT_NEIGHBOUR_PROPS, NEIGHBOUR_PROP_FIELDS, type Infra, type Neighbour, type NeighbourTrackProps, type Panel, type Settings, type Track } from "../../types";
import { validateNeighbourName, spawnTracks, validateAbbreviation } from "../../core/infra/neighbours";
import { DEFAULT_BRANDING, validExeName, validFolder } from "../../core/files/branding";
import BrandingTab from "./BrandingTab";
import LocationsTab from "./LocationsTab";
import GameTab from "./GameTab";
import { getHostSettings, type HostSettings } from "../../core/host";

type TabId = "general" | "tiles" | "neighbours" | "locations" | "simulation" | "branding" | "game";

const TABS:  { id: TabId; label: string }[] = [
  { id: "general", label: "General" },
  { id: "tiles", label: "Tile layout" },
  { id: "neighbours", label: "Neighbours" },
  { id: "locations", label: "Locations" },
  { id: "simulation", label: "Simulation" },
  { id: "branding", label: "Branding" },
];
const GAME_TAB: { id: TabId; label: string } = { id: "game", label: "Game" };

const fieldLabel = "text-xs font-medium text-gray-500";
const inputClass =
  "w-full min-w-0 rounded border border-gray-200 bg-white px-2 py-1.5 text-xs text-gray-700 outline-none transition-colors focus:border-blue-400 focus:ring-1 focus:ring-blue-100";
const MAX_SIZE = 200;

interface Props {
  settings: Settings;
  panel: Panel;
  infra: Infra;
  panelSize: { width: number; height: number };
  onSave: (settings: Settings) => void;
  onResize: (width: number, height: number) => void;
  onClose: () => void;
  neighbours: Neighbour[];
  onAddNeighbour: (n: Neighbour) => void;
  onSetNeighbourAbbr: (name: string, abbreviation: string) => void;
  onRenameNeighbour: (from: string, to: string) => void;
  onDeleteNeighbour: (name: string) => void;
  onPatchSpawn: (trackKey: string, patch: Partial<NeighbourTrackProps>) => void;
}

export default function SettingsModal({
  settings,
  panel,
  infra,
  panelSize,
  onSave,
  onResize,
  onClose,
  neighbours,
  onAddNeighbour,
  onDeleteNeighbour,
  onSetNeighbourAbbr,
  onRenameNeighbour,
  onPatchSpawn
}: Props) {
  // Edits stay in a draft until Save. The modal is mounted only while open,
  // so the draft starts fresh every time.
  const [tab, setTab] = useState<TabId>("general");
  // Only the desktop app has a Game tab (machine paths, saved right away).
  const [host, setHost] = useState<HostSettings | null>(null);
  useEffect(() => {
    let cancelled = false;
    getHostSettings().then((h) => { if (!cancelled) setHost(h); });
    return () => { cancelled = true; };
  }, []);
  const tabs = host ? [...TABS, GAME_TAB] : TABS;
  const [draft, setDraft] = useState<Settings>(settings);
  const [size, setSize] = useState(panelSize);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const patch = (changes: Partial<Settings>) =>
    setDraft((d) => ({ ...d, ...changes }));

  const sizeValid = (n: number) =>
    Number.isInteger(n) && n >= 1 && n <= MAX_SIZE;
  const sizeOk = sizeValid(size.width) && sizeValid(size.height);
  const dateOk = (() => {
    const { year, month, day, hour, minute } = draft;
    if ([year, month, day, hour, minute].some(Number.isNaN)) return false;
    const d = new Date(Date.UTC(year, month - 1, day, hour, minute));
    return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
  })();
  const branding = draft.branding ?? DEFAULT_BRANDING;
  const brandingOk = !branding.enabled ||
    (branding.name.trim() !== "" && validFolder(branding.folder) && validExeName(branding.exeName ?? ""));
  const shrinking =
    size.width < panelSize.width || size.height < panelSize.height;

  const save = () => {
    if (!sizeOk || !dateOk || !brandingOk) return;
    onSave(draft);
    if (size.width !== panelSize.width || size.height !== panelSize.height)
      onResize(size.width, size.height);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Layout settings"
        className="flex h-128 w-4xl max-w-[95vw] flex-col overflow-hidden rounded-lg bg-white shadow-xl"
      >
        <div className="flex h-12 shrink-0 items-center justify-between border-b bg-gray-50 px-4">
          <h2 className="font-bold text-gray-800">Layout settings</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded px-2 py-1 text-gray-400 hover:bg-gray-200 hover:text-gray-700"
          >
            ×
          </button>
        </div>

        <div className="flex min-h-0 flex-1">
          <nav className="w-40 shrink-0 space-y-0.5 border-r bg-gray-50 p-2">
            {tabs.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`w-full rounded px-3 py-2 text-left text-xs ${
                  tab === id
                    ? "bg-blue-50 font-semibold text-blue-700"
                    : "text-gray-600 hover:bg-gray-100"
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="min-w-0 flex-1 overflow-y-auto p-5">
            {tab === "general" && (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="ls-station" className={fieldLabel}>
                    Station name
                  </label>
                  <input
                    id="ls-station"
                    className={inputClass}
                    value={draft.stationName}
                    onChange={(e) => patch({ stationName: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="ls-abbr" className={fieldLabel}>
                    Station Abbreviation
                  </label>
                  <input
                    id="ls-abbr"
                    className={inputClass}
                    value={draft.stationAbbr}
                    onChange={(e) => patch({ stationAbbr: e.target.value })}
                  />
                </div>
              </div>
            )}

            {tab === "tiles" && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  {(["width", "height"] as const).map((dim) => (
                    <div key={dim} className="space-y-1.5">
                      <label htmlFor={`ls-${dim}`} className={fieldLabel}>
                        {dim === "width" ? "Width" : "Height"} (tiles)
                      </label>
                      <input
                        id={`ls-${dim}`}
                        type="number"
                        min={1}
                        max={MAX_SIZE}
                        className={inputClass}
                        value={Number.isNaN(size[dim]) ? "" : size[dim]}
                        onChange={(e) =>
                          setSize((s) => ({
                            ...s,
                            [dim]: e.target.valueAsNumber,
                          }))
                        }
                      />
                    </div>
                  ))}
                </div>
                {!sizeOk && (
                  <p className="text-xs text-red-600">
                    Enter whole numbers from 1 to {MAX_SIZE}.
                  </p>
                )}
                {sizeOk && shrinking && (
                  <p className="text-xs text-amber-700">
                    Shrinking the grid deletes the tiles outside the new size.
                  </p>
                )}
              </div>
            )}

            {tab === "neighbours" && (
              <NeighboursTab
                neighbours={neighbours}
                infra={infra}
                onAdd={onAddNeighbour}
                onRename={onRenameNeighbour}
                onSetAbbr={onSetNeighbourAbbr}
                onDelete={onDeleteNeighbour}
                onPatch={onPatchSpawn}
              />
            )}

            {tab === "simulation" && (
              <div className="space-y-4">
                <p className="text-xs text-gray-400">Simulation start date and time (simManifest).</p>
                <div className="grid grid-cols-5 gap-3">
                  {([
                    ["year", "Year", 1900, 2100],
                    ["month", "Month", 1, 12],
                    ["day", "Day", 1, 31],
                    ["hour", "Hour", 0, 23],
                    ["minute", "Minute", 0, 59],
                  ] as const).map(([k, label, min, max]) => (
                    <div key={k} className="space-y-1.5">
                      <label htmlFor={`ls-${k}`} className={fieldLabel}>{label}</label>
                      <input
                        id={`ls-${k}`} type="number" min={min} max={max} className={inputClass}
                        value={Number.isNaN(draft[k]) ? "" : draft[k]}
                        onChange={(e) => {
                          const v = e.target.valueAsNumber;
                          patch({ [k]: Number.isNaN(v) ? NaN : Math.min(max, Math.max(min, Math.round(v))) });
                        }}
                      />
                    </div>
                  ))}
                </div>
                {!dateOk && <p className="text-xs text-red-600">That date does not exist.</p>}
              </div>
            )}
            {tab === "game" && host && <GameTab host={host} onChange={setHost} />}
            {tab === "branding" && (
              <BrandingTab branding={branding} onChange={(b) => patch({ branding: b })} />
            )}
            {tab === "locations" && (
              <LocationsTab
                locations={draft.locations ?? []}
                onChange={(locations) => patch({ locations })}
                panel={panel}
                infra={infra}
              />
            )}
          </div>
        </div>

        <div className="flex shrink-0 justify-end gap-2 border-t bg-gray-50 px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-100"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={!sizeOk || !dateOk || !brandingOk}
            className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-gray-300"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}

function NeighboursTab({ neighbours, infra, onAdd, onRename, onSetAbbr, onDelete, onPatch }: {
  neighbours: Neighbour[]; infra: Infra;
  onAdd: (n: Neighbour) => void;
  onRename: (from: string, to: string) => void;
  onSetAbbr: (name: string, abbr: string) => void;
  onDelete: (name: string) => void;
  onPatch: (trackKey: string, patch: Partial<NeighbourTrackProps>) => void;
}) {
  const [newName, setNewName] = useState("");
  const [newAbbr, setNewAbbr] = useState("");
  const [abbrTouched, setAbbrTouched] = useState(false);
  const names = neighbours.map((n) => n.name);
   const abbrs = neighbours.map((n) => n.abbreviation).filter(Boolean);
  const nameError = newName ? validateNeighbourName(newName, names) : null;
  const abbrError = newAbbr ? validateAbbreviation(newAbbr, abbrs) : null;
  const canAdd = !!newName && !!newAbbr && !nameError && !abbrError;

  return (
    <div className="space-y-4">
      <p className="text-xs text-gray-400">
        Neighbours own the spawn tracks (SPAWN_&lt;NAME&gt;_&lt;n&gt;). Assign them from a
        tile's Infrastructure tab on any tile with an arrow sprite.
      </p>

      <div className="space-y-2">
        {neighbours.length === 0 && <p className="text-sm text-gray-500">No neighbours yet.</p>}
        {neighbours.map((n) => (
          <NeighbourRow
            key={n.name}
            neighbour={n}
            otherNames={names.filter((x) => x !== n.name)}
            otherAbbrs={abbrs.filter((x) => x !== n.abbreviation)}
            onRename={(to) => onRename(n.name, to)}
            onSetAbbr={(a) => onSetAbbr(n.name, a)}
            onDelete={() => onDelete(n.name)}
            onPatch={onPatch}
            tracks={spawnTracks(infra, n.name)}
          />
        ))}
      </div>

      <div className="space-y-1.5">
        <span className={fieldLabel}>Add neighbour</span>
        <div className="grid grid-cols-[minmax(0,1fr)_7rem_auto] gap-2">
          <input
            className={inputClass} value={newName} placeholder="WEST" aria-label="Neighbour name"
            onChange={(e) => {
              const v = e.target.value.toUpperCase();
              setNewName(v);
              if (!abbrTouched) setNewAbbr(v.replace(/[^A-Z0-9]/g, "").slice(0, 4));
            }}
          />
          <input
            className={inputClass} value={newAbbr} placeholder="WST" aria-label="Abbreviation"
            onChange={(e) => { setAbbrTouched(true); setNewAbbr(e.target.value.toUpperCase()); }}
          />
          <button
            type="button" disabled={!canAdd}
            onClick={() => {
              onAdd({ name: newName, abbreviation: newAbbr });
              setNewName(""); setNewAbbr(""); setAbbrTouched(false);
            }}
            className="shrink-0 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-gray-300"
          >
            Add
          </button>
        </div>
        {nameError && <p className="text-xs text-red-600">{nameError}</p>}
        {abbrError && <p className="text-xs text-red-600">{abbrError}</p>}
      </div>
    </div>
  );
}

function NeighbourRow({ neighbour, otherNames, otherAbbrs, onRename, onSetAbbr, onDelete, tracks, onPatch }: {
  neighbour: Neighbour; otherNames: string[]; otherAbbrs: string[];
  onRename: (to: string) => void; onSetAbbr: (a: string) => void; onDelete: () => void;
  tracks: [string, Track][];
  onPatch: (trackKey: string, patch: Partial<NeighbourTrackProps>) => void;
}) {
  const { name, abbreviation } = neighbour;
  const [draft, setDraft] = useState(name);
  const [abbrDraft, setAbbrDraft] = useState(abbreviation);
  const nameError = draft === name ? null : validateNeighbourName(draft, otherNames);
  const abbrError = abbrDraft === abbreviation ? null : validateAbbreviation(abbrDraft, otherAbbrs);

  const commitName = () => {
    if (draft === name) return;
    if (nameError) setDraft(name); else onRename(draft);
  };
  const commitAbbr = () => {
    if (abbrDraft === abbreviation) return;
    if (abbrError) setAbbrDraft(abbreviation); else onSetAbbr(abbrDraft);
  };

  return (
    <div className="rounded-md border border-gray-200 p-3">
      <div className="grid grid-cols-[minmax(0,1fr)_7rem_auto] items-center gap-2">
        <input className={inputClass} value={draft} aria-label="Name"
          onChange={(e) => setDraft(e.target.value.toUpperCase())}
          onBlur={commitName} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
        <input className={inputClass} value={abbrDraft} aria-label="Abbreviation"
          onChange={(e) => setAbbrDraft(e.target.value.toUpperCase())}
          onBlur={commitAbbr} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
        <button type="button" onClick={onDelete} aria-label={`Delete ${name}`}
          className="rounded px-1.5 py-1 text-gray-400 hover:bg-red-50 hover:text-red-600">×</button>
      </div>
      {nameError && <p className="mt-1 text-xs text-red-600">{nameError}</p>}
      {abbrError && <p className="mt-1 text-xs text-red-600">{abbrError}</p>}

      <p className="mt-1 font-mono text-xs text-gray-400">
        {tracks.length} spawn track{tracks.length === 1 ? "" : "s"}
      </p>

      {tracks.map(([key, t]) => {
        const props = { ...DEFAULT_NEIGHBOUR_PROPS, ...t.neighbourProps };
        return (
          <details key={key} className="mt-2 rounded border border-gray-200">
            <summary className="cursor-pointer px-2 py-1.5 font-mono text-xs text-gray-700 hover:bg-gray-50">
              {t.name}
            </summary>
            <div className="grid grid-cols-1 gap-1.5 border-t border-gray-100 p-2">
              {NEIGHBOUR_PROP_FIELDS.map(([field, , label]) => (
                <label key={field} className="flex items-center gap-2 text-xs text-gray-600">
                  <input
                    type="checkbox"
                    checked={props[field]}
                    onChange={(e) => onPatch(key, { [field]: e.target.checked })}
                    className="h-4 w-4 accent-blue-600"
                  />
                  {label}
                </label>
              ))}
            </div>
          </details>
        );
      })}
    </div>
  );
}
