/**
 * Endpoints of the desktop app (desktop/HostApi.cs). Under the plain Vite dev server they do not exist,
 * so getHostSettings() resolves to null there and the UI hides the host-only parts.
 */
export interface HostSettings {
  hosted: true;
  version: string;
  gameDir?: string; // selected Signalsoft game; only read, never changed
  instanceName?: string;
  gameDirOk: boolean;
  gameProblem?: string; // why the selected folder cannot be used
  dataDll?: string; // e.g. NWH_data.dll, RK_data.dll
  systemDataOk: boolean;
  builtInTimetable: boolean;
  timetableNote?: string; // why the game's own timetable cannot be used
  timetableDir?: string; // custom base timetable; unset = the game's built-in one
  timetableDirOk: boolean;
  exportRoot: string; // exports go into <exportRoot>/<game or branding folder>
  lastExportDir?: string;
  lastExportExe?: string;
}

/** Fired after the host settings changed, so data read from the game folder is reloaded. */
export const HOST_SETTINGS_EVENT = "layoutmaker:host-settings";

async function call<T>(method: "GET" | "POST", path: string, body?: object): Promise<T> {
  const r = await fetch(path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => null);
  if (!r.ok || data === null) throw new Error(data?.error ?? `HTTP ${r.status}`);
  return data as T;
}

let hostCheck: Promise<HostSettings | null> | null = null;

/** Host settings, or null outside the desktop app. The first answer also tells whether we are hosted. */
export async function getHostSettings(): Promise<HostSettings | null> {
  try {
    const s = await call<HostSettings>("GET", "/__host/settings");
    return s?.hosted ? s : null;
  } catch {
    return null; // dev server: index.html or 404
  }
}

/** Whether the app runs in the desktop host (checked once). */
export const isHosted = () => (hostCheck ??= getHostSettings()).then((s) => s !== null);

const changed = <T,>(s: T) => {
  window.dispatchEvent(new Event(HOST_SETTINGS_EVENT));
  return s;
};

export const pickHostPath = (kind: "game" | "timetable" | "export") =>
  call<HostSettings>("POST", "/__host/pick", { kind }).then(changed);

export const resetTimetable = () => call<HostSettings>("POST", "/__host/reset-timetable").then(changed);

/** Starts the game copy written by the last export. */
export const launchExportedGame = () => call<{ ok: boolean }>("POST", "/__host/launch");

export const openHostFolder = (kind: "game" | "export") =>
  call<{ ok: boolean }>("POST", "/__host/open-folder", { kind });

/* ------------------------------ project files ------------------------------ */

export interface HostProject {
  path: string;
  name: string;
  text?: string;
}
type MaybeCancelled<T> = T | { cancelled: true };
const ok = <T,>(r: MaybeCancelled<T>): T | null =>
  (r as { cancelled?: boolean }).cancelled ? null : (r as T);

/** The project opened or saved last, if its file still exists. */
export const lastHostProject = () =>
  call<Partial<HostProject>>("GET", "/__host/project/last").then((p) => (p.path ? (p as HostProject) : null));

export const openHostProject = () =>
  call<MaybeCancelled<HostProject>>("POST", "/__host/project/open").then(ok);

export const saveHostProject = (text: string, path: string | null, saveAs: boolean, suggestedName: string) =>
  call<MaybeCancelled<HostProject>>("POST", "/__host/project/save", { text, path, saveAs, suggestedName }).then(ok);

export const forgetHostProject = () => call<{ ok: boolean }>("POST", "/__host/project/new");
