import {
  analyzeLayout,
  cutEdge,
  key,
  tileKind,
  type Branch,
} from "../graph/graph";
import { buildSegmentMap } from "../files/locations";
import { tileSlots } from "../infra/slots";
import {
  canBindTrack,
  mustBindTrack,
  spriteGeometry,
  spriteInfo,
} from "../infra/spriteInfo";
import { sbetLights, sbetSlotCount } from "../infra/steering";
import { boundTrackName } from "../editing/utils";
import {
  DEFAULT_NEIGHBOUR_PROPS,
  NEIGHBOUR_PROP_FIELDS,
  type Infra,
  type Panel,
  type Tile,
} from "../../types";

type Connection = {
  track: string;
  switch?: string;
  branch?: "base" | "normal" | "reverse";
  extension?: { id: string; branch: string };
};

function connectionsFor(
  tile: Tile,
  infra: Infra,
  names: string[],
  segmentAt: Map<string, number>,
  stubOwner: Map<string, { switchName: string; branch: Branch }>,
  x: number,
  y: number,
): Connection[] {
  const kind = tileKind(tile, infra);

  if (kind === "track" || kind === "spawn") {
    const i = segmentAt.get(key(x, y));
    return i === undefined ? [] : [{ track: names[i] }];
  }

  if (kind === "stub") {
    const track = infra.tracks[tile.infra.track!].name; // always "<switch>T", see section 4
    const swRef = (tile.infra.entities ?? []).find((r) => r.kind === "switch");

    if (swRef) {
      const switchName = infra.switches[swRef.key]?.name;
      return (["base", "normal", "reverse"] as const).map((branch) => ({
        track,
        switch: switchName,
        branch,
      }));
    }
    const owner = stubOwner.get(key(x, y));
    return owner
      ? [{ track, extension: { id: owner.switchName, branch: owner.branch } }]
      : []; // stub tile no arm reaches: should become a reported problem
  }
  return [];
}

