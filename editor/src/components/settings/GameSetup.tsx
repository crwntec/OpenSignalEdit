import { useState } from "react";
import { pickHostPath, type HostSettings } from "../../core/host";

/**
 * First start of the desktop app: the editor needs the game installation for its tile graphics and
 * consists, so it asks for the game folder before anything else.
 */
export default function GameSetup({ host, onChange }: { host: HostSettings; onChange: (h: HostSettings) => void }) {
  const [error, setError] = useState<string | null>(null);
  const problem = host.gameDir ? host.gameProblem ?? null : null;

  const pick = async () => {
    setError(null);
    try { onChange(await pickHostPath("game")); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
      <div className="w-full max-w-md space-y-4 rounded-lg bg-white p-6 shadow-xl">
        <div className="flex items-center gap-3">
          <img src="/favicon.png" alt="" className="h-10 w-10" />
          <h2 className="text-base font-semibold text-gray-800">Welcome to OpenSignalEdit</h2>
        </div>
        <p className="text-sm text-gray-600">
          Select a Signalsoft game (its .exe in the installation folder). Tile graphics, consists and
          vehicles are read from it. The game itself is never changed: exports go into a copy of it in
          your Documents folder, so no administrator rights are needed.
        </p>
        {problem && <p className="text-sm text-amber-700">{problem}</p>}
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex justify-end">
          <button
            type="button"
            onClick={pick}
            className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Choose game…
          </button>
        </div>
      </div>
    </div>
  );
}
