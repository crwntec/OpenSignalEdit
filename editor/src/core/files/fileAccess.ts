import { isHosted, openHostProject, saveHostProject } from "../host";

type Handle = {
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<{ write(d: string): Promise<void>; close(): Promise<void> }>;
};
type Picker = {
  showSaveFilePicker?: (o: object) => Promise<Handle>;
  showOpenFilePicker?: (o: object) => Promise<Handle[]>;
};
const w = window as unknown as Picker;
const types = [{ description: "OpenSignalEdit project", accept: { "application/json": [".json"] } }];

/** Where a project lives: a file path in the desktop app, a File System Access handle in the browser. */
export type FileRef = Handle | { path: string } | null;
const pathOf = (ref: FileRef) => (ref && "path" in ref ? ref.path : null);
const handleOf = (ref: FileRef) => (ref && "getFile" in ref ? ref : null);

const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";

export async function saveFile(
  text: string, ref: FileRef, suggested: string, forcePicker: boolean,
): Promise<{ handle: FileRef; name: string } | null> {
  // Desktop app: native dialog and plain file write, no browser permission prompts.
  if (await isHosted()) {
    const p = await saveHostProject(text, pathOf(ref), forcePicker, suggested);
    return p && { handle: { path: p.path }, name: p.name };
  }
  if (w.showSaveFilePicker) {
    try {
      const h = !forcePicker && handleOf(ref)
        ? handleOf(ref)!
        : await w.showSaveFilePicker({ suggestedName: suggested, types });
      const s = await h.createWritable();
      await s.write(text);
      await s.close();
      return { handle: h, name: h.name };
    } catch (e) {
      if (isAbort(e)) return null; // user cancelled
      throw e;
    }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  a.download = suggested;
  a.click();
  URL.revokeObjectURL(a.href);
  return { handle: null, name: suggested };
}

export async function openFile(): Promise<{ text: string; handle: FileRef; name: string } | null> {
  if (await isHosted()) {
    const p = await openHostProject();
    return p && { text: p.text ?? "", handle: { path: p.path }, name: p.name };
  }
  if (w.showOpenFilePicker) {
    try {
      const [h] = await w.showOpenFilePicker({ types });
      return { text: await (await h.getFile()).text(), handle: h, name: h.name };
    } catch (e) {
      if (isAbort(e)) return null;
      throw e;
    }
  }
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.onchange = async () => {
      const f = input.files?.[0];
      resolve(f ? { text: await f.text(), handle: null, name: f.name } : null);
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
}
