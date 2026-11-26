import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { iconsSpritesheet } from "vite-plugin-icons-spritesheet";
import fs from "node:fs";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";

// Tile graphics belong to the game and are not part of this repository. `bun run tiles -- <game folder>`
// extracts them into TILES_DIR (git-ignored); the plugin below turns them into the sprite sheet the
// editor loads from /icons/tiles-sprite.svg. The desktop app builds the same sheet from the game at
// runtime, so production builds need no tiles at all.
const TILES_DIR = path.resolve(__dirname, ".tiles");
const SPRITE_DIR = path.resolve(__dirname, ".generated");
const SPRITE_FILE = "tiles-sprite.svg";
fs.mkdirSync(TILES_DIR, { recursive: true });

/** Serves the generated sprite sheet in dev. Export and timetable endpoints come from the desktop app. */
function devSprites(): Plugin {
  return {
    name: "dev-sprites",
    configureServer(server) {
      server.middlewares.use("/icons/" + SPRITE_FILE, (_req, res) => {
        res.setHeader("Content-Type", "image/svg+xml");
        res.setHeader("Cache-Control", "no-cache");
        fs.createReadStream(path.join(SPRITE_DIR, SPRITE_FILE))
          .on("error", () => { res.statusCode = 404; res.end(); })
          .pipe(res);
      });
    },
  };
}

export default defineConfig({
  assetsInclude: ["**/*.svg"],
  plugins: [
    react(),
    tailwindcss(),
    iconsSpritesheet({
      inputDir: TILES_DIR,
      outputDir: SPRITE_DIR, // not public/: the sheet must never end up in the build
      fileName: SPRITE_FILE,
      withTypes: false, // tile names are read from the sheet at runtime (see spriteCategorizer.ts)
      iconNameTransformer: (name) => name,
    }),
    devSprites(),
  ],
});
