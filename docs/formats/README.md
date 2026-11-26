# File formats

Notes on what the game reads from a layout, collected while building the editor. They describe the
Würzburg engine (3.x); other games of the same generation behave the same as far as known.

| Document | Contents |
|---|---|
| [LayoutDocumentation.md](LayoutDocumentation.md) | Reference for every file in a layout (`panel.xml`, `infrastructure.xml`, `routenetwork.txt`, …) |
| [LAYOUT_GENERATION.md](LAYOUT_GENERATION.md) | How the editor generates a working layout from panel and graph |
| [ROUTE_RULES.md](ROUTE_RULES.md) | How the game builds routes and overlaps from the route network |
| [TimetableDocumentation.md](TimetableDocumentation.md) | Timetable format (`trains/data.xml` and the catalog files) |

Status tags such as **[confirmed]** and **[code only]** say how well a statement is backed. References like
`Main.cs:8164` point into the game's code and are given for orientation only; that code is not part of
this repository. Examples that mention `LoopExample/` refer to a small test layout that is not included.
