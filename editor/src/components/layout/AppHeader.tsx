import { useEffect, useRef, useState } from "react";

type Mode = "panel" | "infra" | "timetable";

interface AppHeaderProps {
  fileName: string | null;
  dirty: boolean;
  gridWidth: number;
  gridHeight: number;
  zoom: number; // viewport scale, 0.1 = 10%
  isLoadingSprites: boolean;
  mode: Mode;
  onModeChange: (mode: Mode) => void;
  onNew: () => void;
  onOpen: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onSettings: () => void;
  onResetView: () => void;
  onValidate: () => void;
  onExport: () => void;
}

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-1 focus-visible:ring-offset-slate-900";

const ghostButton = `px-3 h-8 rounded-md text-sm text-slate-200 hover:bg-slate-700 transition-colors ${focusRing}`;

function FileMenu(props: Pick<AppHeaderProps, "onNew" | "onOpen" | "onSave" | "onSaveAs">) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const item = (label: string, action: () => void) => (
    <button
      role="menuitem"
      onClick={() => {
        setOpen(false);
        action();
      }}
      className="w-full text-left px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100 focus-visible:bg-slate-100 focus-visible:outline-none"
    >
      {label}
    </button>
  );

  return (
    <div ref={ref} className="relative">
      <button
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`${ghostButton} inline-flex items-center gap-1.5 ${open ? "bg-slate-700" : ""}`}
      >
        File
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          <path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>
      {open && (
        <div
          role="menu"
          className="absolute left-0 top-full mt-1 w-40 py-1 rounded-md bg-white shadow-lg ring-1 ring-black/10 z-20"
        >
          {item("New project", props.onNew)}
          {item("Open…", props.onOpen)}
          <div className="my-1 border-t border-slate-200" />
          {item("Save", props.onSave)}
          {item("Save as…", props.onSaveAs)}
        </div>
      )}
    </div>
  );
}

function ModeSwitch({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  const options: { value: Mode; label: string }[] = [
    { value: "panel", label: "Panel" },
    { value: "infra", label: "Infrastructure" },
    { value: "timetable", label: "Timetable" },
  ];
  return (
    <div
      role="radiogroup"
      aria-label="Editing mode"
      className="inline-flex p-0.5 rounded-lg bg-slate-800 ring-1 ring-slate-700"
    >
      {options.map((o) => {
        const active = mode === o.value;
        return (
          <button
            key={o.value}
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={`px-4 h-8 rounded-md text-sm font-medium transition-colors ${focusRing} ${
              active
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-300 hover:text-white"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export default function AppHeader(props: AppHeaderProps) {
  const { fileName, dirty, gridWidth, gridHeight, zoom, isLoadingSprites, mode } = props;

  return (
    <header className="col-span-2 h-14 bg-slate-900 text-white px-4 grid grid-cols-[1fr_auto_1fr] items-center gap-4 border-b border-slate-700 z-10">
      {/* Left: identity, file, menu */}
      <div className="flex items-center gap-3 min-w-0">
        <span className="font-semibold tracking-tight text-[15px]">OpenSignalEdit</span>
        <span className="h-5 w-px bg-slate-700" aria-hidden="true" />
        <FileMenu
          onNew={props.onNew}
          onOpen={props.onOpen}
          onSave={props.onSave}
          onSaveAs={props.onSaveAs}
        />
        <span
          className="flex items-center gap-2 text-sm text-slate-300 min-w-0"
          title={dirty ? "Unsaved changes" : undefined}
        >
          <span className="truncate">{fileName ?? "Untitled"}</span>
          {dirty && (
            <>
              <span className="h-2 w-2 rounded-full bg-amber-400 shrink-0" aria-hidden="true" />
              <span className="sr-only">Unsaved changes</span>
            </>
          )}
        </span>
      </div>

      {/* Center: the one control that changes what the whole screen does */}
      <ModeSwitch mode={mode} onChange={props.onModeChange} />

      {/* Right: view status, settings, checks */}
      <div className="flex items-center justify-end gap-2">
        {isLoadingSprites && <span className="text-xs text-slate-400 mr-1">Loading sprites…</span>}

        <span className="text-sm text-slate-400 font-mono tabular-nums mr-1">
          {gridWidth} × {gridHeight}
        </span>
        <button
          onClick={props.onResetView}
          title="Reset view"
          aria-label={`Zoom ${Math.round(zoom * 100)} percent. Reset view`}
          className={`px-2 h-8 rounded-md text-sm font-mono tabular-nums text-slate-300 hover:bg-slate-700 transition-colors ${focusRing}`}
        >
          {Math.round(zoom * 100)}%
        </button>

        <button onClick={props.onSettings} className={ghostButton}>
          Settings
        </button>

        <span className="h-5 w-px bg-slate-700 mx-1" aria-hidden="true" />

        <button
          onClick={props.onValidate}
          className={`px-3 h-8 rounded-md text-sm text-white ring-1 ring-slate-500 hover:bg-slate-700 transition-colors ${focusRing}`}
        >
          Validate routes
        </button>
        <button
          onClick={props.onExport}
          className={`px-3 h-8 rounded-md text-sm font-medium bg-amber-400 text-slate-900 hover:bg-amber-300 transition-colors ${focusRing}`}
        >
          Export all
        </button>
      </div>
    </header>
  );
}
