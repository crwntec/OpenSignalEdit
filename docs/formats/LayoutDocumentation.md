# Layout Documentation
> **Document status.**
> Status tags below follow the original convention: **[confirmed]** = a decompiled line, the working `LoopExample/Layout/`, or the game's own `SimData_*.txt` was read and matches the claim. **[code only]** = extracted from decompiled source, no shipped data example was checked. **[unknown]** = undecided; needs a game run.
> Two items have been downgraded from the earlier draft:
> - `§5.3` track wiring was previously attributed to `LoadAutomaticBlocks`; that is almost certainly wrong (see the note there). Treat it as **[code only]**.
> - Examples in `§4e` were previously labelled "smallest working"; the earlier versions had two bugs (a nonexistent SVG and the endbutton direction rule inverted) that made them produce `Routes: 0`. They are corrected here and now genuinely work, but the correction itself is **[code only]** — run them once to confirm.

---

## 1. Overview

The game ("Zentralstellwerk Würzburg Hbf") loads its interactive panel from a single resource: the **Layout** — a password-protected zip embedded as a byte-array resource (`NWH_data.Layout`) inside `NWH_data.dll`. This document specifies every component so a tool (e.g. `LayoutMaker/`) can generate a complete, valid Layout from scratch.

### 1.1 `infrastructure.xml` — railway infrastructure

Defines logical railway infrastructure: tracks (`InfraTrack`), switches (`InfraSwitch`), signals (`InfraSignal`), end buttons (`InfraEndbutton`). Full per-field reference in §4.2.

### 1.2 `panel.xml` — control panel layout

Tile grid; each `<Tile x y>` holds multiple `<Layer>`s, one `LayerConnection` per rail span, one `<Signal>` per bound signal/endbutton. Full reference in §4.1.

### 1.3 `platforms.xml` — stations and platforms

Locations, platform edges, stop markers. Full reference in §4.3.

---

## 2. Container and loading

**[confirmed]**

- Layout zip bytes live in embedded resource `Layout` of `NWH_data.dll` (`Main.LoadPanelWAD`, `Main.cs:8164-8180`).
- `Main.LoadWADData(ZipFile)` (`Main.cs:8243-8259`): password `xJCGSPfQprwFB57`; key = `Path.GetFileNameWithoutExtension(name).Replace(' ','_')`; case-sensitive; first occurrence of a duplicate key wins.
- Unpack errors swallowed into a `MessageBox`; a partial dict then falls back per key to the embedded resource tier.
- `ExternalResourceManager` (Common.dll): `GetObject(name)` → external dict else embedded; `GetString(name)` consults simManifest `<data name>` first, then zip dict, then embedded. Missing → `null`, no exception.
- Embedded fallback: `NWH_data.dll`'s own ResourceManager contains its own `Layout` blob, consulted for every missing key.
- Engine-side system data (`data` from `extract.py`) is a second tier: `system_de.dat` → inner zip (password `Ti1R3E3eg433kK51Cs7b`) → XOR-decrypted with 147 into `SystemDataCache` → `sim.rmSystem`. All tile/signal SVGs, sounds, `groupbuttons`, `ZNP801_visual` come from here, **not** from the panel zip.
- `Sim` is constructed as `new Sim(this, CurrentPanelWAD, System_DE.ResourceManager, startDateTime, localization)`; exposes `sim.rmPanel` and `sim.rmSystem`.

---

## 3. Loader inventory

Same table as before (§3.1) with the following corrections:

- **`commsystem`**: previously listed as `no? [code only]`. Now **[confirmed]** — `CommSystem.LoadChannels` throws when the key is missing; shipped layouts always carry `<CommSystem/>`. Classify as **required**. This closes open question §9.
- **`crossings`**: `<crossings>` may be a zero-length file; `GetString` returns `""` → loader skips. That is the shipped Würzburg case.
- **`LoadAutomaticBlocks`**: full file format and runtime semantics are now in §4.11. The earlier draft attributed graph wiring to `LoadAutomaticBlocks`; that attribution is [code only] and probably wrong (see §5.3).
- Constructor order unchanged (see §3.5).

---

## 4. Per-file formats

### 4.1 `panel.xml` (`panel`)

Grid root: `<Tiles width="W" height="H">`. `width`/`height` are informational; the real extent is recomputed from tile coordinates (`TileGridFactory.LoadTileData` → `ComputeHeight`).

#### 4.1a Tile geometry — **[confirmed] via working `LoopExample/Layout/panel.xml`**

- A `<Tile x="gx" y="gy">` covers the absolute coordinate box
  `x ∈ [6·gx, 6·(gx+1)]`, `y ∈ [6·gy, 6·(gy+1)]`.
