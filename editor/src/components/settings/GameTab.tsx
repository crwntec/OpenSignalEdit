import { useState } from "react";
import {
  launchExportedGame, openHostFolder, pickHostPath, resetTimetable, type HostSettings,
} from "../../core/host";

const fieldLabel = "text-xs font-medium text-gray-500";
const button =
  "rounded border border-gray-200 bg-white px-2.5 py-1.5 text-xs text-gray-700 hover:bg-gray-50 disabled:text-gray-300";

function PathBox({ text, warn, title }: { text: string; warn?: boolean; title?: string }) {
  return (
    <div
      className={`min-w-0 flex-1 truncate rounded border px-2 py-1.5 text-xs ${
        warn ? "border-amber-300 bg-amber-50 text-amber-800" : "border-gray-200 text-gray-700"
      }`}
      title={title}
    >
      {text}
    </div>
  );
}

/** Machine-specific settings of the desktop app. Saved right away, not with the project. */
export default function GameTab({ host, onChange }: { host: HostSettings; onChange: (h: HostSettings) => void }) {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const run = async (f: () => Promise<void>) => {
    setMessage(null);
    try { await f(); } catch (e) { setMessage({ ok: false, text: e instanceof Error ? e.message : String(e) }); }
  };

  const timetableText = host.timetableDir
    ? host.timetableDirOk ? host.timetableDir : `${host.timetableDir} (manifest.xml not found)`
    : host.builtInTimetable
      ? `Built into the game (${host.dataDll})`
      : host.timetableNote ?? "This game has no built-in timetable.";

  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <div className={fieldLabel}>Game</div>
        <div className="flex items-center gap-2">
          <PathBox
            text={host.gameDir ? `${host.instanceName}  ·  ${host.gameDir}` : "Not selected"}
            warn={!host.gameDirOk}
            title={host.gameDir}
          />
          <button type="button" className={button} onClick={() => run(async () => onChange(await pickHostPath("game")))}>
            Choose…
          </button>
          <button type="button" className={button} disabled={!host.gameDir}
            onClick={() => run(async () => { await openHostFolder("game"); })}>
            Open
          </button>
        </div>
        <p className={`text-xs ${host.gameProblem ? "text-amber-700" : "text-gray-400"}`}>
          {host.gameProblem ??
            `Any Signalsoft game. Tile graphics and consists are read from it (${host.dataDll ?? "data DLL"}); the game itself is never changed.`}
        </p>
      </div>

      <div className="space-y-1.5">
        <div className={fieldLabel}>Base timetable</div>
        <div className="flex items-center gap-2">
          <PathBox
            text={timetableText}
            warn={(!!host.timetableDir && !host.timetableDirOk) || (!host.timetableDir && !host.builtInTimetable)}
            title={host.timetableDir}
          />
          <button type="button" className={button}
            onClick={() => run(async () => onChange(await pickHostPath("timetable")))}>
            Custom…
          </button>
          <button type="button" className={button} disabled={!host.timetableDir}
            onClick={() => run(async () => onChange(await resetTimetable()))}>
            Use built-in
          </button>
        </div>
        <p className="text-xs text-gray-400">
          Consists, physics and activity codes come from this timetable, and the trains from the timetable
          editor are packed into it. Only pick a custom one (its manifest.xml) if you extracted and edited one.
        </p>
      </div>

      <div className="space-y-1.5 border-t pt-4">
        <div className={fieldLabel}>Export folder</div>
        <div className="flex items-center gap-2">
          <PathBox text={host.exportRoot} title={host.exportRoot} />
          <button type="button" className={button}
            onClick={() => run(async () => onChange(await pickHostPath("export")))}>
            Choose…
          </button>
          <button type="button" className={button} onClick={() => run(async () => { await openHostFolder("export"); })}>
            Open
          </button>
        </div>
        <p className="text-xs text-gray-400">
          Export all copies the game into a subfolder here (named after the game, or the branding folder)
          and installs the layout into that copy. Later exports only copy what changed.
        </p>
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            className={`${button} shrink-0 whitespace-nowrap`}
            disabled={!host.lastExportExe}
            onClick={() => run(async () => { await launchExportedGame(); })}
          >
            Start exported game
          </button>
          <span className="min-w-0 truncate text-xs text-gray-400" title={host.lastExportDir}>
            {host.lastExportDir ?? "Nothing exported yet."}
          </span>
        </div>
      </div>

      {message && (
        <p className={`text-xs ${message.ok ? "text-green-700" : "text-red-600"}`}>{message.text}</p>
      )}
      <p className="text-xs text-gray-300">OpenSignalEdit {host.version}</p>
    </div>
  );
}
