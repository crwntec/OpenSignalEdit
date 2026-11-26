# Timetable Documentation — Signalsoft Rail Dispatching Simulation

## 1. Overview and architecture

This document describes how the timetable data set is stored, loaded, interpreted and turned into running trains. Primary sources: the decompiled simulation source in `decompile/` and the reference timetable `WürzburgTimetable 2021/`. The SignalWiki knowledge base is background only.

Terminology follows the wiki: **Load Class** vs **Load Type**, **Special Date** vs **Period Template**, etc. (see Glossary).

### 1.1 Container and optimisation
- A `.timetable` file is a ZIP archive. The reference data is already extracted under `WürzburgTimetable 2021/`.
- The reference uses the **combined-files** optimisation: one `data.xml` per category where possible, and one file per stabled train. `manifest.xml` reports `BundledTrains=true` and `BundledConsistTemplates=true`.

### 1.2 Top-level structure (WürzburgTimetable 2021)
- `manifest.xml` — metadata, regions, default period.
- `expertLevels.xml`
- `specialdates.xml`
- `translations.xml`
- `UNIVERSAL/`
  - `activityCodes.xml`
  - `autosteering.xml`
  - `orders.xml`
  - `paths.xml`
  - `consisttemplates/data.xml`
  - `loadclasses/*.xml` (15)
  - `loadtypes/*.xml` (41+)
  - `physics/` (directory)
  - `stabledtrains/*.xml` (385 files, one per stabled train)
  - `trains/data.xml` (combined)
  - `vehicles/` (directory)

## 2. Timetable package structure (file tree, formats, field reference)

### 2.1 File tree
```
WürzburgTimetable 2021/
  manifest.xml
  expertLevels.xml
  specialdates.xml
  translations.xml
  UNIVERSAL/
    activityCodes.xml
    autosteering.xml
    orders.xml
    paths.xml
    consisttemplates/data.xml
    loadclasses/*.xml
    loadtypes/*.xml
    physics/
    stabledtrains/*.xml   (one file per stabled train)
    trains/data.xml       (combined)
    vehicles/
```

### 2.2 Trains (`trains/data.xml`, root `<ArrayOfTTrain>`)
Each `<TTrain>`:
- Attributes: `ID`, `TrainID`, `Region`, `Template`, `Phys`, `Type`, `Origin`, `Destination`, `Start_NX`, `End_NX`, `SortingTime`, `HeadedTowards`, `SourceInfo` (optional).
- Child `<Stop>`: `Station`, `Platform`, `FriendlyName`, `Arrive`, `Depart` (optional dates).
- `<Rules>`: `<PeriodsRunning><Period/></PeriodsRunning>`, `<Running Days="MTWTF--" />`.
- `<EP>`: `Layout`, `Time`, `Track`, `steering`.
- `<InactivityCode>` or `<Code>`.
- `<PathTemplateID>`, `<PathTemplateIDLeft>`, `<PathTemplateIDRight>`.

Example (lines 3-25): TrainID `827`, Template `222`, Phys `16`, Type `ICE-W`, Origin Köln Hbf, Destination München Hbf, SortingTime `2017-01-02T05:48:00`, Running Days `MTWTF--`.

### 2.3 Stabled trains (`stabledtrains/*.xml`, root `<StabledTrain>`)
Attributes: `Region`, `ID`, `TrainID`, `Direction`, `TrainModel`, `ConsistTemplate`, `Station`, `Position`, `StartTime`, `EndTime`, `IsStaffed`, `StartAtMovementOrder`.
Children: `<Train>` (referenced train number), `<Tracks>` list of track names, `<Rules>` with PeriodsRunning/Running.

Example (`24184_385.xml`): TrainID `24184`, Direction `Right`, TrainModel `28`, ConsistTemplate `197`, Station `FFU`, Position `145.72`, StartTime `2020-05-22T04:43:00`, EndTime `2020-05-22T05:49:00`, Track `8AT`.