- A horizontal rail inside the tile has `Coords="6·gx, 6·gy+3; 6·(gx+1), 6·gy+3"` (a lane sits 3 units below the tile's top edge).
- A junction tile splits its cell into three branch spans:
  - `base`: from the cell's left edge into the junction point,
  - `normal`: continues to the cell's right edge,
  - `reverse`: curves from the junction to a cell-edge midpoint (`6·gx+3, 6·gy` at the top, or the bottom analogue).
- A lane change between two adjacent tile rows is a diagonal tile connecting e.g. `(6·gx+3, 6·(gy+1))` to `(6·(gx+1), 6·gy+3)` — visually a `tracks\right_down60.svg`-family tile.
- `Coords` is parsed and stored but never read. Using `0,0;0,0` is fine but do not omit it.

#### 4.1b Recognised attributes

**Tile level:** `isFlipped`, `assocSignal`, `announceSignal` + `announceTriggerTrack` + `announceTriggerDistance`, `rrxReference`, `directionIndicatorSignal`, `SBETLights`, `DefectIndicators`, `memStackID` (+`memStackRegister`, `memStackFocus`), `<RRX name=…>` child.

**Layer level:** `number`, `visualPath` (required — basename looked up in `AuxSystemData`; a missing basename throws), `networkPath` (**never read by the code** — cosmetic only; §13 item 10), `trackDescription`, `color`, `multicolor` (`;`-separated), `decals`, `staticIndicators`, `staticLabels`, `stackOrder`, `configLayersOff`, `fbmTracks`, `label`, plus conditional flags `routeLock`, `manualLock`, `disabledIndicator`, `noBaseIndicator`, `noRRXAlwaysOn`, `noRRXAutoLock`, `noRRXBroken`, `noBlueLight`, `noDirectionExitLockLight`, `noTrainRouteButton`, `noSubsidiaryIndicator`.

**Connections:**
`<LayerConnection Coords="x1,y1;x2,y2" Level="0" Track="…" [Switch="…"] [Branch="base|normal|reverse"] [BranchFlip="true"] [Extension="id;branch"] />`

- `Track=` names an `InfraTrack.trackName`.
- `Switch=` + `Branch=` bind the SVG's `BASE`/`NORMAL`/`REVERSE` subgroups to a live switch.
- `BranchFlip="true"` swaps the meaning of `NORMAL`↔`REVERSE`.
- **`Extension="id;branch"`** — **[confirmed]** via the `LoopExample/Layout/` diffs: it wires a *neighbouring tile's* rail span to that switch's branch, so the span colours and locks together with the switch state. Without it, the rail beyond the switch tile renders as an independent block and will not reflect switch position. Only emit `Extension` on spans that are physically part of the switch's base/normal/reverse branch. Do not put it on ordinary plain-track tiles (see the bug fixed in `changes.txt` where `T001AT`/`T002AT` spans incorrectly carried `Extension="001;…"`, causing the whole track to highlight when only the immediate branch should).

**Signals:**
`<Signal Name="931I" Type="EndGeneral" Part="A" Direction="Left" Level="2" Coords="48,93" />`

| `Type` | Resolves to | Function |
|---|---|---|
| `Signal` | `SignalByName(name)` | main/shunt/distant signal tile |
| `EndGeneral`, `EndMain`, `EndShunt`, `EndRepeater` | `EndButtonByName(name)` | generic / train / shunt / repeater end button |
| `Distant`, `Repeater` | `DistantSignals.Find(…)` | distant-signal / repeater tile |

`Part="A|B"` distinguishes the two signals that may share a tile. `Direction` is a **cosmetic/editor-facing hint**; functional direction comes from the infrastructure `<type>` (§4.2.4, §4.2.5).

#### 4.1c SVG group naming conventions

| Tile class | Required groups inside the SVG |
|---|---|
| track (straight/curve/block) | `TRACKA` (upper) or `TRACKB` |
| switch / derailer | `SWITCHA` (or `SWITCHB`); inside it `BASE`, `NORMAL`, `REVERSE`; alongside `ROUTELOCK`, `MANUALLOCK`, `DESCRIPTION`/`DESCRIPTIONA|B`, `HITEASY`/`HITEXPERT`, `BUTTONS` |
| signal / end | `BUTTONMAINENDLEFT|RIGHTA` (per tilePart), `DESCRIPTION`, `SIGNALA|B`, optional `ROUTELOCK`, `ZBLOCKLEFT/RIGHT`, `SUBSIDIARY`, `DISABLED`, `ALWAYSON`/`AUTOMATIC`/`LOCKAUTOMATIC`/`BROKEN`, `BUTTONMAIN…` |
| crossing / BUE | `REVERSE_1_`/`NORMAL_1_`, `ROUTELOCK`, `MANUALLOCK`, `DESCRIPTION`, `BASE`, `ALWAYSON`, `BROKEN`, `LOCKAUTOMATIC` |
| automation & aux panels | `DESCRIPTION_1_`/`DESCRIPTION`, `GENERICBUTTON`, `USERTEXT`, `DECALS` |
| block-track button | `BUTTONBLOCKTRACK` |

Flag removals (`routeLock="false"`, `disabledIndicator="true"`, `noSubsidiaryIndicator="true"`, …) cause the engine to delete the matching group from the tile's vectors.

#### 4.1d Tile-SVG catalogue (by prefix)

**Corrected:** `signal_main_left.svg` does **not exist**. Use `signal_exit_main_left.svg` for an exit signal facing a westbound driver, and the appropriate `signal_*` variant for others. Verify each `visualPath` basename against `LayoutMaker/src/assets/tiles/` before emitting.

| Prefix | Count | Purpose |
|---|---|---|
| `straight_*` | 128 | straight segments, block/script variants |
| `left_*`, `right_*`, `up_*`, `down_*`, `Eest*` | 97 | curves and lane-change segments |
| `switch_*` | 123 | points; naming rule below |
| `derailer_*` | 44 | derailers |
| `crossing_*` | 15 | road crossings |
| `BUE_*` | 18 | level-crossing UI indicators |
| `signal*` | ~475 | main / shunt / distant / auxiliary signals (no `signal_main_left`) |
| `BUTTON_*` | 2 | collar-lock badges |
| `text_*` | 3 | labels |
| `blocktest_*` | 2 | block-track buttons |
| `empty*` | 22 | filler tiles |
| `Static-*`/`static_*` | 103 | static overlays |
| `S59NORoutePossible_*` | 24 | "no route" overlays |
| `bridge1`, `BLISTOE_S59`, `BUFFER`, `Smoke*`, `SwitchClimb*` | varies | bridges / buffers / mechanical |

**Switch naming rule** — `switch_<stem side>_<reverse direction>60M`, verified against Würzburg:
- `switch_left_up60M` — stem on the left, reverse exits upward (W086).
- `switch_left_down60M` — stem on the left, reverse exits downward (W115).
- `switch_right_up60M` — stem on the right, reverse exits upward (W139).
- `switch_right_down60M` — stem on the right, reverse exits downward (W88).

The `M` suffix denotes the standard variant; `_AXLE`, `_S59`, `_blue` variants exist for other families.

**Tile library stats** (from `LoopExample/tile_library.json`, generated by `scratch/tile_library.py` over Würzburg `panel.xml`):
- 7600 tiles, 75 distinct `visualPath` values, exactly 1 flipped tile at (111,37).
- Only the `statics\empty*` placeholders and one real track tile have inconsistent local geometry across uses; all `switches60\*` SVGs have exactly one geometry.
- Boundary-endpoint adjacency acceptance rate ≈ 93.9% (7837/8344); the residual is dominated by (a) tiles with no rail at all, (b) `groupbuttons\PANEL*` tiles whose rail is drawn inside the button graphic, and (c) switch reverse branches terminating on `BUFFER` rows.

- Each `visualPath` is mapped to `AuxSystemData` by basename only; subfolders may differ from real data but the basename must be unique.
- Missing `panel` key → uncaught `LoadXml(null)` exception. Malformed XML → uncaught. Unknown attributes ignored. Dangling references only surface in DevMode.

---

### 4.2 `infrastructure.xml` (`infrastructure`)

**[confirmed]** — deserialized by `XmlSerializer(typeof(InfrastructurePackage))`. Property names map 1:1 to XML element names.

#### 4.2.1 Root

```
<Infrastructure>
  <SupportsNeighbourBlockProperties>true|false</SupportsNeighbourBlockProperties>
  <Tracks>       <InfraTrack>…</InfraTrack> …    </Tracks>
  <Switches>     <InfraSwitch>…</InfraSwitch> …  </Switches>
  <Signals>      <InfraSignal>…</InfraSignal> …  </Signals>
  <Endbuttons>   <InfraEndbutton>…</InfraEndbutton> … </Endbuttons>   <!-- optional -->
  <DistantSignals> <InfraDistantSignal>…        </DistantSignals>     <!-- optional -->
  <Neighbours>   <InfraNeighbour>…              </Neighbours>         <!-- optional -->
</Infrastructure>
```

#### 4.2.2 `InfraTrack`

| XML element | Type / default | Functional vs cosmetic |
|---|---|---|
| `<type>` | `Boundary`, `Interior`, `OrangeLight`, `SpawnPoint`, `SpawnPointWithBell` | **Functional** — `SpawnPoint*` is a train-spawn boundary |
| `<length>` | int m, 50 | **Functional** — sec length, sensor distance, overlap |
| `<maxSpeed>` | int km/h, 30 | **Functional** |
| `<trackName>` | string | **Functional; primary key** |
| `<spawnDirection>` | `Left` / `Right` | **Functional** — train facing / spawn side |
| `<friendlyName>` | string | cosmetic (panel label) |
| `<wrongLine>` | `Normal`, `WrongLine`, `NeighbourWrongline` | **partly functional** — wrong-line restrictions |
| `<logicalGroup>` | string, `LG001` | grouping — see the visibility invariant in §4e |
| `<linksToSwitches>` | string | legacy editor field; not read |
| `<Sensors>` | `InfraSensor` list | **functional** for departure/track sensors |
| `<AdditionalProperties>` | `TrackProperties` | optional; see source for full field list |

`TrackProperties` fields and defaults as in the original §4.2.2.

#### 4.2.3 `InfraSwitch`

| XML element | Type / default | Functional |
|---|---|---|
| `<speedNormal>` / `<speedReverse>` | int km/h, 30 | **Functional** — blade-position Vmax |
| `<lengthNormal>` / `<lengthReverse>` | int m, 50 | **Functional** |
| `<description>` | string | **key**; referenced from `panel.xml` `Switch=` and `routenetwork.txt` `W…` |
| `<logicalGroup>` | string | grouping |
| `<priorityNormal>` / `<priorityReverse>` | string `"10"` / `"0"` | route priority [code only] |
| `<S600ID>` | string | panel part id |
| `<IsFlipped>` | YN | cosmetic |
| `<AdditionalProperties>` | `SwitchProperties` | optional flags |

#### 4.2.4 `InfraSignal`

Fields as in the original §4.2.4. **Key functional field:** `<type>` is `L` or `R` and maps 1:1 to `SignalDirection.Left`/`Right` — i.e. the travel direction the signal governs. `panel.xml` `<Signal Direction="…">` is cosmetic and does not override this.

`<classification>` selects the signal kind and whether it becomes a block signal; see §4.12a.

#### 4.2.5 `InfraEndbutton`

```
<InfraEndbutton>
  <type>L|R</type>          <!-- NOTE: inverted vs InfraSignal -->
  <name>…</name>
  <S600Name>…</S600Name>
  <number>…</number>        <!-- optional -->
  <repeaterSignal>…</repeaterSignal>
  <IsFlipped>No</IsFlipped>
</InfraEndbutton>
```

**Direction rule** — **[confirmed]** (see `ROUTE_RULES.md §2` for citations and worked example):

- `<type>L</type>` → runtime `EndButton.direction = Right` → this end button **accepts a Left-travelling route** (i.e. a route whose start signal is type `L`).
- `<type>R</type>` → runtime `EndButton.direction = Left` → this end button **accepts a Right-travelling route** (start signal type `R`).

Put another way: the `<type>` on an end button names the *accepting travel direction*, matching `InfraSignal.<type>`. The earlier draft only described the field type and omitted this rule, which is why the Example A/B end buttons were originally wrong — a type-R signal walking Right was being stopped by a type-L endbutton that rejected it, yielding `Routes: 0`.

#### 4.2.6 `InfraDistantSignal`

`<name>`, `<direction>` (L/R), `<distanceFromSignal>` (m), `<assignedTrack>`, `<type>` (`Distant`/`Repeater`).

#### 4.2.7 `InfraNeighbour`

```
<InfraNeighbour>
  <name>WEST</name>
  <Tracks>
    <NeighbourTrackProperties>
      <Name>SPAWN_WEST_0</Name>
      <IsNormalTrack>false</IsNormalTrack>
      <IsWrongLineTrack>false</IsWrongLineTrack>
      <BlockCallForAuth>true</BlockCallForAuth>
      <BlockAutoFlip>false</BlockAutoFlip>
      <BlockBackFlip>false</BlockBackFlip>
      <BlockInboundIsInformOnly>false</BlockInboundIsInformOnly>
      <BlockInboundIsWrongLine>false</BlockInboundIsWrongLine>
      <NeighbourPrefersPhone>false</NeighbourPrefersPhone>
    </NeighbourTrackProperties>
  </Tracks>
</InfraNeighbour>
```

Used to describe how an outside box joins; the working `LoopExample/Layout/infrastructure.xml` includes WEST and EAST stubs listing `SPAWN_WEST` / `SPAWN_EAST`.

#### 4.2.8 Annotated real record

As in the original §4.2.8.

**Functional vs cosmetic quick list:** functional → `type`, `length`, `maxSpeed`, `trackName`, `spawnDirection`, `wrongLine`, `Sensors`, additional properties that alter routing. Cosmetic/editor-only → `friendlyName`, `logicalGroup` (also used for overlays), `IsFlipped`, editor x/y. Legacy → `linksToSwitches`, `itemLeft/Right`, `linksToMirrors`, `nearestSignal`.

---

### 4.3 `platforms.xml` (`platforms`)

Unchanged from §4.3 of the previous draft. `<PlatformLocations><Location …><Platform …><Track …/><StopMarker …/>…`. Missing → uncaught exception; empty root tolerated.

---

### 4.4 `routenetwork.txt` (`routenetwork`)

Rows are one comma-separated line per item, `#`-comments allowed.

| Row | Shape | Example |
|---|---|---|
| `T`/`S`/`E`/`X` | 3 fields: `ID,NeL,NeR` | `T935AT,S936,SC329` |
| `W` | 5 fields: `ID,NeLN,NeRN,NeLR,NeRR` | `W088,T933AT,S049,T933AT,S069II` |
| `!` exclusion | `!A,B` | `!NW078A,RW078B` |

Empty string is allowed as a neighbour where the row still has the right field count. Self-references throw. Missing key → ctor silently skips parse → dead network.

#### 4.4a Switch row semantics

Direction is the direction of travel; "Left"/"Right" refer to the abstract item graph as reached from the switch's own left/right bearer.

| Cell | Meaning |
|---|---|
| `NeLN` | neighbour reached turning Left with the switch in **Normal** |
| `NeRN` | neighbour reached turning Right with the switch in **Normal** |
| `NeLR` | neighbour reached turning Left with the switch in **Reverse** |
| `NeRR` | neighbour reached turning Right with the switch in **Reverse** |

**Row-mirrors-geometry rule** (verified in Würzburg): the *stem* side's cell repeats the same neighbour in the N and R columns. Examples:
- W086 (stem west): `W086,S069II,S068II,S069II,W078A` → left columns both `S069II`.
- W115 (stem west): `W115,S143II,W114A,S143II,W139` → left columns both `S143II`.
- W139 (stem east): `W139,S266I,W138AB,W115,W138AB` → right columns both `W138AB`.
- W88 (stem east): `W88,T339AT,S349,BUFFER,S349` → right columns both `S349`.

The working `LoopExample/Layout/routenetwork.txt` follows the same pattern:
- `W001,T203AT,S201,T203AT,S202` — stem side T203AT repeats.
- `W002,S101,T103AT,S102,T103AT` — stem side T103AT repeats.

#### 4.4b Passing loops and crossovers in Würzburg

A scan of Würzburg `routenetwork.txt` found **no** single-line passing loop (one line splitting into two parallel tracks and rejoining). Every doubling is a diamond crossover of two reverse branches joined directly — e.g. W115 (67,22) + W139 (67,23), W282 (121,3) + W328 (121,4), the W505–W508 scissors at (178,5)-(179,6).

The `LoopExample/Layout/` uses two independent single-end switches at opposite ends of the station (W001 with stem west, W002 with stem east) — that is the minimal passing-loop throat pair, and it is **not** modelled on a real Würzburg throat; it is composed from W086-style and W139-style tiles.

#### 4.4c Exclusions (`!A,B`)

Mutual non-adjacency pairs (parallel rails of a divided path that must not be route-linked). Any editor emitting parallel rails where the graph would otherwise link them must emit `!A,B`.

#### 4.4d Network ↔ infrastructure agreement

- `T<trackName>` must resolve via `TrackByDescription`; `S<desc>` via `SignalByName`; `W<desc>` via `SwitchByName`; `E<name>` via `EndButtonByName` — else the parser throws.
- Rows are directional; the opposite side's row must point back across the reverse of the same link.
- `BUFFER`, `DERAIL`, `DESPAWN` are fixed literal dead-end tokens.

#### 4.4e Route derivation (how a signal click becomes a route)

Unchanged from §4c of the previous draft. The full walk rule is in `ROUTE_RULES.md`; the summary in the original §4c stands, with one caveat: the phrase "wire `NextTrackLeft/Right` in `LoadAutomaticBlocks` (`:44044-44052`)" is probably a mislabel. `LoadAutomaticBlocks` reads a CSV of block sections and does not walk the network graph. The correct attribution of the graph wiring is `RouteList.GetNextTrack` at route-setup time. Treat this sentence as **[code only]** until verified.

---

### 4.5–4.21

Unchanged from the previous draft for: `steering.xml`, `visibilitygroups.xml`, `catenaryGroups.xml`, `catenaryConnectors.xml`, `commsystem.xml`, `crossings.xml`, `overridingsboxes.txt`, `rrcrossingboxes.xml`, `shapes.xml`, `nodes.xml`, `greasingTours.xml`, `znp801_logical.xml`, `buttondata.txt`, `simManifest.xml`, `simUIOptions.txt`, and the ignored/artefact list. Exception: `automaticblocks.txt` is documented separately in §4.11 below.

Two field additions:

- `§4.19 simManifest.xml`: **required** keys are `StationName` and `StationABBR`; date keys should be present so `Date*`-dependent code does not see `null`.
- `§4.9 commsystem.xml`: **required** — see §3 corrections. Ship `<CommSystem/>` at minimum.

---

### 4.11 `automaticblocks.txt` (`automaticblocks`)

An *automatic block* (Streckenblock) is a named sequence of tracks with a controllable direction. It is the only way a track gets an `AutomaticBlock`, and therefore the only way a `BUTTONDIRECTION` tile graphic becomes a live EaGT ("Erlaubniswechsel") button. **[confirmed]**

**Loading.** `Sim.LoadAutomaticBlocks()` (`Signalling.decompiled.cs:45718`), called at `:44041` *before* the panel is parsed (`:44059`). `rmPanel.GetObject("automaticblocks")` — a missing key falls back to the embedded `NWH_data` tier; if that also lacks it the result is `null`, which parses to an empty list (no exception). A layout without this file still loads; its direction tiles simply stay inert.

#### 4.11a Line format

Parsed by `Parser.ParseCommaSeparatedResource` (`Common.decompiled.cs:47050`):

1. `\r`/`\n` are replaced by `~`, then split on `~` → **one block per line** (`StringToArray`).
2. Lines whose trimmed text starts with `#`, plus blank lines, are dropped (`StripComments`).
3. Each remaining line is split on `,` (`ChainedList`, `Common.decompiled.cs:47037-47053`). Quotes are **not** grouping and do **not** protect commas — they exist only so the field can be `Trim('"')`-ed (cols 0, 3, 4, 13). Never put a comma in a name.
4. Whitespace is **not** trimmed in general. Cols 1, 2 and 5 are used verbatim, so a token like ` SPAWN_EAST_0` or ` LR` will not match (the track lookup returns `null` → uncaught throw; the direction `switch` falls through to `Neutral`). The quote-trimmed fields keep any surrounding spaces. Write `,name,` with **no spaces**. Only col 12 (`mode`) is `.Trim()`-ed, and the numeric cols tolerate spaces via `Convert.ToInt32`.

#### 4.11b Columns

| # | Field | Req | Notes |
|---|-------|-----|-------|
| 0 | `id` (description) | yes | unique; quotes trimmed |
| 1 | `leftTrack` | yes | `trackName` from `infrastructure.xml` (no `T` prefix) |
| 2 | `rightTrack` | yes | as above |
| 3 | `friendlyName` | yes | quotes trimmed |
| 4 | `abbr` | yes | quotes trimmed |
| 5 | `direction` | yes | `L` / `R` / `LR` / `RL` (§4.11c) |
| 6 | `occX` | yes | occupation-light X; `-1` = off |
| 7 | `occY` | yes | occupation-light Y; `-1` = off |
| 8 | `leftX` | yes | left-light X; `-1` = off |
| 9 | `leftY` | yes | left-light Y; `-1` = off |
| 10 | `rightX` | yes | right-light X; `-1` = off |
| 11 | `rightY` | yes | right-light Y; `-1` = off |
| 12 | `mode` | yes | `0`..`5` (§4.11d) |
| 13 | `a_number` | no | optional — only read when the line has >13 fields; quotes trimmed |

The light coordinates (`LightLocationLeft/Right/Occupation`, stored at `:134744-134746`) are never read by the signalling DLL — keep them all `-1`.

#### 4.11c Direction codes **[confirmed]** (`:45740-45762`)

| code | `DirectionFlag` (= `DirectionAtStartup`) | `InBoundDirection` |
|------|------------------------------------------|--------------------|
| `L`  | Left  | Left  |
| `R`  | Right | Right |
| `LR` | Left  | Right |
| `RL` | Right | Left  |

Any other value leaves both `Neutral`. `InBoundDirection` is consulted only for an *edge* block (§4.11f).

#### 4.11d Mode codes **[confirmed]** (`:45766-45792`)

| value | meaning |
|-------|---------|
| `0` | none |
| `1` | `CallForAuthorization` |
| `2` | `IsAutoFlipper` |
| `3` | `IsBackFlipper` |
| `4` | `InboundIsInformOnly` |
| `5` | `InboundIsWrongLine` |

Only one value applies per line. If a boundary track carries `NeighbourProps` and the layout does not infer neighbour data, these five flags are **overwritten** from the neighbour's `Block*` properties (`:45798-45806`).

#### 4.11e Track list — `AutomaticBlock.ComputeTracks` **[confirmed]** (`:134790`)

- Walk from `leftTrack` rightwards: add the track, stop once it equals `rightTrack` (the right track **is** included) → success.
- Each step is `RouteList.GetNextTrack(track, Direction.Right, network)` (`:17698`), which follows `network.Next("T"+description, Right)` and skips up to **5** intermediate non-track, non-switch nodes (signals, end buttons). Landing on a switch returns that switch's `LinkedTrack`.
- Maximum **50** steps. If `rightTrack` is never reached the method throws and `LoadAutomaticBlocks` swallows it (`:45807-45814`) → **the block is silently skipped**.
- A switch's `LinkedTrack` is the interior/stub track linked to it (`LinkSwitchesToTracks`, `:51273`). If that stub has no `routenetwork` row the walk dead-ends, so **a block cannot cross such a switch**.
- Lookup is by `Description` (`TrackByDescription`). A **missing** left/right track throws **uncaught** (`:45729-45736`) → layout load fails (unlike the unreachable case above).

#### 4.11f Runtime effect **[confirmed]** (`:134754-134760`, `:175639`, `:188425`, `:190539`, `:192351`)

- Sets `track.AutomaticBlock` on every computed track.
- Upgrades the tile's `BUTTONDIRECTION` group to `TileButtonType.Direction` and sets `HasEaGT`.
- Drives the direction arrows: `LOCKED` (`#FF4800`) while the direction is locked (occupied/cascade), otherwise `ON`/`OFF` per `AutoBlockDirectionLeft`/`Right` (which mirror `DirectionFlag`). With no block nothing is set, so the topmost `LOCKED` polygon of each arrow group stays visible — the "two red arrows" symptom.
- EaGT click, with EaGT active and exactly one `Direction` item whose `SimObject` is the block:
  - not locked **and** the block contains a `SpawnPoint` (`IsGoingToSpawningNeighbour`) → `DirectionFlag = SpawnDirection`;
  - not locked **and** purely internal (`IsReallyInternal`: no spawn, no `O_` outside track) → **toggle Left↔Right**;
  - not locked **and** an edge block → `DirectionFlag = InBoundDirection`.
- EaGT itself is a system group button (`BUTTONEAGT`, from the system `groupbuttons` resource); it can be pressed from the group-buttons window (`G` — `Main.cs:1539-1548`) and needs no panel tile.
- `IsActivePortal` requires a neighbour/portal interface (`:134358`); a spawn-containing block in a neighbour-less station still works via the spawning-neighbour branch.

#### 4.11g Example — one block at each end of a station (`LoopExample`)

Rightward topology (`LoopExample\Layout\routenetwork.txt`):

```
SPAWN_WEST_0(R) --> 100AT --> 100BT --> 203AT --> W001 -+-- S201 --> 001AT --> S101 --> W002 --> 103AT --> 200BT --> 200AT --> SPAWN_EAST_0(L)
                                                        \-- S202 --> 002AT --> S102 --------/
```

Direction tiles: `panel.xml` (2,9) is bound to `100AT`; (37,9) is bound to `200AT`. `001T`/`002T` have no `routenetwork` row, so a block cannot cross `W001`/`W002`; each station end gets its own block.

`LoopExample\Layout\automaticblocks.txt`:
```
# one automatic block at each end of the station
# id,left,right,friendly,abbr,dir,occX,occY,leftX,leftY,rightX,rightY,mode,a_number
"EWEXA",SPAWN_WEST_0,100AT,"West - Beispiel","EWEXA",LR,-1,-1,-1,-1,-1,-1,0,"100"
"EXAEO",200AT,SPAWN_EAST_0,"Beispiel - Ost","EXAEO",RL,-1,-1,-1,-1,-1,-1,0,"200"
```

- `EWEXA` → `[SPAWN_WEST_0, 100AT]` (walk `SPAWN_WEST_0 → 100AT`): `100AT` is the block's right boundary and holds the west direction tile.
- `EXAEO` → `[200AT, SPAWN_EAST_0]` (walk `200AT → SPAWN_EAST_0`): `200AT` is the block's left boundary and holds the east direction tile.
- Both blocks contain a `SpawnPoint`, so they are spawning-neighbour blocks (§4.11f): EaGT sets the direction toward the portal's `spawnDirection`. `EWEXA` starts `LR` (flag Left) beside `SPAWN_WEST_0` (`spawnDirection=Right`) and `EXAEO` starts `RL` (flag Right) beside `SPAWN_EAST_0` (`spawnDirection=Left`) — in both cases an EaGT press flips the flag toward the portal.
- Their `a_number` values (`100`/`200`) are arbitrary here; the field is only consumed where a block number is used (e.g. call-for-auth buffers).
- A larger approach block is equally valid: `"…",SPAWN_WEST_0,203AT,…` = `[SPAWN_WEST_0, 100AT, 100BT, 203AT]`.
- A single block spanning `100AT … 200AT` is impossible: the walk `203AT → W001 → LinkedTrack 001T` dead-ends.

#### 4.11h Reference — Würzburg (`WürzburgLayout\automaticblocks.txt`)

- Between two points, rightward: `"NWHNNB",353AT,846BT,"Hbf - Üst Neuberg","NWHNNB",R,-1,-1,-1,-1,-1,-1,0,""`
- Station-end block terminating at a portal: `"NRBNLO",859AT,SPAWN_LOHR_1,"Rohrbach - Lohr am Main","NRBNLO",RL,-1,-1,-1,-1,-1,-1,0,""`
- With `a_number`: `"NRTDNWH",SPAWN_ROTTENDORF_2,935AT,"Rottendorf - Hbf (Nordgleis)","NRTDNWH",LR,-1,-1,-1,-1,-1,-1,0,"934"`
- There the direction tile sits on a **boundary** track of the block: `935AT` is the right boundary of `NRTDNWH`, and `panel.xml:4463` puts the direction graphic on `935AT`.

---

### 4.12 Block signals (Selbstblock / Zentralblock)

There is no setting for a block signal's default aspect. Whether a block signal rests at proceed or at stop follows from its **block type**. The block type in turn comes from the **group IDs of its panel tile**.

#### 4.12a `classification` → prefix → flags **[confirmed]** (`:32295`, `:42640-42710`, `:72990-73016`, `:74023`)

The loader prepends a prefix built from `<classification>` to the `description` (e.g. `DEMainAutomatedPermissive` + `24117` → `DM_A_P_24117`). If the result contains `P_`, a `BlockSignal` is constructed instead of a `Signal` (`:42707`). The constructor then strips the prefixes again and sets flags. The `description` in the XML therefore carries no prefix. Parsing uses `Enum.Parse`, so an unknown value aborts loading.

| `classification` | prefix | real-world (DB) | Würzburg |
|---|---|---|---|
| `DEMain` | `DM_` | main signal without Sh aspect | 104 |
| `DEMainPermissive` | `DM_P_` | block signal | 60 |
| `DEMainAutomated` | `DM_A_` | main signal, settable by route automation | – |
| `DEMainAutomatedPermissive` | `DM_A_P_` | block signal (Sbk), settable by automation | 72 |
| `DEShunt` | `DS_` | Sperrsignal (Sh 0/Sh 1) | 237 |
| `DEShuntAutomated` | `DS_A_` | Sperrsignal, settable by automation | – |
| `DECombined` | `DC_` | Hauptsperrsignal (main + Sh 1) | 79 |
| `DECombinedPermissive` / `…AutomatedPermissive` | `DC_P_` / `DC_A_P_` | Hauptsperrsignal as block signal | – |
| `DECombinedAutomated` | `DC_A_` | Hauptsperrsignal, settable by automation | – |
| `DEShuntMain` | `DZ_` | `Classification.ShuntMain`; exact real-world meaning **[unknown]** | 5 |

The prefixes map to properties as follows:

- `DM_`/`DS_`/`DC_`/`DZ_` set `Classification`.
- `A_` sets `IsAutomated`. The flag is read by `AIDispatcher` (`:141520`, `:141954`), i.e. it lets automatic route setting work this signal.
- `P_` sets `IsAutomaticPermissive`. `<signalTypeName>` (e.g. `Sbk`) is only a label.

#### 4.12b Block type from the tile **[confirmed]** (`:190841-190898`)

The check applies to a main signal with `IsAutomaticPermissive`. Groups are read from all layers of the tile (`tile.Graphic.Groups`), or only from inside the `SIGNALA`/`SIGNALB` group when that group exists. Only prefixes are matched.

| tile groups | result |
|---|---|
| `LZBSTOP…` | `IsLZBBlockSign` (LZB block marker) |
| `MANUALLOCK…` and **no** `ROUTELOCK…` | `IsBlock60` = **Selbstblock** |
| `ROUTELOCK…` | **Zentralblock** (`IsBlock60` stays false) |
| missing `STOP` or `MANUALLOCK`, and no `PROCEED`/`LZBPROCEED` | `OutsideAreaOfResponsiblity` |

The `SIGNALB` branch has a bug: it tests `tile.SignalA.IsAutomaticPermissive` and sets `IsLZBBlockSign` on SignalA.

#### 4.12c Runtime behaviour — `BlockSignal.UpdateState` **[confirmed]** (`:137871`)

`UpdateState` runs once as soon as the block tracks have been found (`SubscribeToEvents`), and again on every occupation or cascade change.

- **Selbstblock (`IsBlock60`)**: the signal clears by itself whenever the section is free, so it effectively **rests at proceed**. It shows stop in these cases:
  - a block track is occupied or locked,
  - a level crossing is not secured,
  - a cascade runs in the opposite direction,
  - the signal is manually locked,
  - `FirstTrack.AutomaticBlock.DirectionFlag != SignalDirection`, i.e. the direction in `automaticblocks.txt` (§4.11) is against it.
- **Zentralblock**: the signal needs `CascadeDirection == SignalDirection` on its block tracks and `IsAutomaticSignalRouteLocked` (`:70146`, start track with a cascade). So it **rests at stop** until a route or cascade has been set through it. If it drops to stop without a train passing, `HasDroppedOutOfSequence` keeps it at stop.
- **Outside area of responsibility**: the signal clears without a cascade.

#### 4.12d Würzburg evidence and sprites **[confirmed]**

`signal_block_main_left.svg` and `signal_block_main_left_noRL.svg` differ **only** in the `ROUTELOCK` group ("noRL" = no route lock).

| result | sprite | signals |
|---|---|---|
| Selbstblock | `signal_block_main_left_noRL.svg` | 952, 954, 956 (`panel.xml:3720`) |
| Zentralblock | `signal_entrance_{left,right}_zs1_overlap.svg` | 933, 934 (`panel.xml:2353`), 936, 848, 898 |
| | `signal_exit_distant_right_overlap.svg` | 935 |
| | `signal_block_distant_right.svg` | 973 |
| LZB marker | `signal_LZB_*.svg` | 60 signals (815–888, 2xx, 5xx, 6xx) |
| outside | `signal_block_main_*_noindication.svg`, `hidden_straight_signal_*.svg`, `signal_neighbour_*_dark*.svg` | e.g. 24117–24125, 953, 955 |

Selbstblock tile (`panel.xml:3720-3726`):
```xml
<Layer number="2" visualPath="signals\signal_block_main_left_noRL.svg" networkPath="..\network\track_signalmain_left.n" />
<Signal Name="952" Type="Signal" Part="A" Direction="Left" Level="2" Coords="174,57" />
```

Sprites to use when building a layout:

| use case | sprite(s) |
|---|---|
| Selbstblock | `signal_block_main_{left,right}_noRL.svg` |
| Selbstblock with distant signal | `signal_block_distant_{left,right}_noRL.svg` |
| Zentralblock | `signal_block_main_{left,right}.svg` |
| Zentralblock with distant signal | `signal_block_distant_{left,right}.svg` |

#### 4.12e Distant aspects on main-signal sprites **[confirmed]** (`ConfigureSignal`, `:187400-187450`)

A main-signal tile drives its own `DISTANTSTOP`/`DISTANTCLEAR` groups from `signal.NextMainSignal`. A separate `Type="Distant"` object is therefore not required. Such objects (`tile.DistantSignalA/B`, `:190699-190711`) are only needed for standalone distant tiles.

None of the `signal_entrance_*` sprites contains distant groups. Main-signal sprites that do contain them:

| sprite | `ROUTELOCK` | `MANUALLOCK` |
|---|---|---|
| `signal_main_distant_{left,right}[_shortdistance]`, `signal_mainnormal_distant_*` | yes | yes |
| `signal_exit_distant_*`, `signal_exit_main_distant_*` | yes | yes |
| `signal_exit_distantsimple_*` (`DISTANTCLEAR` only) | yes | yes, except `_Ochs` variants |
| `signal_entry_main_{left,right}_{lockup,lockdown}_{aux,bumi}[_S59]` | **no** | yes |
| `signal_block_main_*_S59` variants (`add`, `noke`, `shunt`, …) | **no** | yes |

The `signal_entry_main_*` sprites look like entry signals with a distant signal, but they lack `ROUTELOCK`. A permissive main signal on such a tile therefore becomes a Selbstblock (§4.12b). On a non-permissive signal, `ROUTELOCK` has no bearing on the block type.

---

### 4e. Smallest working layout examples

Both examples below are **corrected**. The previous draft had two bugs that made them return `Routes: 0`:
1. `signal_main_left.svg` does not exist → replaced with `signal_exit_main_left.svg`.
2. End buttons carried the wrong `<type>` (a type-R signal was being rejected by a type-L endbutton) → endbutton types fixed in §4.2.5.

The examples are hand-checkable against the tile geometry (§4.1a) and the endbutton direction rule (§4.2.5). They have **not** yet been loaded in the game as-is; treat them as **[code only]** until run once.

> **Tile geometry reminder for the Coords below:** tile (gx,gy) spans `x ∈ [6·gx, 6·(gx+1)]`, lane at `y = 6·gy + 3`.

#### Example A — one line, one main signal, one end button

Topology: `TSPAWN_WEST ── T100AT ── S100 ── E100`. Grid 2×1, layout on row y=0.

`infrastructure.xml`
```xml
<?xml version="1.0" encoding="utf-8"?>
<Infrastructure xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">
  <SupportsNeighbourBlockProperties>true</SupportsNeighbourBlockProperties>
  <Tracks>
    <InfraTrack>
      <type>Boundary</type>
      <length>200</length>
      <maxSpeed>80</maxSpeed>
      <trackName>SPAWN_WEST_0</trackName>
      <spawnDirection>Right</spawnDirection>
      <friendlyName>SPAWN W</friendlyName>
      <wrongLine>Normal</wrongLine>
      <logicalGroup>LG001</logicalGroup>
      <AdditionalProperties />
    </InfraTrack>
    <InfraTrack>
      <type>Interior</type>
      <length>220</length>
      <maxSpeed>80</maxSpeed>
      <trackName>100AT</trackName>
      <spawnDirection>Right</spawnDirection>
      <friendlyName>100</friendlyName>
      <wrongLine>Normal</wrongLine>
      <logicalGroup>LG001</logicalGroup>
      <AdditionalProperties />
    </InfraTrack>
  </Tracks>
  <Switches />
  <Signals>
    <InfraSignal>
      <classification>DEMainAutomatedPermissive</classification>
      <type>R</type>
      <description>100</description>
      <S600ID>100</S600ID>
      <canSeeHeadedTowards>No</canSeeHeadedTowards>
      <maxSpeed>80</maxSpeed>
      <proceedDelay>0</proceedDelay>
      <revokeTime>0</revokeTime>
      <revokeROSTime>0</revokeROSTime>
      <canRevokeTimelessly>No</canRevokeTimelessly>
      <signalTypeName>Sbk</signalTypeName>
      <AdditionalProperties />
    </InfraSignal>
  </Signals>
  <Endbuttons>
    <InfraEndbutton>
      <type>R</type>          <!-- accepting direction = Right, matches S100 -->
      <name>100</name>
      <S600Name>100</S600Name>
    </InfraEndbutton>
  </Endbuttons>
  <DistantSignals />
  <Neighbours />
</Infrastructure>
```

`routenetwork.txt`
```
TSPAWN_WEST_0,DESPAWN,T100AT
T100AT,TSPAWN_WEST_0,S100
S100,T100AT,E100
E100,S100,DESPAWN
```

`platforms.xml`
```xml
<PlatformLocations>
</PlatformLocations>
```

`visibilitygroups.xml`
```xml
<?xml version="1.0" encoding="utf-8"?>
<VisibilityGroups>
  <Group name="ALL" description="ALL" defaultVisibility="2000" abbr="" />
  <Group name="GROUP_1" description="MAIN" defaultVisibility="2000" abbr="MAIN">
    <Track name="100AT" />
    <Track name="SPAWN_WEST_0" />
  </Group>
</VisibilityGroups>
```

`catenaryGroups.xml`
```xml
<?xml version="1.0" encoding="utf-8"?>
<CatenaryGroups>
  <Group name="ALL" description="ALL" length="10" colour="#7FFFD4">
    <Track name="100AT" />
    <Track name="SPAWN_WEST_0" />
  </Group>
</CatenaryGroups>
```

`commsystem.xml`
```xml
<CommSystem>
</CommSystem>
```

`simManifest.xml`
```xml
<?xml version="1.0" encoding="utf-8"?>
<SimManifest>
  <data name="StationName">Example Stn</data>
  <data name="StationABBR">EXA</data>
  <data name="DateYear">2026</data>
  <data name="DateMonth">10</data>
  <data name="DateDay">4</data>
  <data name="DateHour">12</data>
  <data name="DateMinute">0</data>
  <data name="DateSecond">0</data>
</SimManifest>
```

`panel.xml` (2 tiles, correct Coords)
```xml
<?xml version="1.0" encoding="utf-8" ?>
<Tiles width="2" height="1">
  <Tile x="0" y="0">
    <Layer number="0" visualPath="statics\empty.svg" />
    <Layer number="1" visualPath="tracks\straight.svg">
      <LayerConnection Coords="0,3;6,3" Level="0" Track="SPAWN_WEST_0" />
      <LayerConnection Coords="6,3;12,3" Level="0" Track="100AT" />
    </Layer>
  </Tile>
  <Tile x="1" y="0">
    <Layer number="0" visualPath="statics\empty.svg" />
    <Layer number="1" visualPath="tracks\straight.svg">
      <LayerConnection Coords="12,3;18,3" Level="0" Track="100AT" />
    </Layer>
    <Layer number="2" disabledIndicator="false" visualPath="signals\signal_exit_main_left.svg" />
    <Signal Name="100" Type="Signal" Part="A" Direction="Left" Level="2" Coords="12,3" />
    <Signal Name="100" Type="EndGeneral" Part="A" Direction="Left" Level="3" Coords="18,3" />
  </Tile>
</Tiles>
```

**Cross-references:**
- Panel `Track="100AT"` → `InfraTrack/trackName=100AT`.
- Panel `Signal Name="100" Type="Signal"` → `InfraSignal/description=100`.
- Panel `Signal Name="100" Type="EndGeneral"` → `InfraEndbutton/name=100`.
- Row IDs strip the prefix and resolve by name.
- **Direction check:** `S100` type `R` walks Right → reaches `E100`; `E100` type `R` → accepts Right walks → route ends. `Routes: 1`.

#### Example B — adding a switch

Topology: `T100AT` splits through `W88` into `T200AT` (normal, straight) or `T300AT` (reverse). `E200` / `E300` terminate the branches.

**Additions to infrastructure.xml:**
```xml
<Switches>
  <InfraSwitch>
    <speedNormal>60</speedNormal>
    <speedReverse>25</speedReverse>
    <lengthNormal>40</lengthNormal>
    <lengthReverse>40</lengthReverse>
    <description>88</description>
    <logicalGroup>LG001</logicalGroup>
    <priorityNormal>10</priorityNormal>
    <priorityReverse>0</priorityReverse>
    <S600ID>88</S600ID>
    <AdditionalProperties />
  </InfraSwitch>
</Switches>
```
```xml
<InfraTrack>
  <type>Interior</type>
  <length>180</length>
  <maxSpeed>80</maxSpeed>
  <trackName>200AT</trackName>
  <spawnDirection>Right</spawnDirection>
  <friendlyName>200</friendlyName>
  <wrongLine>Normal</wrongLine>
  <logicalGroup>LG001</logicalGroup>
  <AdditionalProperties />
</InfraTrack>
<InfraTrack>
  <type>Interior</type>
  <length>180</length>
  <maxSpeed>80</maxSpeed>
  <trackName>300AT</trackName>
  <spawnDirection>Right</spawnDirection>
  <friendlyName>300</friendlyName>
  <wrongLine>Normal</wrongLine>
  <logicalGroup>LG001</logicalGroup>
  <AdditionalProperties />
</InfraTrack>
```
```xml
<InfraSignal>
  <classification>DEMainAutomatedPermissive</classification>
  <type>R</type>
  <description>200</description>
  <S600ID>200</S600ID>
  <canSeeHeadedTowards>No</canSeeHeadedTowards>
  <maxSpeed>80</maxSpeed>
  <proceedDelay>0</proceedDelay>
  <revokeTime>0</revokeTime>
  <revokeROSTime>0</revokeROSTime>
  <canRevokeTimelessly>No</canRevokeTimelessly>
  <signalTypeName>Sbk</signalTypeName>
  <AdditionalProperties />
</InfraSignal>
<InfraSignal>
  <classification>DEMainAutomatedPermissive</classification>
  <type>R</type>
  <description>300</description>
  <S600ID>300</S600ID>
  <canSeeHeadedTowards>No</canSeeHeadedTowards>
  <maxSpeed>80</maxSpeed>
  <proceedDelay>0</proceedDelay>
  <revokeTime>0</revokeTime>
  <revokeROSTime>0</revokeROSTime>
  <canRevokeTimelessly>No</canRevokeTimelessly>
  <signalTypeName>Sbk</signalTypeName>
  <AdditionalProperties />
</InfraSignal>
```
```xml
<InfraEndbutton>
  <type>R</type>
  <name>200</name>
  <S600Name>200</S600Name>
</InfraEndbutton>
<InfraEndbutton>
  <type>R</type>
  <name>300</name>
  <S600Name>300</S600Name>
</InfraEndbutton>
```

**Additions to routenetwork.txt:**
```
W88,T100AT,T200AT,T100AT,T300AT
T200AT,W88,S200
T300AT,W88,S300
S200,T200AT,E200
S300,T300AT,E300
E200,S200,DESPAWN
E300,S300,DESPAWN
T100AT,TSPAWN_WEST_0,W88
```

**Add `<Track name=…>` for `200AT` and `300AT` to both `visibilitygroups.xml` and `catenaryGroups.xml`** — every panel-drawn track must be listed in a visibility group (see §4e box below).

**Add `<Signal>` entries for `200`/`300`** in panel.xml (same pattern as `100`).

**Switch row reading:** in Normal, W88's left bearer is `T100AT` and right bearer is `T200AT`; in Reverse, left is `T100AT` and right is `T300AT`. The left column repeats `T100AT` — stem side.

> **Mandatory invariant.** Every track that appears as `Track=…` in any panel `LayerConnection` MUST be listed in a `visibilitygroups.xml` `<Group>`. `LoadAndLinkGroups` wires `track.LocationGroup` only from those `<Track name>` entries, and `Track.RouteShouldBeShown` dereferences `LocationGroup` without a null check. Missing → `NullReferenceException` during `TileGridFactory.LoadTileData`. A `<Group name>` mismatch silently skips the attachment and yields the same NRE.

---

## 5. Dependency map and runtime semantics

### 5.1 File → file references

Unchanged from the previous draft (mermaid diagram). Rerender as-is.

### 5.2 Dangling references

Unchanged from the previous draft.

### 5.3 Runtime semantics

Per file, as in the previous draft, except:

- **`routenetwork.txt` wiring.** The previous draft attributed `track.NextTrackLeft/Right` wiring to `LoadAutomaticBlocks` (`:44044-44052`). `LoadAutomaticBlocks` reads a CSV of automatic block sections (§4.11); it does not walk the network. The correct attribution is `RouteList.GetNextTrack` at route setup. Marked **[code only]** here; verify before relying on it.

- **`infrastructure.xml` → `Sim`** and the rest as before.

### 5.4 Invariants

As in the previous draft, with the additional panel-drawn-track-in-visibility-group invariant already noted in §4e.

---

## 6. Minimal viable layout

Same table as previous draft. Corrections:

- `commsystem` → **required** (moved out of the "required?" open column; see §3).
- `<CommSystem/>` shipped by Würzburg → the minimal key set must include it.

No embedded fallback exists for: `panel`, `infrastructure`, `platforms`, `routenetwork` (empty-parse only), `visibilitygroups`, `catenaryGroups`, `commssystem`, `simManifest` station keys, or any SVG/`data` asset.

---

## 6b. Generation guide

Unchanged from the previous draft except item 3 of §6b.2 (the switch-row validation) should also verify the row-mirrors-geometry rule from §4.4a — the stem side must repeat.

---

## 7. Delivery mechanism

Unchanged from the previous draft. `NWH_data.dll` is not strong-named; there is no hash/size check. Re-zip with password `xJCGSPfQprwFB57` (traditional ZipCrypto), embed into `NWH_data.resources`, rebuild. Keys omitted fall back to embedded values per key.

---

## 8. Validation checklist

Unchanged from the previous draft, plus:

7. **Direction check on every signal/endbutton pair** — the endbutton's `<type>` must accept the walking direction of the start signal's `<type>`. Right-typed signals need right-typed endbuttons. This was the root cause of the initial `Routes: 0`.

8. **Extension hygiene** — `Extension=` only on `LayerConnection`s that are physically part of a switch's base/normal/reverse branch. Emitting it on long plain-track spans causes the entire track to highlight along with that switch state (the bug fixed in `changes.txt`).

9. **Tile-name verification** — every `visualPath` basename must be checked against `LayoutMaker/src/assets/tiles/`. In particular, `signal_main_left.svg` does **not** exist.

---

## 9. Open questions

As in the previous draft, with these changes:

- **Closed:** `commsystem` null-guard — `CommSystem.LoadChannels` throws when the key is missing. Treat as required.
- **Added:** whether `track.NextTrackLeft/Right` really is populated by `RouteList.GetNextTrack` at setup (§5.3). `LoadAutomaticBlocks` is a mislabel but the correct site has not been verified in this revision.
- **Added:** whether the correct behaviour of Example A/B is what §4.2.5 predicts — run once to confirm.

---

## 11. Round-trip verification

Unchanged from the previous draft.

---

## 13. Editor implications

As in the previous draft, with the following edits:

- Item 7 ("Key-aware `GetString` editor"): `commsystem` is now in the required set.
- Item 10 ("Contradiction found for the doc"): the contradiction stands — `networkPath` is inert. The Example A/B `networkPath` usage is now purely a cosmetic convention, not a functional requirement.
- **New item 11:** enforce §4.2.5's endbutton direction rule and §4.1b's `Extension` hygiene in the export validator.
