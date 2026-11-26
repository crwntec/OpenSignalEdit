import type { Settings } from "../../types";
import { titleCase } from "./znp"; // add `export` to titleCase in znp.ts

type Color = "GREEN" | "YELLOW" | "WHITE" | "BLUE" | "RED";
type Cell = { code: string; label: string; color: Color };

const ROWS = 5;
const COLS = 16;
const ROW_LETTER = "ABCDE";
const MAX_NEIGHBOURS = 10; // same limit as the F3..F12 station buttons in znp.ts

// Fixed buttons, positions copied from your sample: [row, col]
const FIXED: Record<string, Cell> = {
  "0,0": { code: "CALL", label: "Ruf", color: "GREEN" },
  "0,1": { code: "SILENCE", label: "AUS", color: "YELLOW" },
  "0,2": { code: "POTS", label: "Tel.", color: "YELLOW" },
  "1,0": { code: "END", label: "Ende", color: "BLUE" },
  "2,1": { code: "COMMREGION[ENTRY]", label: "C-Funk", color: "WHITE" },
  "3,1": { code: "OPERATOR", label: "ZBF", color: "YELLOW" },
  "4,0": { code: "EMERGENCY", label: "112", color: "RED" },
  "4,1": { code: "ALARM", label: "Notruf", color: "RED" },
  "4,2": { code: "RF", label: "RF", color: "WHITE" },
  "4,4": { code: "BASA", label: "BASA", color: "WHITE" },
  "4,6": { code: "TECHNICIAN", label: "LST", color: "WHITE" },
};

// Neighbour slots: columns 3, 5, 7, ... and rows 1-3, filled column by column.
// Your sample uses (1,3) (1,5) (2,5) (2,7) (3,3) (3,5), so these are all free.
const NEIGHBOUR_SLOTS: [number, number][] = [];
for (const c of [3, 5, 7, 9, 11, 13])
  for (const r of [1, 2, 3]) NEIGHBOUR_SLOTS.push([r, c]);

const q = (s: string) => `"${s.replace(/"/g, "''")}"`;

export function buildButtonDataTXT(s: Settings): string {
  const grid = new Map<string, Cell>(Object.entries(FIXED));

  s.neighbours
    .filter((n) => n.abbreviation) // same filter as the station buttons in znp.ts
    .slice(0, MAX_NEIGHBOURS)
    .forEach((n, i) => {
      const [r, c] = NEIGHBOUR_SLOTS[i];
      grid.set(`${r},${c}`, { code: n.name, label: titleCase(n.name), color: "YELLOW" });
    });

  const lines: string[] = [];
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const cell = grid.get(`${r},${c}`) ?? {
        code: `UNUSED_${ROW_LETTER[r]}${c}`,
        label: "",
        color: "WHITE" as Color,
      };
      lines.push(`${r},${c},${q(cell.code)},${q(cell.label)},${cell.color}`);
    }
  return lines.join("\n") + "\n";
}

export const SIM_UI_OPTIONS = ["ZNP801", "ControlMonitor", "ControlMonitorSpaceBar"];

export const buildSimUIOptionsTXT = (): string => SIM_UI_OPTIONS.join("\r\n") + "\r\n";