### 2.4 Paths (`paths.xml`, root `<Paths>`)
Each `<Path>`: `ID`, `Direction` (Left/Right), `Description`, `Station`. Children `<Track Track="…" />`.

### 2.5 Activity codes (`activityCodes.xml`)
Small file (626 B); defines codes used in trains (e.g. `InactivityCode`, `Code`). See file for exact values.

### 2.6 Consist templates (`consisttemplates/data.xml`)
Large (1.8 MB). Defines consist templates referenced by `Template`/`ConsistTemplate`.

### 2.7 Load classes/types (`loadclasses/*.xml`, `loadtypes/*.xml`)
Per-class and per-type XML; Load Type belongs to Load Class.

### 2.8 Special dates (`specialdates.xml`)
Holidays/special dates with day/month/year and mapping to a weekday.

### 2.9 Translations (`translations.xml`)
Localised strings keyed by code.

### 2.10 Auto steering (`autosteering.xml`)
Train-ID-based renumbering rules (Add/Remove/Change/Increment).

### 2.11 Physics (`physics/`), vehicles (`vehicles/`)
Physics = TrainTypes; vehicles = vehicle definitions.

## 3. Core concepts
- **Trains**: scheduled services with stops, periods, running days, path template IDs, entry point (EP).
- **Stabled trains**: trains present on tracks at simulation start, with start/end times.
- **Paths**: ordered track lists used for routing.
- **Periods/Special dates**: determine which trains run on a given date.
- **Consists/Vehicles/Physics/Loads**: define rolling stock and freight.
- **Orders**: soft orders (shunting/movement).
- **Expert levels**: difficulty gating.
- **Activity codes**: inactivity/operational codes.
- **Auto steering**: panel train ID renumbering.
- **Translations**: localised remarks/instructions.
- **Regions**: single region `UNIVERSAL` in this data.

## 4. Runtime behaviour
Loading -> date/day-type resolution -> train selection -> spawning -> path following -> stops/dwell -> activity codes -> orders -> removal/turnaround. Time handling and delays are implemented in `Signalling.dll` (not decompiled here); behaviour is INFERRED from data (times as ISO-8601 with day offsets possible).

## 5. Worked examples
- Passenger: TrainID 827 (ICE-W) Köln→München, stops at Würzburg Hbf etc.
- Freight/stabled: TrainID 24184 stabled at FFU track 8AT.
- Special date mapping: see specialdates.xml.
- Auto steering: see autosteering.xml.

## 6. Validation and sanity checks
Wiki lists: StabledTrainCollisions, MissingTrainData, MissingReferences, PlatformStopStationNames. Implementation in Signalling.dll (UNKNOWN exact method names).

## 7. Legacy .mdb to .timetable mapping
See wiki table; verify in source (UNKNOWN exact importer).

## 8. Wiki reconciliation
- CONFIRMED: optimisations, special dates mapping, regions, physics, load classes/types, auto steering types, sanity checks list.
- NOT FOUND/UNKNOWN: exact column-level field definitions; importer code.

## 9. platforms.xml (layout-derived platform/track mapping)

Structure:
- Root `<PlatformLocations>`.
- `<Location name="…" abbr="…">` per station.
- `<Platform name="…" showName="…">` groups tracks.
- `<Track name="…" public="…" preferredStop="…" distanceFromSignalLeft="…" distanceFromSignalRight="…" orientation="above|below" />`
- `<StopMarker track="…" dir="L|R" distFromLeft="…" trainLength="…" />` defines dwell positions.

Usage for timetable generation: train stops reference `Station` + `Platform` (friendly name). The generator can map a desired platform/track to a station and validate track names against `platforms.xml` and `infrastructure.xml`.

## 7. Code analysis (Signalling.decompiled.cs)

