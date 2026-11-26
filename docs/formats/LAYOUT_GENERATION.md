# Generating a working Layout

> **Audience.** Whoever builds the *exporter* of `LayoutMaker/` (or any other editor).
> **Goal.** Turn what the user draws/edit into a layout folder that loads, routes, and
> behaves exactly like `LoopExample/Layout/` does today.
> **Status.** Every rule here is taken from the decompiled engine or from the working
> `LoopExample/Layout/` tree. Section pointers (§x.y) refer to `LayoutDocumentation.md`
> unless stated otherwise; route semantics are in `ROUTE_RULES.md`.

`LoopExample` is the reference target: a two-portal station with two tracks, two
crossovers, four main signals, two end buttons, one automatic block at each end, and a
live EaGT (`direction_small_left_Sp600`) on each side. It is the smallest layout that
exercises **every** file the generator must emit — that is why it is the acceptance test.

---

## 1. Two kinds of data

An editor has to keep two things apart and then serialise both:

| Kind | Where it lives | Serialised to |
|---|---|---|
| **Picture** — what the user sees and paints | canvas, tiles, sprite layers, colours, text | `panel.xml` |
| **Model** — the railway behind the picture | tracks, switches, signals, end buttons, portals, blocks | `infrastructure.xml`, `routenetwork.txt`, `automaticblocks.txt`, group files |

The picture is **not** the model. One rail span on screen is a `<LayerConnection>` that
names a *track*; a switch drawing names a *switch* and three *branches*. The model is the
source of truth for routes, and the picture merely annotates it. A generator that only
copies tiles will produce a layout that renders but cannot route.

```
        ┌──────────── editor state ────────────┐
        │  Canvas (grid)   RailwayGraph (tracks │
        │   + Tile.layers   switches signals     │
        │                   endbuttons portals   │
        │                   blocks)              │
        └───────┬───────────────────┬───────────┘
                │                   │
          panel.xml          ┌──────┴───────────────────────────────┐
                             │ infrastructure.xml                   │
                             │ routenetwork.txt                     │
                             │ automaticblocks.txt                  │
                             │ visibilitygroups.xml catenaryGroups  │
                             └──────────────────────────────────────┘
              + boilerplate: commsystem, crossings, platforms,
                simManifest, simUIOptions, buttondata, znp801_logical
```

---

## 2. Target data model (what the editor must hold)

### 2.1 Canvas

- `width`, `height` in **tiles**.
- `tiles[y][x]`, each a stack of **layers** (draw order = array order → `number`).
- A layer is `{ sprite, colorcode?, trackDescription?, connection? }`.

### 2.2 Graph

Mirror of `infrastructure.xml` (§4.2) — the editor needs these fields even if, for now,
only the exporter consumes them:

| Entity | Fields the exporter needs |
|---|---|
| Track | `name`, `type` (`Boundary` / `Interior` / `SpawnPoint`), `length`, `maxSpeed`, `friendlyName`, `wrongLine`, `logicalGroup`, `linksToSwitches?`, `spawnDirection?` |
| Switch | `description`, `speedNormal/Reverse`, `lengthNormal/Reverse`, `logicalGroup`, `priorityNormal/Reverse`, `S600ID?` |
| Signal | `classification`, `type` (`R`/`L`), `description`, `S600ID`, `maxSpeed`, `signalTypeName` |
| End button | `type` (`R`/`L`), `name`, `S600Name` |
| Portal/Neighbour | `name`, list of boundary track names + their `Block*` flags |
| Block | `id`, `leftTrack`, `rightTrack`, `friendlyName`, `abbr`, `direction`, `mode`, optional `a_number` |

### 2.3 Connections (the link between picture and model)

The current `LayoutMaker` `LayerConnection` type is the right shape but is **incomplete**.
The exporter needs every attribute the engine reads (§4.1b):

```ts
type LayerConnection = {
  coords: { x: number; y: number }[];  // 2 points, absolute 6-per-tile units
  level: number;
  track: string;                       // model Track.name  (required for rails)
  switch?: string;                     // model Switch.description
  branch?: "base" | "normal" | "reverse";
  branchFlip?: boolean;
  extension?: { id: string; branch: string };  // MISSING TODAY — required for switch stub spans
};
```

