import type { Branding } from "../../types";

export const DEFAULT_BRANDING: Branding = { enabled: false, name: "", folder: "" };

/** Folder rule the desktop app and the packer enforce: a plain folder name. */
export const validFolder = (s: string) => /^[^\\/:*?"<>|.][^\\/:*?"<>|]*$/.test(s.trim());

/** Exe / assembly name (without ".exe"): like a folder name, and no commas (they split assembly names). */
export const validExeName = (s: string) => {
  const name = s.trim().replace(/\.exe$/i, "");
  return name === "" || (validFolder(name) && !name.includes(","));
};
