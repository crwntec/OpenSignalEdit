import { useRef, useState } from "react";
import { validExeName, validFolder } from "../../core/files/branding";
import type { Branding } from "../../types";

const fieldLabel = "text-xs font-medium text-gray-500";
const inputClass =
  "w-full min-w-0 rounded border border-gray-200 bg-white px-2 py-1.5 text-xs text-gray-700 outline-none transition-colors focus:border-blue-400 focus:ring-1 focus:ring-blue-100 disabled:bg-gray-50 disabled:text-gray-400";

type ImageKey = "startImage" | "appIcon" | "aboutImage";
const IMAGES: { id: ImageKey; label: string; size: [number, number]; accept: string; hint: string }[] = [
  { id: "startImage", label: "Start image", size: [944, 680], accept: "image/png,image/jpeg,image/bmp",
    hint: "Background of the start window. Other sizes are scaled to 944×680." },
  { id: "appIcon", label: "Icon", size: [32, 32], accept: "image/png,image/jpeg,image/bmp,.ico,image/x-icon",
    hint: "Window and taskbar icon. A square PNG (e.g. 256×256) or an .ico file." },
  { id: "aboutImage", label: "About image", size: [389, 494], accept: "image/png,image/jpeg,image/bmp",
    hint: "Picture in the About dialog. Other sizes are scaled to 389×494." },
];
const MAX_BYTES = 4 * 1024 * 1024;

function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

function ImageField({ label, hint, size, accept, value, onChange, disabled }: {
  label: string; hint: string; size: [number, number]; accept: string;
  value?: string; onChange: (v: string | undefined) => void; disabled: boolean;
}) {
  const ref = useRef<HTMLInputElement | null>(null);
  const [loaded, setLoaded] = useState<{ src: string; w: number; h: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const dims = loaded && loaded.src === value ? loaded : null;
  const offRatio = dims && Math.abs(dims.w / dims.h - size[0] / size[1]) > 0.02;

  return (
    <div className="flex gap-3">
      <div className="flex h-20 w-28 shrink-0 items-center justify-center overflow-hidden rounded border border-gray-200 bg-gray-50">
        {value ? (
          <img src={value} alt="" className="max-h-full max-w-full object-contain"
            onLoad={(e) => setLoaded({ src: value, w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} />
        )
          : <span className="text-[10px] text-gray-400">original</span>}
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-center gap-2">
          <span className={fieldLabel}>{label}</span>
          {dims && <span className="font-mono text-[11px] text-gray-400">{dims.w}×{dims.h}</span>}
        </div>
        <p className="text-[11px] text-gray-500">{hint}</p>
        {offRatio && <p className="text-[11px] text-amber-700">Aspect ratio differs from {size[0]}×{size[1]}: the image will be stretched.</p>}
        {error && <p className="text-[11px] text-red-600">{error}</p>}
        <div className="flex gap-3">
          <button type="button" disabled={disabled} onClick={() => ref.current?.click()}
            className="text-xs font-semibold text-blue-600 hover:underline disabled:text-gray-400 disabled:no-underline">
            {value ? "Replace…" : "Choose…"}
          </button>
          {value && (
            <button type="button" disabled={disabled} onClick={() => onChange(undefined)}
              className="text-xs font-semibold text-gray-500 hover:underline disabled:text-gray-400">
              Use original
            </button>
          )}
        </div>
        <input ref={ref} type="file" accept={accept} className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            if (f.size > MAX_BYTES) { setError(`${f.name} is larger than 4 MB.`); return; }
            setError(null);
            let url = await readDataUrl(f);
            // Browsers report .ico files inconsistently; the server picks the extension from the type.
            if (/\.ico$/i.test(f.name)) url = url.replace(/^data:[^;,]*/, "data:image/x-icon");
            onChange(url);
          }} />
      </div>
    </div>
  );
}

export default function BrandingTab({ branding, onChange }: {
  branding: Branding;
  onChange: (b: Branding) => void;
}) {
  const set = (patch: Partial<Branding>) => onChange({ ...branding, ...patch });
  const off = !branding.enabled;
  const folderBad = branding.enabled && !validFolder(branding.folder);
  const exeBad = branding.enabled && !validExeName(branding.exeName ?? "");

  return (
    <div className="space-y-5">
      <label className="flex items-start gap-2 text-xs text-gray-700">
        <input type="checkbox" className="mt-0.5" checked={branding.enabled}
          onChange={(e) => set({ enabled: e.target.checked })} />
        <span>
          <span className="font-semibold">Export into a branded copy of the game</span>
          <span className="block text-gray-500">
            Export all copies the game folder pack.cmd writes to into a new folder next to it, writes the layout and
            timetable there and replaces title, icon and images. The original game folder stays unchanged.
          </span>
        </span>
      </label>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <label htmlFor="br-name" className={fieldLabel}>Window title</label>
          <input id="br-name" className={inputClass} disabled={off} value={branding.name}
            placeholder="Stellwerk Lengerich" onChange={(e) => set({ name: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="br-folder" className={fieldLabel}>Folder of the copy</label>
          <input id="br-folder" className={`${inputClass} ${folderBad ? "border-red-300" : ""}`} disabled={off}
            value={branding.folder} placeholder="Stellwerk Lengerich" onChange={(e) => set({ folder: e.target.value })} />
          {folderBad && <p className="text-[11px] text-red-600">A plain folder name without \ / : * ? " &lt; &gt; |</p>}
        </div>
        <div className="space-y-1.5">
          <label htmlFor="br-exe" className={fieldLabel}>Exe name</label>
          <div className="flex items-center gap-1">
            <input id="br-exe" className={`${inputClass} ${exeBad ? "border-red-300" : ""}`} disabled={off}
              value={branding.exeName ?? ""} placeholder="keep original" onChange={(e) => set({ exeName: e.target.value })} />
            <span className="text-xs text-gray-400">.exe</span>
          </div>
          {exeBad && <p className="text-[11px] text-red-600">A plain file name without \ / : * ? " &lt; &gt; | or commas</p>}
        </div>
      </div>
      {branding.exeName?.trim() && (
        <p className="text-[11px] text-gray-500">
          Renames the exe, its assembly, the translations (de/en/fr/nl) and the .exe.config, and sets product name,
          version info and Explorer icon. The product name also names the registry key
          (Software\Signalsoft\{branding.name.trim() || "…"}), so the copy keeps its own settings, separate from the original.
        </p>
      )}

      <div className="space-y-4">
        {IMAGES.map((img) => (
          <ImageField key={img.id} label={img.label} hint={img.hint} size={img.size} accept={img.accept}
            disabled={off} value={branding[img.id]}
            onChange={(v) => set({ [img.id]: v } as Partial<Branding>)} />
        ))}
      </div>

      {!branding.exeName?.trim() && (
        <p className="text-[11px] text-gray-400">
          Without an exe name the exe keeps its file name, product name and registry settings; only the window
          title{branding.appIcon ? " and the Explorer icon change" : " changes"}.
        </p>
      )}
    </div>
  );
}
