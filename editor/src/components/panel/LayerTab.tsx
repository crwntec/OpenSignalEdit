import { useEffect, useState } from "react";
import type { IconName } from "../../icons";
import {
  type Infra,
  type LayerState,
  type SelectedTile,
  type SpriteCache,
  type Tile,
} from "../../types";
import useGlobalKeyboardShortcut from "../../hooks/useGlobalKeyboardShortcut";
import { isTypingTarget } from "../../core/editing/utils.ts";
import { LayerCard } from "./LayerCard";
import { LayerSearch } from "./LayerSearch";


interface LayerTabProps {
  selected: SelectedTile;
  /** Already bound to the selected tile, so this tab never needs x/y. */
  updateTile: (updater: (tile: Tile) => Tile) => void;
  spriteCache: SpriteCache;
  loadSprite: (spriteName: string) => Promise<void>;
  /** Lets the Inspector pause its tile shortcuts while the search modal is open. */
  onModalOpenChange?: (open: boolean) => void;
  infra: Infra
}

export function LayerTab({
  selected,
  updateTile,
  spriteCache,
  loadSprite,
  onModalOpenChange,
  infra
}: LayerTabProps) {
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isAdding, setIsAdding] = useState(false);

  const layers = selected.tile.layers;

  useEffect(() => {
    onModalOpenChange?.(isSearchOpen);
    return () => onModalOpenChange?.(false);
  }, [isSearchOpen, onModalOpenChange]);

  const openSearch = (adding: boolean) => {
    setIsAdding(adding);
    setIsSearchOpen(true);
  };

  // Layer-only shortcut. Tile-level ones (Delete, arrows, copy/paste) live in Inspector.
  useGlobalKeyboardShortcut(
    [
      {
        keys: [" "],
        handler: (e) => {
          if (editingIndex !== null || isTypingTarget(e)) return false;
          openSearch(true);
          return true;
        },
      },
    ],
    !isSearchOpen,
  );

  // --- layer operations -----------------------------------------------------
  const patchLayer = (idx: number, patch: Partial<LayerState>) =>
    updateTile((t) => ({
      ...t,
      layers: t.layers.map((l, i) => (i === idx ? { ...l, ...patch } : l)),
    }));

  const addLayer = (sprite: IconName) =>
    updateTile((t) => ({ ...t, layers: [...t.layers, { sprite }] }));

  const changeSprite = (sprite: IconName) => {
    if (editingIndex !== null) patchLayer(editingIndex, { sprite });
  };

  const deleteLayer = (idx: number) => {
    setEditingIndex(null);
    updateTile((t) => ({ ...t, layers: t.layers.filter((_, i) => i !== idx) }));
  };

  const moveLayer = (from: number, to: number) => {
    if (to < 0 || to >= layers.length) return;
    if (editingIndex === from) setEditingIndex(to);
    updateTile((t) => {
      const next = [...t.layers];
      [next[from], next[to]] = [next[to], next[from]];
      return { ...t, layers: next };
    });
  };

  const toggleEdit = (idx: number) =>
    setEditingIndex(editingIndex === idx ? null : idx);


  return (
    <>
      <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-gray-400 uppercase tracking-widest">
            Layers
          </h3>
          <button
            onClick={() => openSearch(true)}
            className="text-xs text-blue-600 hover:text-blue-700 font-bold flex items-center gap-1"
          >
            + ADD LAYER
            <span className="text-[10px] bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded font-mono">
              Space
            </span>
          </button>
        </div>

        <div className="space-y-3">
          {layers.map((layer, idx) => (
            <LayerCard
              key={idx}
              idx={idx}
              layer={layer}
              selectedTile={selected}
              editing={editingIndex === idx}
              spriteCache={spriteCache}
              onSave={() => toggleEdit(idx)}
              onDelete={() => deleteLayer(idx)}
              onLayerUp={() => moveLayer(idx, idx - 1)}
              onLayerDown={() => moveLayer(idx, idx + 1)}
              onSelectLayer={() => openSearch(false)}
              onChange={(e) => patchLayer(idx, { trackDescription: e.target.value })}
              onColorChange={(cc) => patchLayer(idx, { colorcode: cc })}
              infra={infra}
                onTrackBindChange={(key) =>
                  updateTile((t) => ({
                    ...t,
                    layers: t.layers.map((l, i) => {
                      if (i !== idx) return l;
                      const { visualTrackBind: _old, ...rest } = l;
                      return key ? { ...rest, visualTrackBind: key } : rest;
                    }),
                  }))
                }
            />
          ))}
        </div>
      </div>

      <LayerSearch
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        onSelectSprite={isAdding ? addLayer : changeSprite}
        spriteCache={spriteCache}
        loadSprite={loadSprite}
      />
    </>
  );
}
