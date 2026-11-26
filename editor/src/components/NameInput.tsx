import { useState } from "react";

interface NameInputProps {
  id?: string;
  value: string;
  /** Returns an error message, or null when the name is usable. */
  validate: (name: string) => string | null;
  onCommit: (name: string) => void;
}

const base =
  "w-full min-w-0 rounded border bg-white px-2 py-1.5 text-xs text-gray-700 outline-none transition-colors focus:ring-1";

/**
 * Edits a draft and only commits a valid name (on blur or Enter), so a stored
 * name is never empty, duplicated or malformed mid-typing. Used for tracks,
 * signals, end buttons and switches.
 */
export default function NameInput({ id, value, validate, onCommit }: NameInputProps) {
  const [draft, setDraft] = useState(value);
  const [seen, setSeen] = useState(value);
  // Follow external changes (e.g. another tile selected) without needing a key.
  if (seen !== value) {
    setSeen(value);
    setDraft(value);
  }

  const error = validate(draft);

  const commit = () => {
    if (error) setDraft(value);
    else if (draft !== value) onCommit(draft);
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
            setDraft(value);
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
