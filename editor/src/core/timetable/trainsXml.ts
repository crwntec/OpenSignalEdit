// Reads and writes UNIVERSAL/trains/data.xml (List<TTrain>, root <ArrayOfTTrain>).
// The game deserializes it with XmlSerializer; elements are written in TTrain's
// declaration order, the same order the reference timetables use.
import {
  entrySeconds,
  newKey,
  normalizeTrain,
  parseTime,
  type TTPeriod,
  type TTrain,
  type TTStop,
} from "./model";

const DECL = '<?xml version="1.0" encoding="utf-8"?>\n';
/** Only the time of day matters to the game; the date is a fixed Monday like the references use. */
const BASE_DATE = new Date(Date.UTC(2017, 0, 2));
export const REGION = "UNIVERSAL";

/** TTrain child elements in declaration order (Signalling.decompiled.cs, class TTrain). */
const ELEMENT_ORDER = [
  "Stop", "AltTemplate", "Rules", "Order", "EP", "Code", "InactivityCode",
  "DelayWeekday", "DelayWeekend", "MaxSpeed", "Remarks", "CrossingWithTrain",
  "DependsOnTrain", "DependsOnDelay", "RequiresTrain", "AppearsAfterTrain",
  "AppearsAfterTrainDelay", "OOGType", "OOGInstructions", "Hint", "PrespawnPosition",
  "PathTemplateID", "PathTemplateIDLeft", "PathTemplateIDRight", "Path", "PathL", "PathR",
  "SpawningInfo",
];
const KNOWN_ATTRS = new Set([
  "ID", "TrainID", "Appendix", "Region", "Template", "Phys", "Skip", "Type", "Origin",
  "Destination", "Start_NX", "End_NX", "SortingTime", "Fac", "HeadedTowards",
  "ExemptFromDelays", "CanLeaveEarly",
]);
const PATH_DEFAULTS = ["PathTemplateID", "PathTemplateIDLeft", "PathTemplateIDRight"];

/* ----------------------------- writing ----------------------------- */

const escAttr = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/\r/g, "&#xD;")
    .replace(/\n/g, "&#xA;")
    .replace(/\t/g, "&#x9;");
const escText = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const attrs = (pairs: [string, string | number | undefined | null][]) =>
  pairs
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => ` ${k}="${escAttr(String(v))}"`)
    .join("");

/** XmlSerializer DateTime format, e.g. 2017-01-02T05:48:00. */
function dateTime(sec: number, dayOffset = 0): string {
  const d = new Date(BASE_DATE.getTime() + (dayOffset * 86400 + Math.round(sec)) * 1000);
  return d.toISOString().slice(0, 19);
}

function stopXml(s: TTStop, entrySec: number): string {
  const time = (v?: string) => {
    const t = parseTime(v);
    if (t === null) return undefined;
    return dateTime(t, t < entrySec ? 1 : 0); // past midnight: next day (cosmetic, the game reads HH:mm)
  };
  const platform = s.platform?.trim() || undefined;
  const friendly = s.friendlyName === undefined ? platform : s.friendlyName.trim() || undefined;
  return `<Stop${attrs([
    ["Station", s.station.trim()],
    ["Platform", platform],
    ["FriendlyName", friendly],
    ["CTA", s.cta ? s.cta : undefined],
    ["Arrive", time(s.arrive)],
    ["Depart", time(s.depart)],
  ])} />`;
}

function periodXml(p: TTPeriod): string {
  return `<Period${attrs([
    ["Start", p.start || undefined],
    ["End", p.end || undefined],
  ])} />`;
}

/**
 * Indents a raw XML fragment captured on import. Its first line has no indentation and the
 * rest keep their original absolute indentation, which the closing tag's line reveals.
 */
function reindent(xml: string, pad: string): string {
  const ls = xml.replace(/\r\n/g, "\n").split("\n");
  const base = ls.length > 1 ? /^[ \t]*/.exec(ls[ls.length - 1])![0].length : 0;
  return ls
    .map((l, i) => (i === 0 ? pad + l.trim() : pad + l.slice(Math.min(base, /^[ \t]*/.exec(l)![0].length))))
    .join("\n");
}