> `Extension="id;branch"` is the single most commonly forgotten attribute. It makes a
> *neighbouring* tile's rail span follow a switch branch for colour/locking. Emit it on
> the spans that are physically on that branch; never on plain through-tracks.
> See §4.1b: misapplying it to plain through-tracks makes a whole track lock/highlight
> when only the immediate branch should.

### 2.4 Sprite identities

A layer's `sprite` is a **basename** (`straight`, `switch_left_up60M`,
`direction_small_left_Sp600`, …). The engine resolves `visualPath` by basename only
(§4.1d), so the folder in `visualPath` is cosmetic — but keep subfolders for realism:

| Subfolder | Sprite examples |
|---|---|
| `statics\` | `empty`, `arrow_both`, `track_description_bottom` |
| `tracks\` | `straight`, `right_down60` |
| `switches60\` | `switch_left_up60M`, `switch_right_up60M` |
| `signals\` | `signal_entrance_right`, `signal_exit_main_left`, `signal_end_left_bottom`, `direction_small_left_Sp600` |
| `special\` | `fluem3` (S600 light) |

The authoritative basename list is `LayoutMaker/src/icons.ts`; the SVG files themselves
live in `LayoutMaker/src/assets/tiles/`. **Validate every emitted basename against the
library before export** — a missing basename throws during `LoadTileData` (§4.1b).

---

## 3. Generation pipeline

Run the steps in order. Each step lists only the rules that are easy to get wrong.

### Step 1 — `panel.xml` from the canvas

1. Emit `<?xml version='1.0' encoding='utf-8' ?>` and
   `<Tiles width="W" height="H">`.
2. For **every** cell emit `<Tile x="gx" y="gy">` (including empties) with layer 0
   `statics\empty.svg`, then the user's layers with `number="1,2,…"` in draw order.
3. Coordinates are absolute, **6 units per tile** (§4.1a):
   - horizontal rail at cell `(gx,gy)`: `Coords="6gx,6gy+3;6(gx+1),6gy+3"`.
   - a junction cell has three spans: `base` (left cell edge → junction),
     `normal` (junction → right edge), `reverse` (junction → an edge midpoint,
     `6gx+3,6gy` for an up-branch). Give them `Switch=` + `Branch=` and the same
     `Track=` as the switch stub.
   - a lane change between rows is a diagonal tile (`right_down60`-family).
4. For every signal/end button the model wants on the panel emit
   `<Signal Name=… Type=… Part="A|B" Direction=… Level="2" Coords="…"/>` **on the same
   tile as its SVG**. `Type` is `Signal` for main signals and `EndGeneral` (or
   `EndMain`/`EndShunt`/`EndRepeater`) for end buttons (§4.1b).
5. Referential checks before writing:
   - every `Track=` exists in the graph;
   - every `Switch=` exists and has `Branch` set;
   - every `<Signal Name>` exists in `infrastructure.xml` with a matching `type`
     (end buttons and signals share namespaces carefully, §4.2.4/§4.2.5);
   - every `sprite` basename exists.

### Step 2 — `infrastructure.xml` from the graph

Root `<Infrastructure>`, then `SupportsNeighbourBlockProperties` (LoopExample: `true`),
`Tracks`, `Switches`, `Signals`, `Endbuttons`, `DistantSignals`, `Neighbours`.

Per-track rules:

- `Tracks` order is free; names are unique and used everywhere else.
- `type`:
  - `Boundary` — ordinary station track referenced by routes/panel;
  - `Interior` — a switch stub, must carry `<linksToSwitches>NNN</linksToSwitches>`
    matching a switch `description`;
  - `SpawnPoint` — a portal, must carry `<spawnDirection>Left|Right</spawnDirection>`
    (the direction a train *leaves* the portal).
- Every track carries `length`, `maxSpeed`, `friendlyName`, `wrongLine`,
  `logicalGroup` for completeness. LoopExample uses one group `LG001`.
- A track drawn on the panel **must** be referenced from a `visibilitygroups.xml`
  `<Group>` (see Step 4) or loading NREs.

Per-switch: `description` is the key used by `routenetwork` `W` rows and by panel
`Switch=`. Set `S600ID` if the S600 panel skin is used.

Per-signal: `type` is the **physical** direction of travel the signal governs (`R` = the
signal faces trains moving right/along +x, `L` = …left); the panel `Direction` attribute
is only a hint (§4.1b, §4.2.4). Use `classification` `DEMain` for home signals and
`signalTypeName` `Esig`/`Asig`/`Sbk` as appropriate.

Per-endbutton: `type` must be the opposite side that lets the intended route terminate.
Mixing them up gives `Routes: 0` (see `ROUTE_RULES.md` §5 and the `§4e` note).

### Step 3 — `routenetwork.txt` from the graph

One row per node, all in the run-loop of `LoadAutomaticBlocks`/route setup. Shapes
(§4.4):

| Row | Fields | Rule |
|---|---|---|
| `T<name>` | `ID,NeL,NeR` | track; neighbours are signal/switch/track/despawn |
| `S<name>` | `ID,NeL,NeR` | signal |
| `E<name>` | `ID,NeL,NeR` | end button |
| `W<name>` | `ID,NeLN,NeRN,NeLR,NeRR` | switch: normal-left, normal-right, reverse-left, reverse-right |

Rules the generator must enforce:

- **Every** track gets a `T` row; interior/stub tracks intentionally get **no** row
  (LoopExample: `001T`/`002T` have none — that is what stops an automatic block from
  crossing the crossover).
- Signals/end buttons on a track are inserted **between** its two track neighbours:
  `T100AT,TSPAWN_WEST_0,S100`, `S100,T100AT,T100BT`, `T100BT,S100,E203`, ….
- `W` normal/reverse neighbours must refer to real nodes; a wrong field count or a
  self-reference throws.
- Derive this file by a graph walk, not by hand: start at each `SpawnPoint`, walk
  left↔right through `Boundary` tracks, inserting signals/end buttons, and split at
  switches using the switch's `LinkedTrack` on the branch.

### Step 4 — `visibilitygroups.xml` and `catenaryGroups.xml`

Compute the set of **all** track names that appear in any panel `LayerConnection`
(plus the portal tracks). For each group:

- `visibilitygroups.xml` — `<Group name=… description=… defaultVisibility=… abbr=…>`
  then one `<Track name="…"/>` per track. Emit an `ALL` group plus at least one group
  that contains every drawn track.
- `catenaryGroups.xml` — same track list with `length` and `colour`.

> **Mandatory invariant.** A panel-drawn track missing from a visibility group
> dereferences a null `LocationGroup` and throws during `LoadTileData` (§4e box,
> `LayoutDocumentation` §4.1d). This is the most common "layout won't load" failure.

### Step 5 — blocks and direction tiles

Blocks are what make EaGT work. Full format and semantics: `LayoutDocumentation.md` §4.11.

Exporter rules:

1. Emit one block per station end (or per section):
   `id,leftTrack,rightTrack,friendlyName,abbr,direction,occX,occY,leftX,leftY,rightX,rightY,mode,a_number`.
2. `leftTrack`/`rightTrack` are **track names** (no `T` prefix). The walk starts at
   `left` and includes `right`; the two names must be connected by the network walk
   (`GetNextTrack`, max 50 hops, ≤5 non-track nodes per hop).
3. **A block must not cross a switch whose stub track has no `routenetwork` row.**
   Split at such crossovers. (LoopExample: `001T`/`002T` force two blocks.)
4. Put a `signals\direction_small_left_Sp600` (or `..._right`) layer on a track that is
   **inside** a block and give that tile a `LayerConnection Track=` naming it. Only then
   does `ConfigureTrackMisc` turn `BUTTONDIRECTION` into a live EaGT button (§4.11f).
   LoopExample puts them on the block boundary tracks `100AT` (2,9) and `200AT` (37,9).
5. Directions: a spawn-containing block gets its flag flipped toward the portal by EaGT,
   so start it opposite the spawn direction (`LR` beside a `Right` spawn, `RL` beside a
   `Left` spawn). A purely internal block toggles Left↔Right.
6. No spaces after commas — the parser only strips quotes, not whitespace, and a stray
   space breaks the track lookup / direction `switch` (§4.11a).

### Step 6 — boilerplate files

Always emit, even if empty:

| File (name → key) | Content rule |
|---|---|
| `commsystem.xml` | **Required.** At minimum `<CommSystem>`. |
| `crossings.xml` | May be a zero-byte file (Würzburg does this). |
| `platforms.xml` | Empty root `<PlatformLocations>` is fine. |
| `simManifest.xml` | Required keys `StationName`, `StationABBR`; supply `DateYear`… so `Date*` code is not `null`; `SYSTEMNAME` selects the panel skin (`SPDRS60`). |
| `simUIOptions.txt` | One feature per line (LoopExample: `ZNP801`, `ControlMonitor`, `ControlMonitorSpaceBar`). |
| `buttondata.txt` | Button-row matrix `row,col,"CODE","label",COLOR` (rows `A`–`E`). Include the neighbour-dispatch rows the `znp801_logical` buttons use. |
| `znp801_logical.xml` | Optional ZNP801 button list; `BUTTONSTATION*` items with `spawn=`/`neighbour=` make portal call buttons work. |

### Step 7 — pack

```
dotnet run --project LayoutPack.csproj -c Release <layoutDir> <pristine NWH_data.dll> "<output NWH_data.dll>"
```

- Zip password `xJCGSPfQprwFB57`.
- Key = `Path.GetFileNameWithoutExtension(name).Replace(' ','_')`; case-sensitive; first
  wins. Keep the folder flat (subfolders are ignored).
- `RequiredKeys` is a warning list, not an error: `infrastructure, panel, platforms,
  routenetwork, visibilitygroups, catenaryGroups, commsystem, simManifest`.

---

## 4. Worked example — `LoopExample/Layout/`

Every file below is the real, working content. Use it as the golden output of the
generator.

```
LoopExample/Layout/
  infrastructure.xml      # 2 portals, 8 boundary + 2 stub tracks, 2 switches,
                          # 6 main signals, 2 end buttons, 2 neighbours
  routenetwork.txt        # 20 rows: 10 T, 4 S, 2 W, 4 E(+DESPAWN), 2 portals
  panel.xml               # 40×20 grid, rails 6 units/tile
  visibilitygroups.xml    # ALL + MAIN group listing all 12 tracks
  catenaryGroups.xml      # ALL group, same 12 tracks
  automaticblocks.txt     # 2 blocks, one per station end
  commsystem.xml          # <CommSystem>
  crossings.xml           # empty
  platforms.xml           # empty root
  simManifest.xml         # Station "Beispiel"/EXA, date keys
  simUIOptions.txt        # ZNP801 / ControlMonitor*
  buttondata.txt          # 5×16 button matrix
  znp801_logical.xml      # ZNP801 buttons incl. WEST/EAST station buttons
