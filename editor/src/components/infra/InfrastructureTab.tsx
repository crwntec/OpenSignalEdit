import { useState } from "react";
import type {
  EntityInit,
  EntityKind,
  EntityRef,
  Infra,
  Panel,
  PlatformLocation,
  SelectedTile,
  Tile,
} from "../../types";
import { REGISTRY } from "../../core/infra/entities";
import { type SpriteInfo } from "../../core/infra/spriteInfo";
import EntityForm from "./EntityForm";
import { tileSlots } from "../../core/infra/slots";
import { releaseSpawn, createSpawn } from "../../core/infra/neighbours";
import { sbetSlotCount, SBET_MAX } from "../../core/infra/steering";
import PlatformAssign from "../assign/PlatformAssign";

interface InfrastructureTabProps {
  infra: Infra;
  panel: Panel;
  locations: PlatformLocation[];
  onLocationsChange: (l: PlatformLocation[]) => void;
  setInfra: React.Dispatch<React.SetStateAction<Infra>>;
  selected: SelectedTile;
  updateTile: (updater: (tile: Tile) => Tile) => void;
  /** Already bound to the selected tile's coordinates by PanelEditor. */
  onCreateEntity: (init: EntityInit, trackKey?: string) => void;
  neighbours: string[];
  nearbyTracks: string[];
}

const sectionHeading =
  "text-xs font-bold text-gray-400 uppercase tracking-widest";
const fieldLabel = "text-xs font-medium text-gray-500";
const inputClass =
  "w-full min-w-0 cursor-pointer rounded border border-gray-200 bg-white px-2 py-1.5 text-xs text-gray-700 outline-none transition-colors focus:border-blue-400 focus:ring-1 focus:ring-blue-100";

const KIND_LABEL: Record<EntityKind, string> = {
  signal: "Signal",
  distant: "Distant Signal",
  end: "End button",
  switch: "Switch",
};
const KINDS: EntityKind[] = ["signal", "distant", "end", "switch"];

// Accepts whatever spriteInfo returns, so it works with a loosely typed direction too.
const asDir = (d: unknown): "L" | "R" | null =>
  d === "L" || d === "R" ? d : null;

type Slot = {
  sprite: string;
  info: SpriteInfo;
  kind: EntityKind;
  /** n-th sprite of this kind on the tile; matches the n-th ref of this kind. */
  index: number;
  ref?: EntityRef;
};

const entityName = (infra: Infra, ref: EntityRef) =>
  (infra[REGISTRY[ref.kind]] as Record<string, { name: string }>)[ref.key]
    ?.name;

function mismatchWarnings(infra: Infra, ref: EntityRef, info: SpriteInfo) {
  const dir = asDir(info.direction);
  const out: string[] = [];
  if (ref.kind === "signal") {
    const s = infra.signals[ref.key];
    if (s && dir && s.type !== dir)
      out.push(`Sprite faces ${dir}, but the signal's type is ${s.type}.`);
    if (s && info.signalTypeName && s.signalTypeName !== info.signalTypeName)
      out.push(`Sprite suggests kind ${info.signalTypeName}.`);
  }
  if (ref.kind === "end") {
    const e = infra.endbuttons[ref.key];
    if (e && dir && e.type !== dir) out.push(`Sprite suggests type ${dir}.`);
  }
  return out;
}