function trainXml(t: TTrain, layout: string): string {
  const I = "    ";
  const entrySec = entrySeconds(t);
  const blocks: Record<string, string[]> = {};
  const push = (tag: string, line: string) => (blocks[tag] ??= []).push(line);

  t.stops.forEach((s) => push("Stop", s.raw ? reindent(s.raw, I) : I + stopXml(s, entrySec)));

  // No periods: the game only runs the train on dates in <DaysRunning> (TScheduleRules.RunsNow).
  push(
    "Rules",
    [
      `${I}<Rules>`,
      ...(t.periods.length
        ? [`${I}  <PeriodsRunning>`, ...t.periods.map((p) => `${I}    ${periodXml(p)}`), `${I}  </PeriodsRunning>`]
        : []),
      `${I}  <Running Days="${escAttr(t.days)}" />`,
      ...t.rulesExtra.map((x) => reindent(x, I + "  ")),
      `${I}</Rules>`,
    ].join("\n"),
  );

  push(
    "EP",
    `${I}<EP${attrs([
      ["Layout", layout],
      ["Time", dateTime(entrySec)],
      ["Track", t.entry.track.trim() || undefined],
      ["Day", t.entry.day ? t.entry.day : undefined],
      ["remarks", t.entry.remarks || undefined],
      ["steering", t.entry.steering || undefined],
    ])} />`,
  );
  t.otherEntries.forEach((x) => push("EP", reindent(x, I)));

  t.codes.filter(Boolean).forEach((c) => push("Code", `${I}<Code>${escText(c)}</Code>`));
  t.inactivityCodes
    .filter(Boolean)
    .forEach((c) => push("InactivityCode", `${I}<InactivityCode>${escText(c)}</InactivityCode>`));
  if (t.maxSpeed !== undefined && t.maxSpeed > 0)
    push("MaxSpeed", `${I}<MaxSpeed>${Math.round(t.maxSpeed)}</MaxSpeed>`);
  if (t.remarks) push("Remarks", `${I}<Remarks>${escText(t.remarks)}</Remarks>`);

  t.extraElements.forEach((e) => push(e.tag, reindent(e.xml, I)));
  for (const tag of PATH_DEFAULTS) if (!blocks[tag]) push(tag, `${I}<${tag}>0</${tag}>`);

  const known = ELEMENT_ORDER.flatMap((tag) => blocks[tag] ?? []);
  const unknown = Object.entries(blocks)
    .filter(([tag]) => !ELEMENT_ORDER.includes(tag))
    .flatMap(([, l]) => l);

  const head = `  <TTrain${attrs([
    ["ID", t.id],
    ["TrainID", t.trainId.trim()],
    ["Appendix", t.appendix.trim() || undefined],
    ["Region", REGION],
    ["Template", t.template],
    ["Phys", t.phys],
    ["Skip", t.skip ? "true" : undefined],
    ["Type", t.type],
    ["Origin", t.origin],
    ["Destination", t.destination],
    // Always written: the game calls EndNX.ToUpper() without a null check.
    ["Start_NX", t.startNX],
    ["End_NX", t.endNX],
    ["SortingTime", dateTime(entrySec)],
    ["Fac", t.fac ? "true" : undefined],
    ["HeadedTowards", t.headedTowards],
    ["ExemptFromDelays", t.exemptFromDelays ? "true" : undefined],
    ["CanLeaveEarly", t.canLeaveEarly ? "true" : undefined],
    ...Object.entries(t.extraAttrs).filter(([k]) => !KNOWN_ATTRS.has(k)),
  ])}>`;
  return [head, ...known, ...unknown, "  </TTrain>"].join("\n");
}

export function buildTrainsXML(trains: TTrain[], layout: string): string {
  const sorted = [...trains].sort(
    (a, b) => a.entry.day - b.entry.day || entrySeconds(a) - entrySeconds(b) || a.id - b.id,
  );
  if (sorted.length === 0) return DECL + "<ArrayOfTTrain />\n";
  return DECL + "<ArrayOfTTrain>\n" + sorted.map((t) => trainXml(t, layout)).join("\n") + "\n</ArrayOfTTrain>\n";
}

/* ----------------------------- reading ----------------------------- */

/** "…THH:mm:ss" -> "HH:mm:ss", or "HH:mm" when seconds are optional and zero. */
const timeOf = (v: string | null, withSeconds: boolean) => {
  if (!v) return undefined;
  const m = /T(\d{2}):(\d{2}):(\d{2})/.exec(v);
  if (!m) return undefined;
  return withSeconds || m[3] !== "00" ? `${m[1]}:${m[2]}:${m[3]}` : `${m[1]}:${m[2]}`;
};
const children = (el: Element, tag?: string) =>
  Array.from(el.children).filter((c) => !tag || c.tagName === tag);
const outer = (el: Element) => new XMLSerializer().serializeToString(el).replace(/ xmlns="[^"]*"/, "");
const bool = (v: string | null) => v?.trim().toLowerCase() === "true";

export type ImportResult = { trains: TTrain[]; warnings: string[] };

