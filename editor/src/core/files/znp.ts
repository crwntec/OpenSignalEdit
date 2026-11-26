import type { Settings } from "../../types";

const DECL = '<?xml version="1.0" encoding="utf-8"?>\n';
const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Fixed buttons, copied from your sample: [code, DE, EN, NL, hotkey]
const FIXED: [string, string, string, string, string][] = [
  ["BUTTONLOE", "Zeile löschen", "delete entry", "lijn wissen", "L"],
  ["BUTTONANB", "Anbieten", "Offer Train", "Aanbieden", "B"],
  ["BUTTONANN", "Annehmen", "Accept Train", "Aannemen", "N"],
  ["BUTTONZNL", "Zugnummer löschen", "delete train number", "Treinnummer wissen", "O"],
  ["BUTTONZNS", "Zugnummer Senden", "Send Train Number (enter key)", "Treinnummer zenden (invoertoets)", "Enter"],
  ["BUTTONZERO", "", "", "", "NumPad0"],
  ["BUTTONONE", "", "", "", "NumPad1"],
  ["BUTTONTWO", "", "", "", "NumPad2"],
  ["BUTTONTHREE", "", "", "", "NumPad3"],
  ["BUTTONFOUR", "", "", "", "NumPad4"],
  ["BUTTONFIVE", "", "", "", "NumPad5"],
  ["BUTTONSIX", "", "", "", "NumPad6"],
  ["BUTTONSEVEN", "", "", "", "NumPad7"],
  ["BUTTONEIGHT", "", "", "", "NumPad8"],
  ["BUTTONNINE", "", "", "", "NumPad9"],
  ["BUTTONT", "Trennzeichen", "Hyphen", "Scheidingsteken", "T"],
  ["BUTTONF", "Fehler", "Error Number", "Foutnummer", "F"],
];

// Your sample skips B, E, F and I, so I do the same. Check the real list.
const STATION_LETTERS = ["C", "D", "G", "H", "J", "K", "L", "M", "N", "O"];
const MAX_NEIGHBOURS = STATION_LETTERS.length; // F3..F12 as well

export const titleCase = (s: string) =>
  s.toLowerCase().replace(/(^|[^a-z0-9])([a-z])/g, (_, p, c) => p + c.toUpperCase());

export function buildGroupItemsXML(s: Settings): { xml: string; warnings: string[] } {
  const warnings: string[] = [];
  const lines: string[] = [];
  let id = 0;

  const item = (code: string, de: string, en: string, nl: string, hotkey: string, extra = "") =>
    lines.push(
      `\t<Item id="${String(++id).padStart(3, "0")}" type="button" code="${code}" ` +
        `descriptionDE="${esc(de)}" descriptionEN="${esc(en)}" descriptionNL="${esc(nl)}" ` +
        `hotkey="${hotkey}"${extra} />`,
    );

  for (const [code, de, en, nl, hk] of FIXED) item(code, de, en, nl, hk);

  item("BUTTONSTATIONA", s.stationName, s.stationName, s.stationName, "F2",
    ` local="${esc(s.stationAbbr)}"`);

  let slot = 0;
  for (const n of s.neighbours) {
    if (!n.abbreviation) {
      warnings.push(`Neighbour ${n.name} has no abbreviation; no station button was created.`);
      continue;
    }
    if (slot >= MAX_NEIGHBOURS) {
      warnings.push(`Neighbour ${n.name} skipped: only ${MAX_NEIGHBOURS} station buttons are supported.`);
      continue;
    }
    const label = titleCase(n.name);
    item(`BUTTONSTATION${STATION_LETTERS[slot]}`, label, label, label, `F${slot + 3}`,
      ` spawn="${esc(n.name)}" neighbour="${esc(n.abbreviation)}"`);
    slot++;
  }

  return { xml: `${DECL}<GroupItems>\n${lines.join("\n")}\n</GroupItems>\n`, warnings };
}
