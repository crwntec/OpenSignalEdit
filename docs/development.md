# Development

## Prerequisites

- Windows 10/11
- [bun](https://bun.sh) for the editor
- .NET SDK 8 or newer (builds the .NET Framework 4.8 projects)
- An installed Signalsoft game (for the tile graphics and testing)

## Tile graphics

The tiles belong to the game and are not in this repository. Extract them once from your installation:

```powershell
cd editor
bun install
bun run tiles -- "C:\Program Files (x86)\Signalsoft\Zentralstellwerk Würzburg Hbf"
```

This writes the SVGs to `editor/.tiles/` (git-ignored) through the packer's `tiles` command, cropped
exactly like the desktop app does. You can set `SIGNALSOFT_GAME_DIR` instead of passing the folder.

The panel font *DB Serif* is not included either. If you have it, put `DB Serif.woff2` into
`editor/public/fonts/` (git-ignored); otherwise a serif fallback is used.

## Editor only

```powershell
cd editor
bun run dev
```

The panel, infrastructure and timetable editors work. Export, the base timetable and native file
dialogs need the desktop app.

## Editor inside the desktop app

Build the desktop app once, then start it with the dev server as its page. The page comes from Vite (with
hot reload), all `/__*` requests and the sprite sheet from the desktop app:

```powershell
cd editor
bun run dev
```

```powershell
dotnet build desktop
$env:LAYOUTMAKER_URL = "http://localhost:5173"; .\desktop\bin\Debug\net48\OpenSignalEdit.exe
```

Useful environment variables:

| Variable | Effect |
|---|---|
| `LAYOUTMAKER_URL` | Show this URL (e.g. the Vite dev server) instead of the built editor |
| `LAYOUTMAKER_DATA` | Use this folder instead of `%LOCALAPPDATA%\OpenSignalEdit` (settings, caches, browser storage) |

DevTools (F12) are enabled in Debug builds only.

## Packer command line

```powershell
dotnet run --project packer -- <layoutDir> <sourceDll> <outputDll> [--timetable <dir>] [--in-place] [--exe <name.exe>]
dotnet run --project packer -- tiles <gameDir> <outDir>
```

`sourceDll` must be an untouched data DLL; it is never modified. See the comment at the top of
`packer/Program.cs` for all options.

## Release

```powershell
powershell -File desktop\publish.ps1 -Version 0.2.0
```

builds the editor, publishes the desktop app to `publish\OpenSignalEdit\` and zips it to
`publish\OpenSignalEdit-0.2.0.zip`. On GitHub, pushing a tag `v0.2.0` runs the same script
(`.github/workflows/release.yml`) and attaches the zip to a release.