/** Parses a data.xml. The EP for `layout` becomes the editable entry; other EPs are kept verbatim. */
export function parseTrainsXML(text: string, layout: string): ImportResult {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  const err = doc.querySelector("parsererror");
  if (err) throw new Error("Not valid XML: " + (err.textContent ?? "").trim().split("\n")[0]);
  const root = doc.documentElement;
  if (root.tagName !== "ArrayOfTTrain") throw new Error(`Expected <ArrayOfTTrain>, found <${root.tagName}>.`);

  const warnings: string[] = [];
  const trains = children(root, "TTrain").map((el, i) => {
    const a = (n: string) => el.getAttribute(n);
    const extraAttrs: Record<string, string> = {};
    for (const at of Array.from(el.attributes))
      if (!KNOWN_ATTRS.has(at.name)) extraAttrs[at.name] = at.value;

    const stops: TTStop[] = [];
    const extraElements: TTrain["extraElements"] = [];
    const codes: string[] = [];
    const inactivityCodes: string[] = [];
    const rulesExtra: string[] = [];
    const eps: Element[] = [];
    let periods: TTPeriod[] = [];
    let days = "MTWTFSS";
    let maxSpeed: number | undefined;
    let remarks = "";

    for (const c of children(el)) {
      switch (c.tagName) {
        case "Stop": {
          const s: TTStop = { station: c.getAttribute("Station") ?? "" };
          const pl = c.getAttribute("Platform");
          if (pl) s.platform = pl;
          const fn = c.getAttribute("FriendlyName") ?? "";
          if (fn !== (pl ?? "")) s.friendlyName = fn; // keep "platform without name" and vice versa
          s.arrive = timeOf(c.getAttribute("Arrive"), false);
          s.depart = timeOf(c.getAttribute("Depart"), false);
          const cta = Number(c.getAttribute("CTA") ?? 0);
          if (cta) s.cta = cta;
          if (c.children.length) s.raw = outer(c); // <Through>/<Optional>: written back verbatim
          stops.push(s);
          break;
        }
        case "Rules":
          for (const r of children(c)) {
            if (r.tagName === "PeriodsRunning")
              periods = children(r, "Period").map((p) => ({
                start: p.getAttribute("Start") ?? undefined,
                end: p.getAttribute("End") ?? undefined,
              }));
            else if (r.tagName === "Running") days = r.getAttribute("Days") ?? days;
            else rulesExtra.push(outer(r));
          }
          break;
        case "EP":
          eps.push(c);
          break;
        case "Code":
          codes.push(c.textContent ?? "");
          break;
        case "InactivityCode":
          inactivityCodes.push(c.textContent ?? "");
          break;
        case "MaxSpeed":
          maxSpeed = Number(c.textContent) || undefined;
          break;
        case "Remarks":
          remarks = c.textContent ?? "";
          break;
        default:
          extraElements.push({ tag: c.tagName, xml: outer(c) });
      }
    }

    const mine = eps.find((e) => e.getAttribute("Layout") === layout) ?? eps[0];
    const label = `${a("TrainID") ?? "?"} (ID ${a("ID") ?? "?"})`;
    if (!mine) warnings.push(`${label}: no <EP>, entry left empty.`);
    else if (mine.getAttribute("Layout") !== layout)
      warnings.push(`${label}: EP layout "${mine.getAttribute("Layout")}" was retargeted to "${layout}".`);

    return normalizeTrain(
      {
        key: newKey(),
        id: Number(a("ID")) || 0,
        trainId: a("TrainID") ?? "",
        appendix: a("Appendix") ?? "",
        type: a("Type") ?? "",
        template: Number(a("Template")) || 0,
        phys: Number(a("Phys")) || 0,
        origin: a("Origin") ?? "",
        destination: a("Destination") ?? "",
        startNX: a("Start_NX") ?? "",
        endNX: a("End_NX") ?? "",
        headedTowards: a("HeadedTowards") ?? "",
        skip: bool(a("Skip")),
        fac: bool(a("Fac")),
        exemptFromDelays: bool(a("ExemptFromDelays")),
        canLeaveEarly: bool(a("CanLeaveEarly")),
        days,
        periods,
        stops,
        maxSpeed,
        remarks,
        codes,
        inactivityCodes,
        entry: {
          track: mine?.getAttribute("Track") ?? "",
          time: timeOf(mine?.getAttribute("Time") ?? null, true) ?? "00:00:00",
          day: Number(mine?.getAttribute("Day") ?? 0) || 0,
          steering: mine?.getAttribute("steering") ?? "",
          remarks: mine?.getAttribute("remarks") ?? "",
        },
        otherEntries: eps.filter((e) => e !== mine).map(outer),
        extraAttrs,
        extraElements,
        rulesExtra,
      },
      i + 1,
    );
  });
  return { trains, warnings };
}
