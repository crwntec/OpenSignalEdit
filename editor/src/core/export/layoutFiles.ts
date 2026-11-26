// core/layoutFiles.ts
import { exportXML } from "./export";
import {
  type Panel,
  type Infra,
  type Settings,
  DEFAULT_SETTINGS,
} from "../../types";
import { buildAutomaticBlocksTXT } from "../files/autoblocks";
import {
  generateRouteNetwork,
  summarizeLayout,
  type RouteResult,
} from "../graph/graph";
import { buildPlatformsXML, buildSegmentMap } from "../files/locations";
import { buildButtonDataTXT, buildSimUIOptionsTXT } from "../files/misc";
import { buildSteeringXML } from "../infra/steering";
import { buildGroupItemsXML } from "../files/znp";

export const FILE = {
  panel: "panel.xml",
  infrastructure: "infrastructure.xml",
  routenetwork: "routenetwork.txt",
  visibility: "visibilitygroups.xml",
  catenary: "catenaryGroups.xml",
  platforms: "platforms.xml",
  commsystem: "commsystem.xml",
  simManifest: "simManifest.xml",
  steering: "steering.xml",
  znp801: "znp801_logical.xml",
  buttondata: "buttondata.txt",
  simUIOptions: "simUIOptions.txt",
  automaticblocks: "automaticblocks.txt"
} as const;

const DECL = '<?xml version="1.0" encoding="utf-8"?>\n';
const withDecl = (xml: string) => (xml.startsWith("<?xml") ? xml : DECL + xml);
const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function simManifestXML(s: Settings): string {
  const rows: [string, string | number][] = [
    ["StationName", s.stationName],
    ["StationABBR", s.stationAbbr],
    ["DateYear", s.year],
    ["DateMonth", s.month],
    ["DateDay", s.day],
    ["DateHour", s.hour],
    ["DateMinute", s.minute],
    ["DateSecond", 0],
  ];
  return (
    DECL +
    "<SimManifest>\n" +
    rows
      .map(([k, v]) => `  <data name="${k}">${esc(String(v))}</data>`)
      .join("\n") +
    "\n</SimManifest>\n"
  );
}

export function buildLayoutFiles(
  panel: Panel,
  infra: Infra,
  settings: Settings = DEFAULT_SETTINGS,
) {
  const x = exportXML(
    panel,
    infra,
    settings.neighbours.map((n) => n.name),
  );
  const segMap = buildSegmentMap(panel, infra);
  const net = generateRouteNetwork(panel, infra);
  const steer = buildSteeringXML(infra);
  const plat = buildPlatformsXML(
    infra,
    settings.locations ?? [],
   segMap
  );
  const znp = buildGroupItemsXML(settings);
  const blocks = buildAutomaticBlocksTXT(settings.autoblocks ?? [], infra, segMap, net.text);

  const files: Record<string, string> = {
    [FILE.panel]: withDecl(x.panelXML),
    [FILE.infrastructure]: withDecl(x.infraXML),
    [FILE.routenetwork]: net.text + "\n",
    [FILE.visibility]: x.visibilityXML,
    [FILE.catenary]: x.catenaryXML,
    [FILE.platforms]: plat.xml,
    [FILE.commsystem]: DECL + "<CommSystem>\n</CommSystem>\n",
    [FILE.simManifest]: simManifestXML(settings),
    [FILE.znp801]: znp.xml,
    [FILE.buttondata]: buildButtonDataTXT(settings),
    [FILE.simUIOptions]: buildSimUIOptionsTXT(),
    [FILE.automaticblocks]: blocks.text,
  };
  if (steer.xml) files[FILE.steering] = steer.xml;

  const problems: RouteResult[] = [
    ...x.problems.map((message) => ({
      subject: "export",
      status: "error" as const,
      message,
    })),
    ...steer.problems.map((message) => ({
      subject: "steering",
      status: "error" as const,
      message,
    })),
    ...x.warnings.map((message) => ({
      subject: "export",
      status: "warning" as const,
      message,
    })),
    ...plat.warnings.map((message) => ({
      subject: "platforms",
      status: "warning" as const,
      message,
    })),
    ...znp.warnings.map((message) => ({
      subject: "stations",
      status: "warning" as const,
      message,
    })),
    ...blocks.warnings.map((message) => ({
      subject: "automatic blocks",
      status: "warning" as const,
      message,
    })),
    ...net.problems,
  ];
  const results = summarizeLayout(net.text, problems);
  return {
    files,
    problems,
    results,
    ok: !problems.some((p) => p.status === "error"),
  };
}
