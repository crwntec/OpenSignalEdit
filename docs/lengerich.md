# Example layout: Lengerich (Westf)

A complete layout built with OpenSignalEdit: the station of **Lengerich (Westf)** (ELEN) with its
neighbours Natrup-Hagen and Sudmühle, a timetable of 75 trains, and its own branding. Download it,
export it once, and play it as a separate game next to your normal installation.

| | |
|---|---|
| Project file | [`lengerich_lf.json`](lengerich_lf.json) |
| Panel | 80 × 26 tiles |
| Timetable | 75 trains, starting 4 October 2026, 12:00 |
| Installs as | `Documents\OpenSignalEdit\Lengerich\Lengerich.exe` |

## What you need

- **OpenSignalEdit**: the latest zip from the [Releases](https://github.com/crwntec/OpenSignalEdit/releases) page
- **Zentralstellwerk Würzburg Hbf**, installed. Lengerich is built on top of it: the trains use its
  vehicles and consists. The installation itself is not changed.

## Install

1. **Download the project.** Open [`lengerich_lf.json`](lengerich_lf.json) on GitHub and click
   *Download raw file* (the download icon above the file), or save
   <https://github.com/crwntec/OpenSignalEdit/raw/main/docs/lengerich_lf.json>.
2. **Start OpenSignalEdit** and, when asked, choose `Zentralstellwerk Würzburg Hbf.exe` in your Würzburg
   installation (usually `C:\Program Files (x86)\Signalsoft\Zentralstellwerk Würzburg Hbf`). If you use
   OpenSignalEdit already with another game, switch under *Settings → Game → Choose…*.
3. **Open the project**: *File → Open* (or `Ctrl+O`) and pick `lengerich_lf.json`.
4. **Export**: click **Export all** (top right). The first export copies the game and takes a moment; when
   it is done the route validator at the bottom shows the result of the pack step.
5. **Play**: *Settings → Game → Start exported game*, or start
   `Documents\OpenSignalEdit\Lengerich\Lengerich.exe` directly. A desktop shortcut to that file works too.

Lengerich runs as its own copy with its own name, icon and start screen; Würzburg stays playable as before.

## Update or remove

- **Newer version of the project**: download it again, open it and click **Export all**. Only changed
  files are copied, so this is quick.
- **Remove**: delete the folder `Documents\OpenSignalEdit\Lengerich`. Nothing else was installed.

## Change it

The project is an ordinary OpenSignalEdit project: rearrange the panel, add trains, rename the game in
*Settings → Branding*, then save it under a new name (*File → Save as*) and export again. With branding
turned off, the export goes to `Documents\OpenSignalEdit\Zentralstellwerk Würzburg Hbf` instead.

## Troubleshooting

| Problem | What to do |
|---|---|
| Export fails with "No write access" | Choose another export folder under *Settings → Game → Export folder*. |
| Export fails because a file is in use | Close the exported game (Lengerich.exe) and export again. |
| Tiles are missing or the welcome dialog keeps coming back | Choose the Würzburg installation again under *Settings → Game*; the folder must contain `NWH_data.dll` and `system_de.dat`. |
| Windows SmartScreen warns about Lengerich.exe | The exported exe is a renamed copy of the game's exe; choose *More info → Run anyway*. |
