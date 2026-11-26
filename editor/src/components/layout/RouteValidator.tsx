import type { RouteResult } from "../../core/graph/graph";

const STATUS_STYLE: Record<RouteResult["status"], string> = {
  ok: "text-green-700",
  warning: "text-amber-700",
  error: "text-red-700",
};

const STATUS_LABEL: Record<RouteResult["status"], string> = {
  ok: "OK",
  warning: "!!",
  error: "ERR",
};
const ORDER = { error: 0, warning: 1, ok: 2 } as const;
export function RouteValidator({
  results,
}: {
  results?: RouteResult[] | null;
  }) {
    const sorted = results
        ? [...results].sort((a, b) => ORDER[a.status] - ORDER[b.status])
        : null;
    return (
        <section className="flex-1 min-w-0 flex flex-col">
          <h3 className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-2">
            Route validator
          </h3>
          {!sorted ? (
            <p className="text-xs text-gray-400">Click "Validate routes" to check the layout.</p>
          ) : (
            <ul className="flex-1 overflow-y-auto font-mono text-xs space-y-1.5">
              {sorted.map((r, i) => (
                <li key={i} className={STATUS_STYLE[r.status]}>
                  <span className="inline-block w-8 font-bold">{STATUS_LABEL[r.status]}</span>
                  {r.subject} &rarr; {r.message}
                </li>
              ))}
            </ul>
          )}
        </section>
      );
}
