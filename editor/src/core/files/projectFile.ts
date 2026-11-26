import type { Infra, Panel, Settings } from "../../types";
import { DEFAULT_SETTINGS } from "../../types";
import { normalizeTrain, type TTrain } from "../timetable/model";

export const PROJECT_VERSION = 1;

export type Project = {
  app: "OpenSignalEdit";
  version: number;
  panel: Panel;
  infra: Infra;
  settings: Settings;
  timetable: TTrain[]; // trains/data.xml; absent in saves made before the timetable editor
};

/** Selection is UI state, so it is not saved (also keeps "dirty" from firing on clicks). */
export const serializeProject = (
  panel: Panel, infra: Infra, settings: Settings, timetable: TTrain[],
) =>
  JSON.stringify({
    app: "OpenSignalEdit",
    version: PROJECT_VERSION,
    panel: {
      ...panel,
      tiles: panel.tiles.map((row) => row.map((t) => ({ ...t, selected: false }))),
    },
    infra,
    settings,
    timetable,
  } satisfies Project);

export function parseProject(text: string): Project {
  let raw: Partial<Project>;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("Not a valid JSON file.");
  }
  if (raw.app !== "OpenSignalEdit") throw new Error("This is not an OpenSignalEdit project.");
  if (typeof raw.version !== "number" || raw.version > PROJECT_VERSION)
    throw new Error("This project was saved by a newer version of the editor.");

  const p = raw.panel;
  if (!p || !Array.isArray(p.tiles) || !p.tiles.every(Array.isArray))
    throw new Error("Project has no valid tile grid.");
  const panel: Panel = {
    ...p,
    height: p.tiles.length,
    width: p.tiles[0]?.length ?? 0,
  };

  // Fill fields that older saves lack, same idea as the load-time migrations in App
  const i = raw.infra;
  if (!i || typeof i !== "object") throw new Error("Project has no infrastructure.");
  const infra: Infra = {
    ...i,
    tracks: Object.fromEntries(
      Object.entries(i.tracks ?? {}).map(([k, t]) => [
        k,
        { ...t, lzb: t.lzb ?? false, lzbSpeed: t.lzbSpeed ?? 0 },
      ]),
    ),
    switches: i.switches ?? {},
    signals: i.signals ?? {},
    distantSignals: i.distantSignals ?? {},
    endbuttons: i.endbuttons ?? {},
  };

  const timetable = Array.isArray(raw.timetable)
    ? raw.timetable.map((t, i) => normalizeTrain(t, i + 1))
    : [];

  return { app: "OpenSignalEdit", version: PROJECT_VERSION, panel, infra,
    settings: { ...DEFAULT_SETTINGS, ...raw.settings }, timetable };
}