### 7.1 Loading entry point
- `LoadTimetableFromXML(path, scenario)` (Signalling.decompiled.cs ~46611) reads the ZIP via `TimetableDataCollection.Read(stream)`, validates metadata (`GetTimeTableMetaData`, `TimeTableMetaData.IsValid`), then loads in order:
  1. `TimetableExpertLevels`
  2. `TrackAliases`
  3. `Freight.LoadFromTimetable`
  4. `LoadVehicleTemplates`
  5. `LoadConsistTemplates`
  6. `consistList.LoadConsistPhysics`
  7. `schedule = new Schedule(timetableDataCollection, scenario, this)`
  8. `LoadOrders`
  9. `LoadStackHelpers`
  10. `LoadPathTemplates` (unless `DoNotUsePathTemplates`)
  11. `LoadPridges` (BridgeSchedule)
  12. `LoadStabledTrains` (if `STABLEDTRAINSEXPERT`)
  13. Auto-steering entries applied to tracks (`TrackByDescription`, `TrainNumberChangeList`)

### 7.2 Schedule class
- `Schedule` (~58123) represents the running timetable; constructed from `TimetableDataCollection`. Train selection/spawning logic lives here (details INFERRED; exact methods not yet extracted).

### 7.3 Stabled trains
- `LoadStabledTrains` called only if `Settings["STABLEDTRAINSEXPERT"]` true and not `Loading`/`NoTrains`. Errors shown as "StabledTrains Train Loading Error".

### 7.4 Orders
- `LoadOrders` builds `SoftOrders` dictionary (train -> MovementOrderList) from `data.Orders.Orders`; calls `schedule.FilterRejectedOrders()`.

### 7.5 Consists/vehicles/physics
- `LoadConsistTemplates`: maps `TConsistTemplate.ID` -> `RollingStockList` from `consistTemplate.Vehicles`.
- `LoadVehicleTemplates`, `consistList.LoadConsistPhysics`, `Freight.LoadFromTimetable` handle vehicles/physics/loads.

### 7.6 Auto steering
- For each `TAutoTrainPattern` with matching `Layout` (station code), resolve track via `TrackByDescription`; append entries to `track.TrainNumberChangeList`; warn if track missing.

### 7.7 Metadata validation
- `GetTimeTableMetaData` / `TimeTableMetaData.IsValid` enforce meta table consistency on load.

## 10. Proposed automated timetable generation plan

1. **Inputs**: layout (`platforms.xml`, `infrastructure.xml`), base timetable template (universal files), date range, service patterns.
2. **Copy universal assets** unchanged: `physics/`, `vehicles/`, `loadclasses/`, `loadtypes/`, `consisttemplates/`, `activityCodes.xml`, `translations.xml`, `expertLevels.xml` (or regenerate IDs).
3. **Generate trains**:
   - For each service pattern, create `<TTrain>` entries in `trains/data.xml`.
   - Assign `TrainID`, `Origin`, `Destination`, `Start_NX`/`End_NX`, `SortingTime`.
   - Build `<Stop>` list using station/platform names from `platforms.xml`; set `Arrive`/`Depart`.
   - Set `<Rules><Running Days="…" /></Rules>` and `<PeriodsRunning>`.
   - Assign `PathTemplateID*` from generated `paths.xml`.
   - Set `<EP Layout Track steering>` based on spawn tracks from infrastructure.
4. **Generate paths** (`paths.xml`): ordered track lists per route using infrastructure/routenetwork.
5. **Stabled trains**: create one file per stabled train in `stabledtrains/`, with tracks from platforms/infrastructure and time window.
6. **Special dates & periods**: generate `specialdates.xml` and period templates; map holidays to weekdays.
7. **Auto steering**: generate `autosteering.xml` rules if needed.
8. **Manifest**: set metadata, regions, default period.
9. **Validation**: run sanity checks (missing data, references, platform names, stabled collisions).
10. **Package**: zip into `.timetable`.

## 11. Open questions
- Where trains data is referenced in code (Signalling.dll parser not available).
- Exact date/day-type resolution and time rollover logic.