export function InfrastructureTab({
  infra,
  panel,
  locations,
  onLocationsChange,
  setInfra,
  selected,
  updateTile,
  onCreateEntity,
  neighbours,
  nearbyTracks,
}: InfrastructureTabProps) {
  const [filter, setFilter] = useState("");
  const trackKey = selected.tile.infra.track;
  const track = trackKey ? infra.tracks[trackKey] : undefined;
  const dangling = trackKey !== undefined && !track;

  const stubKeys = new Set(
    Object.values(infra.switches).map((s) => s.stubTrack),
  );
  const nearby = new Set(nearbyTracks);
  const q = filter.trim().toLowerCase();

  const visible = Object.entries(infra.tracks)
    // spawn tracks are managed through the neighbour selector below
    .filter(([key, t]) => key === trackKey || !t.neighbour)
    .filter(
      ([key, t]) => key === trackKey || !q || t.name.toLowerCase().includes(q),
    )
    .sort(([, a], [, b]) =>
      a.name.localeCompare(b.name, undefined, { numeric: true }),
    );

  const nearbyOpts = visible.filter(([k]) => nearby.has(k));
  const stubOpts = visible.filter(([k]) => !nearby.has(k) && stubKeys.has(k));
  const trackOpts = visible.filter(([k]) => !nearby.has(k) && !stubKeys.has(k));
  const showFilter = Object.keys(infra.tracks).length > 12;

  const optGroup = (label: string, list: typeof visible) =>
    list.length > 0 && (
      <optgroup label={label}>
        {list.map(([key, t]) => (
          <option key={key} value={key}>
            {t.name}
          </option>
        ))}
      </optgroup>
    );
  const hasArrow = selected.tile.layers.some((l) => l.sprite.includes("arrow"));

  const setNeighbour = (name: string) => {
    // Release the tile's current spawn track first, so numbering closes up
    const next =
      track?.neighbour && trackKey ? releaseSpawn(infra, trackKey) : infra;

    if (!name) {
      setInfra(next);
      updateTile((t) => {
        const { track: _old, ...rest } = t.infra;
        return { ...t, infra: rest };
      });
      return;
    }
    const created = createSpawn(next, name);
    setInfra(created.infra);
    updateTile((t) => ({ ...t, infra: { ...t.infra, track: created.key } }));
  };
  // Tiles store the stable key; the dropdown shows the name.
  const assign = (key: string) =>
    updateTile((tile) => {
      const { track: _old, ...rest } = tile.infra;
      return { ...tile, infra: key ? { ...rest, track: key } : rest };
    });
  const bind = (ref: EntityRef) =>
    updateTile((tile) => {
      // A switch owns its stub track; binding it puts the tile back on that track
      const stub =
        ref.kind === "switch" ? infra.switches[ref.key]?.stubTrack : undefined;
      return {
        ...tile,
        infra: {
          ...tile.infra,
          entities: [...(tile.infra.entities ?? []), ref],
          ...(stub ? { track: stub } : {}),
        },
      };
    });
  const unbind = (ref: EntityRef) =>
    updateTile((tile) => ({
      ...tile,
      infra: {
        ...tile.infra,
        entities: (tile.infra.entities ?? []).filter(
          (r) => !(r.kind === ref.kind && r.key === ref.key),
        ),
      },
    }));

  // Pair the tile's entity-role sprites with its entity refs, per kind, in order.
  const refs = selected.tile.infra.entities ?? [];
  const slots = tileSlots(selected.tile);
  // Refs with no sprite left to belong to (the sprite layer was changed or removed).
  const orphans = KINDS.flatMap((kind) =>
    refs
      .filter((r) => r.kind === kind)
      .slice(slots.filter((s) => s.kind === kind).length),
  );
  const sbetN = sbetSlotCount(selected.tile);
  const sbet = selected.tile.infra.sbet ?? [];
  const sbetUsed = new Set(sbet.slice(0, sbetN).filter(Boolean));
  const signalOpts = Object.entries(infra.signals).sort(([, a], [, b]) =>
    a.name.localeCompare(b.name, undefined, { numeric: true }),
  );
  const setSbet = (i: number, key: string) =>
    updateTile((t) => {
      const next = Array.from(
        { length: SBET_MAX },
        (_, j) => t.infra.sbet?.[j] ?? null,
      );
      next[i] = key || null;
      return { ...t, infra: { ...t.infra, sbet: next } };
    });
  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-5 text-sm">
      <section className="space-y-3">
        <h3 className={sectionHeading}>Track</h3>

        <div className="space-y-1.5">
          <label htmlFor="tile-track" className={fieldLabel}>
            Belongs to
          </label>
          {showFilter && (
            <input
              className={inputClass}
              placeholder="Filter tracks…"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          )}
          <select
            id="tile-track"
            className={inputClass}
            value={trackKey ?? ""}
            onChange={(e) => assign(e.target.value)}
          >
            <option value="">None</option>
            {dangling && (
              <option value={trackKey}>Missing track ({trackKey})</option>
            )}
            {optGroup("Nearby", nearbyOpts)}
            {optGroup("Switch stubs", stubOpts)}
            {optGroup("Tracks", trackOpts)}
          </select>
          {track && (
            <p className="text-xs text-gray-400">
              {track.type}, {track.length} m, {track.maxSpeed} km/h. Edit in
              Infra mode.
            </p>
          )}
          {hasArrow && (
            <div className="space-y-1.5 pt-2">
              <label htmlFor="tile-neighbour" className={fieldLabel}>
                Neighbour spawn track
              </label>
              <select
                id="tile-neighbour"
                className={inputClass}
                value={track?.neighbour ?? ""}
                onChange={(e) => setNeighbour(e.target.value)}
              >
                <option value="">None</option>
                {neighbours.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
              {track?.neighbour && (
                <p className="text-xs text-gray-400">
                  Creates track {track.name}.
                </p>
              )}
              {neighbours.length === 0 && (
                <p className="text-xs text-amber-700">
                  Add neighbours in Layout settings, Neighbours tab.
                </p>
              )}
            </div>
          )}
          {dangling && (
            <p className="text-xs text-red-600">
              This tile points at a track that no longer exists.
            </p>
          )}
        </div>
      </section>

      <div className="border-t border-gray-100" />
      {sbetN > 0 && (
        <>
          <section className="space-y-3">
            <h3 className={sectionHeading}>SBET group</h3>
            {Array.from({ length: sbetN }, (_, i) => {
              const k = sbet[i] ?? "";
              const missing = k !== "" && !infra.signals[k];
              return (
                <div key={i} className="space-y-1.5">
                  <label htmlFor={`sbet-${i}`} className={fieldLabel}>
                    Light {i + 1}
                  </label>
                  <select
                    id={`sbet-${i}`}
                    className={inputClass}
                    value={k}
                    onChange={(e) => setSbet(i, e.target.value)}
                  >
                    <option value="">None</option>
                    {missing && <option value={k}>Missing signal</option>}
                    {signalOpts
                      .filter(
                        ([key, s]) =>
                          (key === k || !sbetUsed.has(key)) && s.steering,
                      )
                      .map(([key, s]) => (
                        <option key={key} value={key}>
                          {s.name}
                        </option>
                      ))}
                  </select>
                </div>
              );
            })}
          </section>
          <div className="border-t border-gray-100" />
        </>
      )}
      <section className="space-y-3">
        <h3 className={sectionHeading}>Entities</h3>

        {slots.length === 0 && orphans.length === 0 && (
          <p className="text-xs text-gray-400">
            No signal, distant signal, end button or switch sprite on this tile.
            Add one in the Layers tab to create its entity here.
          </p>
        )}

        {slots.map((slot) => (
          <EntitySlot
            key={`${slot.kind}-${slot.index}-${slot.sprite}`}
            slot={slot}
            infra={infra}
            setInfra={setInfra}
            canCreate={
              slot.index === refs.filter((r) => r.kind === slot.kind).length &&
              (slot.kind !== "distant" || !!track)
            }
            onCreate={onCreateEntity}
            onBind={bind}
            boundKeys={refs
              .filter((r) => r.kind === slot.kind)
              .map((r) => r.key)}
            onUnbind={() => slot.ref && unbind(slot.ref)}
            trackKey={trackKey}
          />
        ))}

        {orphans.map((ref) => (
          <Card
            key={`orphan-${ref.kind}-${ref.key}`}
            title={`${KIND_LABEL[ref.kind]} ${entityName(infra, ref) ?? "(missing)"}`}
            subtitle="No matching sprite on this tile"
            action={
              <button
                type="button"
                onClick={() => unbind(ref)}
                className="text-xs font-semibold text-blue-600 hover:underline"
              >
                Unbind
              </button>
            }
          >
            <p className="text-xs text-amber-700">
              The sprite for this entity was removed or changed. Unbind it, or
              restore the sprite.
            </p>
          </Card>
        ))}
      </section>
      <div className="border-t border-gray-100" />
      <section className="space-y-2">
        <h3 className={sectionHeading}>Platforms</h3>
        <PlatformAssign
          cells={[{ x: selected.x, y: selected.y }]}
          panel={panel}
          infra={infra}
          locations={locations}
          onChange={onLocationsChange}
        />
      </section>
    </div>
  );
}

