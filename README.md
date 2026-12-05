# OpenSignalEdit

A layout editor for **Signalsoft signal box simulations** (Zentralstellwerk Würzburg Hbf, Karlsruhe Hbf, …).
Draw your own signal box panel, define its tracks, switches and signals, write a timetable, and play
your layout in the game.

> OpenSignalEdit is an independent fan project. It is not affiliated with or endorsed by Signalsoft.
> It ships **no game content**: tile graphics, consists and vehicles are read from your own installed game.

## Download

Get the latest `OpenSignalEdit-<version>.zip` from the [Releases](../../releases) page, unzip it anywhere
and start `OpenSignalEdit.exe`.

**Requirements**

- Windows 10 or 11 (with the Microsoft Edge WebView2 Runtime, which Windows ships)
- An installed Signalsoft simulation (see [supported games](#supported-games))

Windows SmartScreen may warn about an unknown publisher on first start, because the app is not code-signed.

## How it works

1. On first start, pick your game (its `.exe` in the installation folder).
2. Draw the panel, build the infrastructure, and add trains in the timetable editor.
3. **Export all** copies the game to `Documents\OpenSignalEdit\<game name>` and installs your layout into
   that copy. Your original installation is never changed, so no administrator rights are needed.
4. Start the exported game from *Settings → Game → Start exported game*.

Projects are saved as `.json` files; the last one is reopened on start.

## Play Lengerich

Want to play right away? **Lengerich (Westf)** is a finished layout with 75 trains, built with
OpenSignalEdit on top of Zentralstellwerk Würzburg Hbf:

1. Download [`docs/lengerich_lf.json`](docs/lengerich_lf.json) (*Download raw file*).
2. In OpenSignalEdit choose your Würzburg installation, then *File → Open* the downloaded file.
3. Click **Export all**, then start `Documents\OpenSignalEdit\Lengerich\Lengerich.exe`.

Details, updating and troubleshooting: [docs/lengerich.md](docs/lengerich.md).

## Supported games

| Game | Layout | Timetable editor |
|---|---|---|
| Zentralstellwerk Würzburg Hbf | yes | yes |
| Karlsruhe Hbf, Essen Hbf, Fulda, Heidelberg Hbf | yes | not yet (their built-in timetable is a database; the game keeps its own) |
| Duisburg Hbf, Streckenzentralstellwerk Mathilde, Wuppertal-Oberbarmen | yes | no built-in timetable; trains are not packed |
| Andernach, Braunschweig Hbf (older engine 2.x) | not supported | – |

## Documentation

- [Lengerich](docs/lengerich.md): download and install the example layout
- [Architecture](docs/architecture.md): how editor, desktop app and packer fit together
- [Development](docs/development.md): building from source, the dev server, releases
- [File formats](docs/formats/): what the game reads from a layout, as far as it is known

## Repository layout

```
editor/    the editor (React, TypeScript, Vite)
desktop/   the Windows app (WinForms + WebView2, .NET Framework 4.8) that hosts the editor
packer/    puts a layout into a copy of the game; also extracts tile graphics for development
docs/      documentation
```

## License

OpenSignalEdit is licensed under the [GNU General Public License v3.0](LICENSE).