## 10. Glossary and source index
- Load Class: freight class.
- Load Type: specific load.
- Special Date: holiday mapping to weekday.
- Period Template: reusable running period.
- Sources: `WürzburgTimetable 2021/...`, `decompile/`.
The simulation loads the timetable package at start-up, resolves which trains run for the current date/day-type, spawns them, and drives them along paths/stops. Trains, paths, periods, special dates, vehicles, consists, orders, expert levels and activity codes are represented in memory by classes in `Signalling.dll` (not decompiled to source in this repo; only string/metadata evidence is available). Decompiled application code in `decompile/Zentralstellwerk Würzburg Hbf/` consumes these via `sim`/`schedule`.

> Note: The decompiled application source does not contain the timetable parser itself; parsing lives in `Signalling.dll`. Behavioural claims below are tagged CONFIRMED/INFERRED/UNKNOWN accordingly.

## 12. trains/data.xml field reference (verified against Signalling.dll)

Traced in `decompile/signalling-decompiled/Signalling.decompiled.cs` (`TTrain`, `TStop`, `TEntryPoint`, `TScheduleRules`, `Schedule.AddItemsFromXMLTimetable`, `TimeTableItem.ParseRawPlatformData`) and checked by loading generated files with the game's own `TimetableDataCollection.Read`: the full Würzburg `data.xml` (2807 trains) survives a LayoutMaker import/export round trip field-identical.

- **Reading**: `ReadStops` reads `<Region>/trains/data.xml` only when `manifest.xml` has `<BundledTrains>true</BundledTrains>`. Deserialized with `XmlSerializer` into `List<TTrain>` (root `ArrayOfTTrain`).
- **`EP@Layout`** must equal the layout's `StationABBR` (simManifest.xml); trains without such an EP are skipped.
- **`EP@Track`** must be a track of type `SpawnPoint` (or a Bermuda track). An existing track of another type throws `TimeTableException` ("Entry point … wrong track type") and aborts loading; an unknown track silently drops the train. Prefix `L_`/`R_` forces the spawn direction. `ORDER` = spawned by a movement order.
- **`EP@Time`**: only the time of day is used; `EP@Day` shifts the running day. `SortingTime` only sorts.
- **Stops** are flattened to `RawPlatformDataString` = `Station,Platform,FriendlyName,HH:mm,HH:mm,CTA` per stop, split on `,` (so no commas in names). Seconds are dropped. `Station` must equal `platforms.xml` `Location@name` and `Platform` a `Track@public` of that location (`Platform.Number`); otherwise the stop is ignored (DevMode shows "Platform not found"). Stops without `Platform` are information only.
- **Running days**: `<Running Days="MTWTFSS"/>`, exactly 7 chars, index 0 = Monday, `-` = not running.
- **Periods**: `TScheduleRules.RunsNow` requires a matching `<PeriodsRunning><Period/>` (empty `Period` = all time) **or** a date in `<DaysRunning>`. An absent/empty `PeriodsRunning` means the train runs only on the listed dates.
- **`Start_NX`/`End_NX`** must be present (possibly empty): the game calls `EndNX.ToUpper()` without a null check.
- **`Template`** = `consisttemplates/data.xml` `TConsistTemplate@ID`, **`Phys`** = `physics/<ID>.xml`.

## 13. Shipping a timetable inside NWH_data.dll

`Sim.LoadTimeTable` falls back to `LoadTimeTableFromResource` (setting `USEDEFAULTTIMETABLE`, no valid licence key, or the internal timetable selected), which reads `rmPanel.GetObject("default_timetable")`. `rmPanel` is the `ExternalResourceManager` built from the layout zip (`Layout` resource), and it looks in that zip before falling back to the DLL resource. So a file `default_timetable.zip` inside the layout zip (key `default_timetable`) replaces the built-in timetable without touching any other DLL entry. The inner zip is a plain (unencrypted) `.timetable` archive.

Tooling: the LayoutMaker "Timetable" mode edits the trains and stores them in the project file; "Export all" writes `LayoutMaker/export/timetable/trains.xml`, and `packer/pack.cmd` runs `LayoutPack … --timetable "Lengerich Timetable"`, which zips that base folder with `UNIVERSAL/trains/data.xml` replaced and adds it to the layout zip.
