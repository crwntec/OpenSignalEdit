import { useState } from "react";
import { validateTrackName } from "../core/infra/trackNames";
import type { Track } from "../types";

interface TrackNameInputProps {
  id?: string;
  trackKey: string;
  tracks: Record<string, Track>;
  onCommit: (name: string) => void;
}

const base =
  "w-full min-w-0 rounded border bg-white px-2 py-1.5 text-xs text-gray-700 outline-none transition-colors focus:ring-1";

/**
 * Edits a draft and only commits a valid name (on blur or Enter), so the
 * stored name is never empty, duplicated or malformed mid-typing.
 * Mount with key={`${trackKey}:${track.name}`} so it resets after external changes.
 */
export default function TrackNameInput({
  id,
  trackKey,
  tracks,
  onCommit,
}: TrackNameInputProps) {
  const current = tracks[trackKey].name;
  const [draft, setDraft] = useState(current);
  const error = validateTrackName(draft, tracks, trackKey);

  const commit = () => {
    if (error) setDraft(current);
    else if (draft !== current) onCommit(draft);
  };

  return (
    <div className="space-y-1">
      <input
        id={id}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            setDraft(current);
            e.currentTarget.blur();
          }
        }}
        aria-invalid={error !== null}
        className={`${base} ${
          error
            ? "border-red-300 focus:border-red-400 focus:ring-red-100"
            : "border-gray-200 focus:border-blue-400 focus:ring-blue-100"
        }`}
      />
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
