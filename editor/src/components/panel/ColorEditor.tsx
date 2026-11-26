import type { ColorPart } from "../../types";

const parseTokens = (cc?: string): string[] =>
  (cc ?? "").split(";").map((s) => s.trim()).filter(Boolean);

// Document order for known IDs, unknown tokens kept at the end (never dropped)
const serialize = (parts: ColorPart[], sel: Set<string>): string | undefined => {
  const known = new Set(parts.map((p) => p.id));
  const ordered = [...new Set(parts.map((p) => p.id))].filter((id) => sel.has(id));
  const unknown = [...sel].filter((t) => !known.has(t));
  const all = [...ordered, ...unknown];
  return all.length ? all.join(";") : undefined;
};

export function ColorEditor({
  parts,
  value,
  onChange,
}: {
  parts: ColorPart[];
  value?: string;
  onChange: (cc: string | undefined) => void;
}) {
  const selected = new Set(parseTokens(value));

  const families = new Map<string, ColorPart[]>();
  for (const p of parts) {
    const list = families.get(p.sig) ?? [];
    list.push(p);
    families.set(p.sig, list);
  }

  // One chip per ID; the later part in document order wins, as in the game
  const dedupe = (list: ColorPart[]): ColorPart[] => {
    const byId = new Map<string, ColorPart>();
    for (const p of list) byId.set(p.id, p);
    return [...byId.values()];
  };

  const toggle = (family: ColorPart[], part: ColorPart) => {
    const next = new Set(selected);
    const wasOn = next.has(part.id);
    family.forEach((p) => next.delete(p.id)); // one colour per shape
    if (!wasOn) next.add(part.id);
    onChange(serialize(parts, next));
  };

  const unknown = [...selected].filter((t) => !parts.some((p) => p.id === t));

  return (
    <div className="space-y-2">
      <div className="max-h-64 overflow-y-auto space-y-1.5">
        {[...families.values()].map((raw, i) => {
          const family = dedupe(raw);
          return (
            <div key={family[0].sig} className="flex items-center gap-1.5">
              <span className="w-14 text-[9px] font-bold text-gray-400 uppercase shrink-0">
                Shape {i + 1}
              </span>
              <div className="flex flex-wrap gap-1">
                {family.map((p) => (
                  <button
                    key={p.id}
                    title={p.id}
                    onClick={() => toggle(family, p)}
                    className={`w-5 h-5 rounded-full border-2 transition-transform hover:scale-110 ${selected.has(p.id)
                        ? "border-blue-600 ring-1 ring-blue-300 scale-110"
                        : "border-gray-200"
                      }`}
                    style={{ backgroundColor: p.fill }}
                  />
                ))}
              </div>
            </div>
          )
        })}
      </div>

      {unknown.length > 0 && (
        <div className="text-[10px] text-amber-700 bg-amber-50 border border-amber-200 rounded p-1.5">
          Not in this sprite (ignored by the game):{" "}
          <span className="font-mono">{unknown.join(", ")}</span>
          <button
            className="ml-2 underline"
            onClick={() =>
              onChange(
                serialize(parts, new Set([...selected].filter((t) => !unknown.includes(t)))),
              )
            }
          >
            remove
          </button>
        </div>
      )}

      <div className="flex items-center gap-2">
        <button
          className="text-[10px] font-bold text-gray-500 hover:text-red-600 uppercase"
          onClick={() => onChange(undefined)}
        >
          Clear
        </button>
        <input
          className="flex-1 min-w-0 text-[10px] font-mono border rounded px-1.5 py-0.5"
          defaultValue={value ?? ""}
          key={value ?? ""}
          onBlur={(e) => {
            const toks = parseTokens(e.target.value);
            onChange(toks.length ? toks.join(";") : undefined);
          }}
        />
      </div>
    </div>
  );
}
