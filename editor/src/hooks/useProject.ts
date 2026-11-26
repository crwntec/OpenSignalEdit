import { useCallback, useEffect, useRef, useState } from "react";
import type { Infra, Panel, Settings } from "../types";
import type { TTrain } from "../core/timetable/model";
import { parseProject, serializeProject } from "../core/files/projectFile";
import { openFile, saveFile, type FileRef } from "../core/files/fileAccess";
import { forgetHostProject, isHosted, lastHostProject } from "../core/host";

export default function useProject(
  panel: Panel, infra: Infra, settings: Settings, timetable: TTrain[],
  apply: (p: { panel: Panel; infra: Infra; settings: Settings; timetable: TTrain[] }) => void,
  makeBlank: () => { panel: Panel; infra: Infra; settings: Settings; timetable: TTrain[] },
) {
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const handle = useRef<FileRef>(null);
  const saved = useRef<string | null>(null); // serialized state at last save/open
  const [current, setCurrent] = useState("");
  const [, setSaveCount] = useState(0);

  useEffect(() => {
    setCurrent(serializeProject(panel, infra, settings, timetable));
  }, [panel, infra, settings, timetable]);
  // Untitled projects count as clean until something differs from the blank state
  // eslint-disable-next-line react-hooks/refs
  const dirty = saved.current === null ? false : current !== saved.current;

  const confirmDiscard = () => !dirty || window.confirm("Discard unsaved changes?");

  const load = (p: ReturnType<typeof parseProject>, name: string | null, h: FileRef) => {
    apply(p);
    handle.current = h;
    setFileName(name);
    saved.current = serializeProject(p.panel, p.infra, p.settings, p.timetable);
    setError(null);
  };

  const newProject = () => {
    if (!confirmDiscard()) return;
    const b = makeBlank();
    load({ app: "OpenSignalEdit", version: 1, ...b }, null, null);
    saved.current = null;
    void isHosted().then((h) => { if (h) void forgetHostProject(); });
  };

  // Desktop app: reopen the project used last. The editor state itself survives in localStorage, so
  // it is kept (unsaved changes then show as dirty); only an empty editor is filled from the file.
  const [initialText] = useState(() => serializeProject(panel, infra, settings, timetable));
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current) return; // once, with the state restored from localStorage
    restored.current = true;
    void (async () => {
      if (!(await isHosted())) return;
      const last = await lastHostProject().catch(() => null);
      if (!last?.text) return;
      let p: ReturnType<typeof parseProject>;
      try { p = parseProject(last.text); } catch { return; }
      const b = makeBlank();
      if (initialText === serializeProject(b.panel, b.infra, b.settings, b.timetable)) {
        load(p, last.name, { path: last.path });
        return;
      }
      handle.current = { path: last.path };
      saved.current = serializeProject(p.panel, p.infra, p.settings, p.timetable);
      setFileName(last.name);
    })();
  }, [initialText, load, makeBlank]);

  const open = async () => {
    if (!confirmDiscard()) return;
    try {
      const f = await openFile();
      if (f) load(parseProject(f.text), f.name, f.handle);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };

  const save = useCallback(async (saveAs = false) => {
    try {
      const text = serializeProject(panel, infra, settings, timetable);
      const r = await saveFile(text, handle.current, fileName ?? "layout.json", saveAs);
      if (!r) return;
      handle.current = r.handle;
      setFileName(r.name);
      saved.current = text;
      setCurrent(text);
      setSaveCount((n) => n + 1); // `saved` is a ref: re-render so "dirty" clears even if nothing else changed
      setError(null);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }, [panel, infra, settings, timetable, fileName]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === "s") { e.preventDefault(); void save(e.shiftKey); }
      else if (k === "o") { e.preventDefault(); void open(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  return { fileName, dirty, error, newProject, open, save };
}
