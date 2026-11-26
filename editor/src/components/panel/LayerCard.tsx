import type { Infra, LayerState, SpriteCache, Tile } from "../../types.ts";
import { ChevronDownIcon, ChevronUpIcon, ExternalLink } from "lucide-react";
import { SpritePreview } from "./SpritePreview.tsx";
import { ColorEditor } from "./ColorEditor";
import { canBindTrack, mustBindTrack } from "../../core/infra/spriteInfo.ts";
import { LayerTrackBind } from "./LayerTrackBind.tsx";
export function LayerCard(props: {
  editing: boolean;
  idx: number;
  onSave: () => void;
  onDelete: () => void;
  onLayerUp: () => void;
  selectedTile: { x: number; y: number; tile: Tile };
  onLayerDown: () => void;
  onSelectLayer: () => void;
  layer: LayerState;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onColorChange: (cc: string | undefined) => void;
  spriteCache: SpriteCache;
  infra: Infra;
  onTrackBindChange: (key: string | undefined) => void;
}) {
  const parts = props.spriteCache[props.layer.sprite]?.parts ?? [];
  return (
    <div
      className={`flex flex-col rounded-lg border p-3 transition-all ${props.editing ? "border-blue-500 bg-blue-50/30" : "border-gray-200 bg-white"}`}
    >
      <div className="flex justify-between items-start mb-2">
        <span className="text-[10px] font-bold text-gray-400 uppercase">
          Layer {props.idx + 1}
        </span>
        <div className="flex gap-2">
          <button
            onClick={props.onSave}
            className="text-xs font-semibold text-blue-600 hover:underline"
          >
            {props.editing ? "Save" : "Edit"}
          </button>
          <button
            onClick={props.onDelete}
            className="text-xs font-semibold text-red-600 hover:underline"
          >
            Delete
          </button>
        </div>
      </div>
      <div className="flex flex-row">
        <div className="flex flex-col justify-between items-center my-2">
          <button
            className={`${props.idx === 0 ? "opacity-50" : "hover:bg-gray-100 rounded-2xl"}`}
            disabled={props.idx === 0}
            onClick={props.onLayerUp}
          >
            <ChevronUpIcon className="w-4 h-4" />
          </button>
          <button
            className={`${props.idx === props.selectedTile.tile.layers.length - 1 ? "opacity-50" : "hover:bg-gray-100 rounded-2xl"}`}
            disabled={props.idx === props.selectedTile.tile.layers.length - 1}
            onClick={props.onLayerDown}
          >
            <ChevronDownIcon className="w-4 h-4" />
          </button>
        </div>
        <div className="flex flex-col ml-3">
          {props.editing ? (
            <div className="space-y-3">
              <div>
                <label className="text-[10px] text-gray-500 block mb-1 uppercase font-bold">
                  Sprite
                </label>
                <button
                  className="w-full flex items-center justify-center bg-blue-600 text-sm border rounded:md px-2 py-1 outline-none text-white hover:bg-blue-700"
                  onClick={props.onSelectLayer}
                >
                  <ExternalLink className="mr-1" />
                  Select Layer
                </button>
              </div>
              {parts.length > 0 && (
                <div>
                  <label className="text-[10px] text-gray-500 block mb-1 uppercase font-bold">
                    Color Code
                  </label>
                  <ColorEditor
                    parts={parts}
                    value={props.layer.colorcode}
                    onChange={props.onColorChange}
                  />
                </div>
              )}
              {props.layer.sprite.includes("description") && (
                <div>
                  <label className="text-[10px] text-gray-500 block mb-1 uppercase font-bold">
                    Description
                  </label>
                  <input
                    className="w-full text-sm border rounded px-2 py-1 focus:ring-1 focus:ring-blue-500 outline-none"
                    value={props.layer.trackDescription || ""}
                    onChange={props.onChange}
                  />
                </div>
              )}
              {(canBindTrack(props.layer.sprite) || props.layer.visualTrackBind) && (
                <div>
                  <label className="text-[10px] text-gray-500 block mb-1 uppercase font-bold">
                    Track
                  </label>
                  <LayerTrackBind
                    layer={props.layer}
                    infra={props.infra}
                    onChange={props.onTrackBindChange}
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded border bg-gray-500 flex items-center justify-center shrink-0 shadow-sm overflow-hidden">
                <SpritePreview
                  sprite={props.layer.sprite}
                  colorcode={props.layer.colorcode}
                  spriteCache={props.spriteCache}
                  size={48}
                />
              </div>
              <div className="overflow-hidden">
                <div className="text-sm font-mono font-bold text-gray-800 truncate">
                  {props.layer.sprite}
                </div>
                {(props.layer.colorcode || parts.length > 0) && (
                  <div className="text-[10px] text-gray-500 uppercase font-mono truncate">
                    {props.layer.colorcode || "No Color"}
                  </div>
                )}
                {props.layer.trackDescription && (
                  <div className="text-[10px] text-gray-500 uppercase font-mono truncate">
                    {props.layer.trackDescription}
                  </div>
                  )}
                {props.layer.visualTrackBind && (
                  <div className="text-[10px] text-gray-500 uppercase font-mono truncate">
                    ⛓ {props.infra.tracks[props.layer.visualTrackBind]?.name ?? "missing track"}
                  </div>
                )}
                {!props.layer.visualTrackBind && mustBindTrack(props.layer.sprite) && (
                  <div className="text-[10px] text-amber-700">needs a track</div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
