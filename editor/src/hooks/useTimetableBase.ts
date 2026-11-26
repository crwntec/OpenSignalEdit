import { useEffect, useState } from "react";
import type { BaseInfo } from "../core/timetable/validate";
import { HOST_SETTINGS_EVENT } from "../core/host";

/**
 * Consist templates, physics and activity codes of the base timetable the packer bundles
 * with the generated trains (served by the desktop app, see desktop/HostApi.cs).
 * Reloaded when the desktop host's base timetable changes.
 */
export default function useTimetableBase() {
  const [base, setBase] = useState<BaseInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [reload, setReload] = useState(0);

  useEffect(() => {
    const onChange = () => setReload((n) => n + 1);
    window.addEventListener(HOST_SETTINGS_EVENT, onChange);
    return () => window.removeEventListener(HOST_SETTINGS_EVENT, onChange);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/__timetable-base")
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body?.error ?? `HTTP ${r.status}`);
        return body as BaseInfo;
      })
      .then((b) => { if (!cancelled) { setBase(b); setError(null); } })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : String(e)); });
    return () => { cancelled = true; };
  }, [reload]);

  return { base, error };
}
