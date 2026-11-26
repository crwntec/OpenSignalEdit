// Extracts the tile graphics from an installed Signalsoft game into editor/.tiles (git-ignored), from
// which the dev server builds its sprite sheet. Uses the packer's "tiles" command, so the tiles are
// cropped exactly like in the desktop app.
//
//   bun run tiles -- "C:\Program Files (x86)\Signalsoft\Zentralstellwerk Würzburg Hbf"
//   (or set SIGNALSOFT_GAME_DIR)
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const editor = path.resolve(here, "..");
const packer = path.resolve(editor, "../packer/Layoutpack.csproj");
const outDir = path.join(editor, ".tiles");
const gameDir = process.argv[2] ?? process.env.SIGNALSOFT_GAME_DIR;

if (!gameDir) {
  console.error('Usage: bun run tiles -- "<game folder>"   (or set SIGNALSOFT_GAME_DIR)');
  process.exit(2);
}
if (!existsSync(gameDir)) {
  console.error(`Game folder not found: ${gameDir}`);
  process.exit(1);
}

const r = spawnSync("dotnet", ["run", "--project", packer, "-c", "Release", "--", "tiles", gameDir, outDir], {
  stdio: "inherit",
});
if (r.error) {
  console.error(`Could not run dotnet (the .NET SDK is needed): ${r.error.message}`);
  process.exit(1);
}
if (r.status === 0) console.log("Restart the dev server (or save a file) to rebuild the sprite sheet.");
process.exit(r.status ?? 1);