function EntitySlot({
  slot,
  infra,
  setInfra,
  canCreate,
  onCreate,
  onBind,
  boundKeys,
  onUnbind,
  trackKey,
}: {
  slot: Slot;
  infra: Infra;
  setInfra: React.Dispatch<React.SetStateAction<Infra>>;
  canCreate: boolean;
  onCreate: (init: EntityInit, trackKey?: string) => void;
  onBind: (ref: EntityRef) => void;
  boundKeys: string[];
  onUnbind: () => void;
  trackKey?: string;
}) {
  const { kind, info, sprite, ref } = slot;
  const dir = asDir(info.direction);
  const [type, setType] = useState<"L" | "R">(dir ?? "R");
  const label = KIND_LABEL[kind];

  if (ref) {
    if (entityName(infra, ref) === undefined) {
      return (
        <Card
          title={`${label} (missing)`}
          subtitle={sprite}
          action={
            <button
              type="button"
              onClick={onUnbind}
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              Unbind
            </button>
          }
        >
          <p className="text-xs text-red-600">
            This tile references a {label.toLowerCase()} that no longer exists.
          </p>
        </Card>
      );
    }
    const warnings = mismatchWarnings(infra, ref, info);
    return (
      <Card
        title={label}
        subtitle={sprite}
        action={
          <button
            type="button"
            onClick={onUnbind}
            title="Detach from this tile; the entity stays in the Infra list"
            className="text-xs font-semibold text-blue-600 hover:underline"
          >
            Unbind
          </button>
        }
      >
        {warnings.map((w) => (
          <p key={w} className="text-xs text-amber-700">
            {w}
          </p>
        ))}
        <EntityForm
          key={`${ref.kind}:${ref.key}`}
          infra={infra}
          setInfra={setInfra}
          kind={ref.kind}
          entityKey={ref.key}
        />
      </Card>
    );
  }

  const init: EntityInit =
    kind === "signal"
      ? {
          kind: "signal",
          type,
          classification: info.role === "combined" ? "DECombined" : undefined,
          signalTypeName: info.signalTypeName ?? undefined,
        }
      : kind === "distant"
        ? {
            kind: "distant",
            type,
            repeater: sprite.includes("double"),
          }
        : kind === "end"
          ? { kind: "end", type }
          : { kind: "switch" };

  const registry = (infra[REGISTRY[kind]] ?? {}) as Record<
    string,
    { name: string }
  >;
  const candidates = Object.entries(registry)
    .filter(([key]) => !boundKeys.includes(key))
    .sort(([, a], [, b]) =>
      a.name.localeCompare(b.name, undefined, { numeric: true }),
    );
  return (
    <Card title={`${label} (not created)`} subtitle={sprite}>
      {kind !== "switch" && (
        <div className="space-y-1.5">
          <label
            htmlFor={`create-type-${sprite}-${slot.index}`}
            className={fieldLabel}
          >
            Type
          </label>
          <select
            id={`create-type-${sprite}-${slot.index}`}
            className={inputClass}
            value={type}
            disabled={dir !== null}
            onChange={(e) => setType(e.target.value as "L" | "R")}
          >
            <option value="L">L (left)</option>
            <option value="R">R (right)</option>
          </select>
          {dir === null && (
            <p className="text-xs text-amber-700">
              Direction not recognised from the sprite name. Choose it.
            </p>
          )}
        </div>
      )}
      {canCreate && candidates.length > 0 && (
        <div className="space-y-1.5">
          <label
            htmlFor={`bind-${sprite}-${slot.index}`}
            className={fieldLabel}
          >
            Bind existing {label.toLowerCase()}
          </label>
          <select
            id={`bind-${sprite}-${slot.index}`}
            className={inputClass}
            value=""
            onChange={(e) =>
              e.target.value && onBind({ kind, key: e.target.value })
            }
          >
            <option value="">Choose…</option>
            {candidates.map(([key, ent]) => (
              <option key={key} value={key}>
                {ent.name}
              </option>
            ))}
          </select>
        </div>
      )}
      <button
        type="button"
        disabled={!canCreate}
        onClick={() => onCreate(init, trackKey)}
        className="w-full rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-gray-300"
      >
        Create {label.toLowerCase()}
      </button>
      {!canCreate && (
        <p className="text-xs text-gray-400">
          Create the earlier {label.toLowerCase()} on this tile first.
        </p>
      )}
      {kind === "distant" && !trackKey && (
        <p className="text-xs text-amber-700">
          Assign a valid track to this tile before creating its distant signal.
        </p>
      )}
    </Card>
  );
}

function Card({
  title,
  subtitle,
  action,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-3 rounded border border-gray-200 bg-white p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="text-xs font-semibold text-gray-700">{title}</h4>
          {subtitle && (
            <p className="truncate font-mono text-[10px] text-gray-400">
              {subtitle}
            </p>
          )}
        </div>
        {action}
      </div>
      {children}
    </div>
  );
}