export function exportXML(
  panel: Panel,
  infra: Infra,
  neighbours: string[] = [],
): {
  panelXML: string;
  infraXML: string;
  visibilityXML: string;
  catenaryXML: string;
  problems: string[];
  warnings: string[];
} {
  const { segments, names, segmentAt, stubOwner } = analyzeLayout(panel, infra);
  const problems: string[] = [];
  const warnings: string[] = [];
  const panelDoc = document.implementation.createDocument(null, "Tiles");
  const panelRoot = panelDoc.documentElement;
  const infraDoc = document.implementation.createDocument(
    null,
    "Infrastructure",
  );
  const infraRoot = infraDoc.documentElement;

  const setAttrs = (el: Element, attrs: Record<string, string | undefined>) => {
    Object.entries(attrs).forEach(([key, value]) => {
      if (value !== undefined && value !== "") {
        el.setAttribute(key, value);
      }
    });
  };
  const appendElement = (
    parent: Element,
    tagName: string,
    attrs?: Record<string, string | undefined>,
    text?: string,
  ): Element => {
    const el = parent.ownerDocument.createElement(tagName);

    if (attrs) setAttrs(el, attrs);
    if (text !== undefined) {
      el.textContent = text;
    }

    parent.appendChild(el);
    return el;
  };

  setAttrs(panelRoot, {
    width: String(panel.width),
    height: String(panel.height),
  });
  const drawnTracks = new Set<string>();
  const makeConnectionEl = (c: Connection) => {
    const el = panelDoc.createElement("LayerConnection");
    setAttrs(el, {
      Coords: "0,0;0,0",
      Level: "0",
      Track: c.track,
      Extension: c.extension
        ? `${c.extension.id};${c.extension.branch}`
        : undefined,
      Switch: c.switch,
      Branch: c.branch,
    });
    return el;
  };
  const distantAt = new Map<string, { x: number; y: number; track: string }>();
  const signalTrackKey = new Map<string, string>();
  /** Exported track name at a tile: segment name, or the stub's own name. */
  const trackNameAt = (
    tile: Tile,
    x: number,
    y: number,
  ): string | undefined => {
    const i = segmentAt.get(key(x, y));
    if (i !== undefined) return names[i];
    const trackKey = tile.infra.track; // stub tiles are not part of any segment
    return trackKey ? infra.tracks[trackKey]?.name : undefined;
  };
  panel.tiles.forEach((row, y) => {
    row.forEach((tile, x) => {
      const tileEl = panelDoc.createElement("Tile");
      setAttrs(tileEl, { x: String(x), y: String(y) });
      const sbet = sbetLights(tile, infra, problems, `tile ${x}, ${y}`);
      if (sbet !== undefined)
        setAttrs(tileEl, { SBETLights: sbet, isFloating: "true" });
      const railLayerI = tile.layers.findIndex(
        (l) => spriteGeometry(l.sprite) !== null,
      );
      const swLayerI = tile.layers.findIndex(
        (l) => spriteGeometry(l.sprite)?.switch !== undefined,
      );
      const connLayerI = swLayerI !== -1 ? swLayerI : railLayerI;
      tile.layers.forEach((layer, number) => {
        const layerEl = panelDoc.createElement("Layer");
        if (mustBindTrack(layer.sprite) && !layer.visualTrackBind)
          warnings.push(
            `Layer ${layer.sprite} at (${x},${y}) has no link to track. This can lead to undefined behaviour`,
          );

        setAttrs(layerEl, {
          number: String(number),
          visualPath: `${layer.sprite}.svg`,
          trackDescription: layer.trackDescription,
          multicolor: layer.colorcode,
          disabledIndicator: spriteInfo(layer.sprite).some(
            (i) => i.role === "signal" || i.role === "combined",
          )
            ? "false"
            : undefined,
        });
        if (number === connLayerI) {
          for (const c of connectionsFor(
            tile,
            infra,
            names,
            segmentAt,
            stubOwner,
            x,
            y,
          )) {
            drawnTracks.add(c.track);
            layerEl.appendChild(makeConnectionEl(c));
          }
        }
        if (canBindTrack(layer.sprite) && layer.visualTrackBind) {
          const boundTrack = boundTrackName(
            layer.visualTrackBind,
            x,
            y,
            infra,
            buildSegmentMap(panel, infra),
          );
          if (boundTrack) {
            const c: Connection = { track: boundTrack };
            layerEl.appendChild(makeConnectionEl(c));
          } else {
            problems.push(`Failed to retrieve track segment when connecting ${layer.sprite} at (${x},${y})`)
          }
        }
        tileEl.appendChild(layerEl);
      });
      // Parse infrastructure for signals and switches.
      const parts: Record<string, number> = {};
      for (const slot of tileSlots(tile)) {
        const ref = slot.ref;
        if (!ref || ref.kind === "switch") continue;

        const side = slot.info.side; // "L" | "R" | null
        const bothPart = side === "L" ? "A" : "B";
        const bothDir = side === "L" ? "Left" : "Right";
        const bothX = side === "L" ? 6 * x + 1 : 6 * x + 5;

        if (ref.kind === "distant") {
          const d = infra.distantSignals?.[ref.key];
          if (!d) continue;
          const track = trackNameAt(tile, x, y);
          if (!track) {
            problems.push(
              `Distant signal ${d.name} (tile ${x}, ${y}) is on a tile without a track; skipped.`,
            );
            continue;
          }
          const type = d.isRepeater ? "Repeater" : "Distant";
          let part: string, direction: string, cx: number;
          if (slot.both) {
            part = bothPart;
            direction = bothDir;
            cx = bothX;
          } else {
            const n = (parts[type] = (parts[type] ?? -1) + 1);
            part = n === 0 ? "A" : "B";
            direction = d.type === "L" ? "Left" : "Right";
            cx = 6 * x + 3;
          }
          distantAt.set(ref.key, { x, y, track });
          const el = panelDoc.createElement("Signal");
          setAttrs(el, {
            Name: d.name,
            Type: type,
            Part: part,
            Direction: direction,
            Level: "2",
            Coords: `${cx},${6 * y + 3}`,
          });
          tileEl.appendChild(el);
          continue;
        }

        if (ref.kind === "signal" && !signalTrackKey.has(ref.key)) {
          const segIdx = segmentAt.get(key(x, y));
          const tKey =
            segIdx !== undefined ? segments[segIdx].trackKey : tile.infra.track;
          if (tKey) signalTrackKey.set(ref.key, tKey);
        }

        const edge = cutEdge(ref, infra);
        if (!edge) continue;
        const ent =
          ref.kind === "signal"
            ? infra.signals[ref.key]
            : infra.endbuttons[ref.key];
        if (!ent) continue;
        const el = panelDoc.createElement("Signal");
        setAttrs(el, {
          Name: ent.name,
          Type: ref.kind === "signal" ? "Signal" : "EndGeneral",
          Part: slot.both ? bothPart : "A",
          Direction: slot.both ? bothDir : ent.type === "L" ? "Left" : "Right",
          Level: "2",
          Coords: `${edge === "L" ? 6 * x : 6 * (x + 1)},${6 * y + 3}`,
        });
        tileEl.appendChild(el);
      }
      panelRoot.appendChild(tileEl);
    });
  });
  const tracksEl = appendElement(infraRoot, "Tracks");

  Object.entries(infra.tracks).forEach(([trackKey, track]) => {
    const trackSegments = segments
      .map((segment, index) => ({ segment, index }))
      .filter(({ segment }) => segment.trackKey === trackKey);
    const correspondingSwitch = Object.values(infra.switches).find(
      (sw) => sw.stubTrack === track.name || `${sw.name}T` === track.name,
    );

    const segmentNames =
      trackSegments.length > 0
        ? trackSegments.map(({ index }) => names[index])
        : [track.name];

    segmentNames.forEach((segmentName, i) => {
      const trackEl = appendElement(tracksEl, "InfraTrack");
      const segmentTileCount = trackSegments[i]?.segment.tiles.length;
      const trackLen = segmentTileCount === 1 ? 1 : track.length;
      appendElement(trackEl, "type", undefined, track.type);
      appendElement(trackEl, "length", undefined, String(trackLen));
      appendElement(trackEl, "maxSpeed", undefined, String(track.maxSpeed));
      appendElement(trackEl, "trackName", undefined, segmentName);

      if (track.type === "Interior" && trackSegments.length === 0) {
        if (!correspondingSwitch) {
          problems.push(
            `Interior stub track "${track.name}" has no matching switch; ` +
              `cannot emit linksToSwitches.`,
          );
        } else {
          appendElement(
            trackEl,
            "linksToSwitches",
            undefined,
            correspondingSwitch.name,
          );
        }
      }

      // if (track.spawnDirection) {
      appendElement(
        trackEl,
        "spawnDirection",
        undefined,
        track.spawnDirection ?? "Right",
      );
      //}

      appendElement(
        trackEl,
        "friendlyName",
        undefined,
        track.friendlyName || track.name,
      );
      appendElement(trackEl, "wrongLine", undefined, track.wrongLine);
      appendElement(trackEl, "logicalGroup", undefined, track.logicalGroup);
      const trackProps = appendElement(trackEl, "AdditionalProperties");
      if (track.lzb) {
        appendElement(
          trackProps,
          "maxSpeedLZB",
          undefined,
          String(track.lzbSpeed),
        );
        appendElement(trackProps, "HasLZB", undefined, "Yes");
        appendElement(trackProps, "LZBEndLeft", undefined, "Yes");
      }
    });
  });
  const swsEl = appendElement(infraRoot, "Switches");

  Object.entries(infra.switches).forEach(([swKey, sw]) => {
    const swEl = appendElement(swsEl, "InfraSwitch");

    appendElement(swEl, "speedNormal", undefined, String(sw.speedNormal));
    appendElement(swEl, "speedReverse", undefined, String(sw.speedReverse));
    appendElement(swEl, "lengthNormal", undefined, String(sw.lengthNormal));
    appendElement(swEl, "lengthReverse", undefined, String(sw.lengthReverse));
    appendElement(swEl, "description", undefined, sw.name);
    appendElement(swEl, "logicalGroup", undefined, "LG001"); //
    appendElement(swEl, "priorityNormal", undefined, "10"); // <- Not supported yet. Unsure of function
    appendElement(swEl, "priorityReverse", undefined, "0"); //
    appendElement(swEl, "S600ID", undefined, String(swKey));
    appendElement(swEl, "AdditionalProperties");
  });
  const sigsEl = appendElement(infraRoot, "Signals");

  Object.entries(infra.signals).forEach(([sigKey, sig]) => {
    const sigEl = appendElement(sigsEl, "InfraSignal");
    const isShunt = sig.classification === "DEShunt";

    appendElement(sigEl, "classification", undefined, sig.classification);
    appendElement(sigEl, "type", undefined, sig.type);
    appendElement(sigEl, "description", undefined, sig.name);
    appendElement(sigEl, "S600ID", undefined, sig.name);
    appendElement(sigEl, "canSeeHeadedTowards", undefined, "No");
    if (!isShunt) {
      appendElement(sigEl, "maxSpeed", undefined, String(sig.maxSpeed));
    }
    appendElement(sigEl, "proceedDelay", undefined, "0");
    appendElement(sigEl, "revokeTime", undefined, "0");
    appendElement(sigEl, "revokeROSTime", undefined, "0");
    appendElement(sigEl, "canRevokeTimelessly", undefined, "No");
    appendElement(sigEl, "signalTypeName", undefined, sig.signalTypeName);

    const sigProps = appendElement(sigEl, "AdditionalProperties");
    const tKey = signalTrackKey.get(sigKey);
    if (!isShunt && tKey && infra.tracks[tKey]?.lzb) {
      appendElement(sigProps, "LZBCanOperateSignal", undefined, "Yes");
    }
    if (sig.canBeDisabled === true)
      appendElement(sigProps, "CanBeDisabled", undefined, "Yes");
  });

  const endsEl = appendElement(infraRoot, "Endbuttons");

  Object.entries(infra.endbuttons).forEach(([_, end]) => {
    const endEl = appendElement(endsEl, "InfraEndbutton");

    appendElement(endEl, "type", undefined, end.type);
    appendElement(endEl, "name", undefined, end.name);
    appendElement(endEl, "S600Name", undefined, end.name);
  });
  const distantsEl = appendElement(infraRoot, "DistantSignals");
  for (const [distKey, d] of Object.entries(infra.distantSignals ?? {})) {
    const placed = distantAt.get(distKey);
    if (!placed) {
      problems.push(
        `Distant signal ${d.name} is not placed on a tile; skipped.`,
      );
      continue;
    }
    const el = appendElement(distantsEl, "InfraDistantSignal");
    appendElement(el, "name", undefined, d.name);
    appendElement(el, "direction", undefined, d.type);
    appendElement(
      el,
      "distanceFromSignal",
      undefined,
      String(d.distanceFromSignal),
    );
    appendElement(el, "assignedTrack", undefined, placed.track);
    appendElement(el, "type", undefined, d.isRepeater ? "Repeater" : "Distant");
  }
  const neighboursEl = appendElement(infraRoot, "Neighbours");
  for (const name of neighbours) {
    const spawns = Object.values(infra.tracks)
      .filter((t) => t.neighbour === name)
      .sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true }),
      );
    if (spawns.length === 0) continue;

    const nEl = appendElement(neighboursEl, "InfraNeighbour");
    appendElement(nEl, "name", undefined, name);
    const nTracksEl = appendElement(nEl, "Tracks");
    for (const t of spawns) {
      const p = appendElement(nTracksEl, "NeighbourTrackProperties");
      appendElement(p, "Name", undefined, t.name);
      const props = { ...DEFAULT_NEIGHBOUR_PROPS, ...t.neighbourProps };
      for (const [field, tag] of NEIGHBOUR_PROP_FIELDS)
        appendElement(p, tag, undefined, String(props[field]));
    }
  }

  // Spawn tracks that belong to no known neighbour would be silently lost
  for (const t of Object.values(infra.tracks)) {
    if (
      t.type.startsWith("Spawn") &&
      (!t.neighbour || !neighbours.includes(t.neighbour))
    )
      problems.push(
        `Spawn track ${t.name} has no neighbour assigned; it is not exported as a neighbour.`,
      );
  }
  function buildGroupsXML(
    rootName: string,
    groups: { attrs: Record<string, string>; tracks: string[] }[],
  ): string {
    const doc = document.implementation.createDocument(null, rootName);
    for (const g of groups) {
      const groupEl = doc.createElement("Group");
      for (const [name, value] of Object.entries(g.attrs)) {
        groupEl.setAttribute(name, value); // keeps abbr=""
      }
      for (const name of g.tracks) {
        const trackEl = doc.createElement("Track");
        trackEl.setAttribute("name", name);
        groupEl.appendChild(trackEl);
      }
      doc.documentElement.appendChild(groupEl);
    }
    return (
      `<?xml version="1.0" encoding="utf-8"?>\n` +
      new XMLSerializer().serializeToString(doc)
    );
  }
  const trackNames = [...drawnTracks].sort();

  const visibilityXML = buildGroupsXML("VisibilityGroups", [
    {
      attrs: {
        name: "ALL",
        description: "ALL",
        defaultVisibility: "2000",
        abbr: "",
      },
      tracks: [],
    },
    {
      attrs: {
        name: "GROUP_1",
        description: "MAIN",
        defaultVisibility: "2000",
        abbr: "MAIN",
      },
      tracks: trackNames,
    },
  ]);

  const catenaryXML = buildGroupsXML("CatenaryGroups", [
    {
      attrs: {
        name: "ALL",
        description: "ALL",
        length: "10",
        colour: "#7FFFD4",
      },
      tracks: trackNames,
    },
  ]);
  const panelXML = new XMLSerializer().serializeToString(panelDoc);
  const infraXML = new XMLSerializer().serializeToString(infraDoc);
  const sbetUse = new Map<string, number>();
  panel.tiles.forEach((row) =>
    row.forEach((t) =>
      (t.infra.sbet ?? []).slice(0, sbetSlotCount(t)).forEach((k) => {
        if (k) sbetUse.set(k, (sbetUse.get(k) ?? 0) + 1);
      }),
    ),
  );
  for (const [k, sig] of Object.entries(infra.signals)) {
    const n = sbetUse.get(k) ?? 0;
    if (sig.steering && n === 0)
      warnings.push(`Signal ${sig.name} has steering but is in no SBET group.`);
    if (n > 1) warnings.push(`Signal ${sig.name} is in ${n} SBET lights.`);
  }
  return { panelXML, infraXML, visibilityXML, catenaryXML, problems, warnings };
}
