import { useEffect, useState } from "react";
import { getHostSettings, HOST_SETTINGS_EVENT, type HostSettings } from "../core/host";

/**
 * Settings of the desktop host, kept current. `checked` turns true after the first answer;
 * `host` stays null outside the desktop app.
 */
export default function useHostSettings() {
  const [state, setState] = useState<{ checked: boolean; host: HostSettings | null }>({ checked: false, host: null });

  useEffect(() => {
    let cancelled = false;
    const load = () => getHostSettings().then((host) => { if (!cancelled) setState({ checked: true, host }); });
    void load();
    window.addEventListener(HOST_SETTINGS_EVENT, load);
    return () => {
      cancelled = true;
      window.removeEventListener(HOST_SETTINGS_EVENT, load);
    };
  }, []);

  const setHost = (host: HostSettings) => setState({ checked: true, host });
  return { ...state, setHost };
}
