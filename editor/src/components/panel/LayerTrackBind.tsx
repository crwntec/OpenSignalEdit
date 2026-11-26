import type { Infra, LayerState } from "../../types";
import { canBindTrack, mustBindTrack } from "../../core/infra/spriteInfo";

const input = "w-full min-w-0 rounded border border-gray-200 bg-white px-2 py-1.5 text-xs text-gray-700";

export function LayerTrackBind({ layer, infra, onChange }: {
  layer: LayerState; infra: Infra;
  onChange: (key: string | undefined) => void;
}) {
  const needed = mustBindTrack(layer.sprite);
  const missing = !!layer.visualTrackBind && !infra.tracks[layer.visualTrackBind];
  const tracks = Object.entries(infra.tracks)
    .sort(([, a], [, b]) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  return (
    <details open={canBindTrack(layer.sprite) || !!layer.visualTrackBind} className="text-xs text-gray-500">
      <summary className="cursor-pointer">Track connection{needed && !layer.visualTrackBind ? " (required)" : ""}</summary>
      <select className={input} value={layer.visualTrackBind ?? ""}
        onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">None</option>
        {missing && <option value={layer.visualTrackBind}>Missing track</option>}
        {tracks.map(([k, t]) => <option key={k} value={k}>{t.name}</option>)}
      </select>
      {needed && !layer.visualTrackBind && (
        <p className="text-xs text-amber-700">This sprite shows nothing in the game without a track.</p>
      )}
    </details>
  );
}