```

### 4.1 Topology (what the graph walk produces)

```
SPAWN_WEST_0(R) - 100AT - 100BT - 203AT - W001 -+-- S201 - 001AT - S101 - W002 - 103AT - 200BT - 200AT - SPAWN_EAST_0(L)
                                                \-- S202 - 002AT - S102 --------/
```

- Two trains'-worth of station between `W001` and `W002`; `001AT`/`002AT` are the two
  platform tracks.
- `W001`/`W002` are asymmetric crossovers (`switch_left_up60M` / `switch_right_up60M`)
  whose stubs `001T`/`002T` have **no** `routenetwork` row.
- Portals `SPAWN_WEST_0` (`spawnDirection=Right`) and `SPAWN_EAST_0`
  (`spawnDirection=Left`); the neighbour properties on each portal request
  call-for-authorization.

### 4.2 How each file maps back to the picture

| Editor action | Emitted |
|---|---|
| Paint `tracks\straight` on cells (1,9)…(9,9) | `<LayerConnection Track="100AT|100BT|203AT" Coords="…,57;…,57">` |
| Draw signal at (4,9) | `<Layer visualPath="signals\signal_entrance_right.svg">` + `<Signal Name="100" Type="Signal" Direction="Right">` |
| Draw end button at (6,9) | `signal_end_right_bottom.svg` + `<Signal Name="203" Type="EndGeneral" Direction="Left">` |
| Draw switch at (10,9) | `switch_left_up60M.svg` + three `LayerConnection`s with `Switch="001"` `Branch=base/normal/reverse`, `Track="001T"` |
| Continue branch onto (11,9) | `straight.svg` + `LayerConnection Track="001T" Extension="001;normal"` |
| Paint direction tile at (2,9)/(37,9) | `direction_small_left_Sp600.svg` bound to `100AT`/`200AT` |
| Define block west/east | `automaticblocks.txt` rows `EWEXA`/`EXAEO` |
| Define portals | `SpawnPoint` tracks + `<Neighbours>` + `znp801_logical` station buttons |

### 4.3 `automaticblocks.txt` (the part that is easiest to get wrong)

```
"EWEXA",SPAWN_WEST_0,100AT,"West - Beispiel","EWEXA",LR,-1,-1,-1,-1,-1,-1,0,"100"
"EXAEO",200AT,SPAWN_EAST_0,"Beispiel - Ost","EXAEO",RL,-1,-1,-1,-1,-1,-1,0,"200"
```

- `EWEXA` walks `[SPAWN_WEST_0, 100AT]`, contains the west direction tile's track
  `100AT`, and holds a spawn → EaGT flips its flag toward the portal.
- `EXAEO` walks `[200AT, SPAWN_EAST_0]`, contains `200AT`.
- The two middle tracks `001AT/002AT` and the crossovers are **not** in a block because
  the walk cannot cross `W001`/`W002` (stub has no network row). That is intentional.

---

## 5. Validation checklist (run before packing)

Structural:
- [ ] Every `visualPath` basename exists in the sprite library.
- [ ] Every `LayerConnection Track=` names a track in `infrastructure.xml`.
- [ ] Every panel-drawn track is listed in a `visibilitygroups.xml` group.
- [ ] Every `Switch=`/`Branch=` pair names a real switch; every switch stub track has
  `linksToSwitches` and a matching panel/base span.
- [ ] Every `<Signal Name>` matches an `InfraSignal`/`InfraEndbutton`, with the correct
  `Type`.

Network:
- [ ] Every track has a `T` row; every signal an `S` row; every end button an `E` row.
- [ ] Every `W` row has 5 fields and no self-references.
- [ ] Each portal track's outer neighbour is `DESPAWN`.
- [ ] `routenetwork` rows contain no stray whitespace (values are matched verbatim).

Blocks:
- [ ] Every block's `left`/`right` are connected by the 50-hop walk.
- [ ] No block crosses a switch with an un-routed stub.
- [ ] Every direction tile's track is inside a block.
- [ ] `automaticblocks.txt` has no spaces after commas.

Boilerplate:
- [ ] `commsystem.xml` exists; `crossings.xml` exists (may be empty).
- [ ] `simManifest.xml` has `StationName`, `StationABBR`, and date keys.
- [ ] Folder is flat; no `.bak` files shadow keys; no duplicate basenames.

Behavioural (needs a game run):
- [ ] A route from each main signal to each end button lights up and locks.
- [ ] Each direction tile shows one lit arrow and responds to EaGT (`G` window).
- [ ] Spawning a train from each portal drives it through to the far portal.

---

## 6. Editor implementation checklist

Concrete deltas to make `LayoutMaker/` a layout *generator* rather than a tile painter:

1. **Extend `LayerConnection`** with `branchFlip` and `extension` (`id;branch`) and
   expose them in `Inspector.tsx`.
2. **Add a graph editor / import** for tracks, switches, signals, end buttons, portals and
   blocks (the model in §2.2). At minimum allow importing an existing
   `infrastructure.xml`.
3. **Derive, don't duplicate.** Compute `routenetwork`, the group files and
   `automaticblocks` from the graph + panel connections; never hand-maintain them.
4. **Sprite basename validation** against `icons.ts` on every layer change/export.
5. **Exporters** for the 13 files in §4; then invoke the packer (Step 7).
6. **Run the §5 checklist** as a pre-export gate and refuse to export on structural
   failures (they are guaranteed crashes in-engine).

---

### See also

- `LayoutDocumentation.md` — per-file schemas (§4.1 panel, §4.2 infrastructure,
  §4.4 routenetwork, §4.11 automatic blocks) and the load/fallback model.
- `ROUTE_RULES.md` — how routes are found, `type` semantics, signal↔endbutton rules.
- `Notes.md` — pack command and zip password.
