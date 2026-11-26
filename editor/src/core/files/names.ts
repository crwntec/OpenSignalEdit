/** Shared by tracks, signals, end buttons and switches. */

const RESERVED = new Set(["BUFFER", "DERAIL", "DESPAWN"]); // literal tokens in routenetwork.txt
const VALID_NAME = /^[A-Za-z0-9_.-]+$/; // no whitespace, commas, quotes, semicolons

/** `taken` = the names of the OTHER items of the same kind. Returns an error or null. */
export function validateName(name: string, taken: string[]): string | null {
  if (!name) return "A name is required.";
  if (!VALID_NAME.test(name))
    return "Use letters, digits, _ . - only (no spaces or commas).";
  if (RESERVED.has(name.toUpperCase()))
    return `"${name}" is reserved by the route network.`;
  const lower = name.toLowerCase();
  if (taken.some((t) => t.toLowerCase() === lower))
    return "This name is already in use.";
  return null;
}

/** Smallest free number, zero padded: 001, 002, ... (gaps left by deletions are reused). */
export function smallestFreeName(taken: string[]): string {
  const used = new Set(taken.map((t) => t.toLowerCase()));
  for (let n = 1; ; n++) {
    const name = String(n).padStart(3, "0");
    if (!used.has(name)) return name;
  }
}
