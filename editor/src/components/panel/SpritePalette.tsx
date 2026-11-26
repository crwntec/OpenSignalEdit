import { useEffect, useState } from "react";
import type { SpriteCache } from "../../types";
import type { IconName } from "../../icons";
import { SpritePreview } from "./SpritePreview";
import { LayerSearch } from "./LayerSearch";
import { isTypingTarget } from "../../core/editing/utils";

interface Props {
  pinned: string[];
  recent: string[];
  brush: string | null;
  /** Sprites on the selected tile, offered for one-click pinning. */
  suggest: string[];
  onBrush: (sprite: string | null) => void;
  onPin: (sprite: string) => void;
  onUnpin: (sprite: string) => void;
  spriteCache: SpriteCache;
  loadSprite: (name: string) => Promise<void>;
}

export default function SpritePalette({
  pinned, recent, brush, suggest, onBrush, onPin, onUnpin, spriteCache, loadSprite,
}: Props) {
  const [searchOpen, setSearchOpen] = useState(false);

  // Make sure every sprite shown has a bitmap
  useEffect(() => {
    [...pinned, ...recent].forEach((s) => void loadSprite(s));
  }, [pinned, recent, loadSprite]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (searchOpen || e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e)) return;
      if (e.key === "Escape") return onBrush(null);
      const n = Number(e.key);
      if (n >= 1 && n <= 9 && pinned[n - 1]) onBrush(pinned[n - 1]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pinned, searchOpen, onBrush]);

  const unpinnedSuggestions = suggest.filter((s) => s !== "empty" && !pinned.includes(s));
  const recentOnly = recent.filter((s) => !pinned.includes(s));

  const chip = (s: string, i?: number) => (
    <div key={s} className="group relative shrink-0">
      <button
        type="button"
        title={s}
        onClick={() => onBrush(brush === s ? null : s)}
        className={`flex h-12 w-[78px] items-center justify-center overflow-hidden rounded border bg-gray-500 ${
          brush === s ? "border-blue-500 ring-2 ring-blue-300" : "border-gray-300"
        }`}
      >
        <SpritePreview sprite={s} spriteCache={spriteCache} size={76} />
      </button>
      {i !== undefined && (
        <>
          <span className="pointer-events-none absolute left-1 top-0.5 rounded bg-black/60 px-1 text-[9px] font-bold text-white">
            {i + 1}
          </span>
          <button
            type="button"
            aria-label={`Unpin ${s}`}
            onClick={() => onUnpin(s)}
            className="absolute right-0.5 top-0.5 hidden rounded bg-black/60 px-1 text-[10px] text-white group-hover:block"
          >
            ×
          </button>
        </>
      )}
      {i === undefined && (
        <button
          type="button"
          aria-label={`Pin ${s}`}
          onClick={() => onPin(s)}
          className="absolute right-0.5 top-0.5 hidden rounded bg-black/60 px-1 text-[10px] text-white group-hover:block"
        >
          +
        </button>
      )}
    </div>
  );

  return (
    <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b bg-white px-3 py-2">
      <button
        type="button"
        onClick={() => onBrush(null)}
        className={`shrink-0 rounded border px-2 py-1 text-xs font-semibold ${
          brush === null ? "border-blue-500 bg-blue-50 text-blue-700" : "border-gray-300 text-gray-600"
        }`}
      >
        Select
      </button>

      {pinned.map((s, i) => chip(s, i))}

      <button
        type="button"
        onClick={() => setSearchOpen(true)}
        className="shrink-0 rounded border border-dashed border-gray-300 px-2 py-1 text-xs text-gray-500 hover:bg-gray-50"
      >
        + Pin
      </button>
      {unpinnedSuggestions.length > 0 && (
        <button
          type="button"
          onClick={() => unpinnedSuggestions.forEach(onPin)}
          className="shrink-0 rounded border border-dashed border-gray-300 px-2 py-1 text-xs text-gray-500 hover:bg-gray-50"
        >
          Pin from selected tile ({unpinnedSuggestions.length})
        </button>
      )}

      {recentOnly.length > 0 && (
        <>
          <div className="mx-1 h-8 shrink-0 border-l" />
          <span className="shrink-0 text-[10px] font-bold uppercase text-gray-400">Recent</span>
          {recentOnly.map((s) => chip(s))}
        </>
      )}

      <LayerSearch
        isOpen={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectSprite={(s: IconName) => {
          onPin(s);
          onBrush(s);
          setSearchOpen(false);
        }}
        spriteCache={spriteCache}
        loadSprite={loadSprite}
      />
    </div>
  );
}
