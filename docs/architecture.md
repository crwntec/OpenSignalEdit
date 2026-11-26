# Architecture

OpenSignalEdit has three parts:

| Part | What it is | Runs as |
|---|---|---|
| `editor/` | The editor UI: panel, infrastructure, timetable, validation, generation of the layout files | React app, built with Vite |
| `desktop/` | Windows app that shows the editor and does everything that needs the file system or the game | `OpenSignalEdit.exe`, .NET Framework 4.8, WinForms + WebView2 |
| `packer/` | Puts generated layout files into a game's data DLL; extracts tile graphics | Library used by the desktop app, and the `LayoutPack.exe` command line tool |

Everything runs in one process. The desktop app targets .NET Framework 4.8 like the packer, because the
packer must write `.resources` in the format the game's .NET 2.0 runtime reads.

## Request flow

The WebView shows `https://layoutmaker.example/`. That host never leaves the machine: every request to it
is answered inside the app (`desktop/HostApi.cs`), nothing listens on a port.

```
OpenSignalEdit.exe
├─ WebView2 → https://layoutmaker.example/
│    /*                         wwwroot\ (the built editor; contains no game content)
│    /icons/tiles-sprite.svg    built from the game's system_*.dat
│    /__timetable-base          consists, physics and activity codes of the base timetable
│    /__pack                    generate files → copy game → install layout (see below)
│    /__host/settings, /pick, /launch, /reset-timetable, /open-folder, /project/*
└─ packer (in-process)
```

Under the plain Vite dev server the `/__*` endpoints do not exist; the editor then hides its desktop-only
parts. See [development](development.md) for running the dev server inside the desktop app.

## Data from the game

The selected game is only ever read. `desktop/GameData.cs` finds what the editor needs:

- **Data DLL**: the DLL whose `.resources` has a `Layout` entry (`NWH_data.dll`, `RK_data.dll`, `kwo_data.dll`,
  …). Games without one (older 2.x engine) are reported as unsupported.
- **Tile graphics**: `system_*.dat` (encrypted zip) → one SVG per tile. The game draws each tile in the
  middle cell of a 3×3 canvas; the viewBox is cropped to that cell (`packer/SystemData.cs`) and all tiles
  are combined into one sprite sheet.
- **Base timetable**: the data DLL's `default_timetable` resource, when it is a zip. Only the *catalog* is
  used: consists, vehicles, physics, load classes and types, activity codes, orders, manifest. The parts
  that belong to the game's own layout (its trains, parked trains in `stabledtrains/`, `paths.xml`,
  `autosteering.xml`) are left out, because they refer to the game's track names. Track names like `003AT`
  also occur in other layouts, and the game would otherwise park its trains on your tracks.
  Games that store the timetable as a database, or have none, keep their own; the editor's trains are not
  packed into them. A custom extracted timetable can be chosen instead (*Settings → Game*).

Results are cached in `%LOCALAPPDATA%\OpenSignalEdit\cache` and rebuilt when the source file changes.

## Export

1. The editor generates the layout files (`panel.xml`, `infrastructure.xml`, `routenetwork.txt`, …) and the
   trains, and posts them to `/__pack`.
2. The desktop app writes them to `%LOCALAPPDATA%\OpenSignalEdit\export`.
3. It brings a copy of the game in `<export folder>\<game name>` up to date (default
   `Documents\OpenSignalEdit`; the branding folder name when branding is on). Only changed files are copied.
4. The packer zips the layout files (and the base timetable with the editor's trains) into the `Layout`
   resource of the copy's data DLL, reading the original DLL as its source. With branding it also replaces
   the start/about images and icon, and renames the exe and window title.

## Settings and storage

| What | Where |
|---|---|
| Game folder, export folder, custom timetable, last project | `%LOCALAPPDATA%\OpenSignalEdit\settings.json` |
| Editor state between sessions | `%LOCALAPPDATA%\OpenSignalEdit\WebView2` (browser storage) |
| Caches (sprite sheet, base timetable) | `%LOCALAPPDATA%\OpenSignalEdit\cache` |
| Last generated layout files | `%LOCALAPPDATA%\OpenSignalEdit\export` |
| Exported games | `Documents\OpenSignalEdit\…` (configurable) |
