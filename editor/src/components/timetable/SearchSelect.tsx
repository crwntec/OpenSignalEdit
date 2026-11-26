import { useEffect, useMemo, useRef, useState } from "react";
import { inputClass } from "./ui";

export type SearchOption = { value: number; label: string };

interface Props {
  value: number;
  options: SearchOption[];
  onChange: (value: number) => void;
  placeholder?: string;
}

const MAX_SHOWN = 200;

/** Select with a type-to-filter list; every word of the query must occur in "id · label". */
export default function SearchSelect({ value, options, onChange, placeholder }: Props) {
  const [query, setQuery] = useState<string | null>(null); // null = closed, showing the current value
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement | null>(null);

  const current = options.find((o) => o.value === value);
  const display = current ? `${current.value} · ${current.label}` : `${value} (missing)`;

  const matches = useMemo(() => {
    if (query === null) return [];
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return options.filter((o) => {
      const hay = `${o.value} ${o.label}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [options, query]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const pick = (o: SearchOption) => { onChange(o.value); setQuery(null); };

  return (
    <div className="relative">
      <input
        className={`${inputClass} ${current ? "" : "border-amber-300"}`}
        value={query ?? display}
        placeholder={placeholder}
        role="combobox"
        aria-expanded={query !== null}
        onFocus={(e) => { setQuery(""); setActive(Math.max(0, options.findIndex((o) => o.value === value))); e.target.select(); }}
        onBlur={() => setQuery(null)}
        onChange={(e) => { setQuery(e.target.value); setActive(0); }}
        onKeyDown={(e) => {
          if (query === null) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(i + 1, Math.min(matches.length, MAX_SHOWN) - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
          else if (e.key === "Enter") { e.preventDefault(); if (matches[active]) { pick(matches[active]); e.currentTarget.blur(); } }
          else if (e.key === "Escape") { setQuery(null); e.currentTarget.blur(); }
        }}
      />
      {query !== null && (
        <ul ref={listRef} role="listbox"
          className="absolute left-0 right-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-md border border-gray-200 bg-white py-1 text-xs shadow-lg">
          {matches.length === 0 && <li className="px-2 py-1.5 text-gray-400">No match</li>}
          {matches.slice(0, MAX_SHOWN).map((o, i) => (
            <li key={o.value} data-i={i} role="option" aria-selected={o.value === value}
              onMouseDown={(e) => { e.preventDefault(); pick(o); (document.activeElement as HTMLElement | null)?.blur(); }}
              onMouseEnter={() => setActive(i)}
              className={`cursor-pointer truncate px-2 py-1 ${i === active ? "bg-blue-50 text-blue-900" : "text-gray-700"} ${o.value === value ? "font-semibold" : ""}`}>
              <span className="mr-1.5 font-mono text-gray-400">{o.value}</span>{o.label}
            </li>
          ))}
          {matches.length > MAX_SHOWN && (
            <li className="px-2 py-1 text-gray-400">{matches.length - MAX_SHOWN} more, type to narrow down</li>
          )}
        </ul>
      )}
    </div>
  );
}
