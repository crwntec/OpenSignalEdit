import type { ReactNode } from "react";

export const fieldLabel = "text-xs font-medium text-gray-500";
export const inputClass =
  "w-full min-w-0 rounded border border-gray-200 bg-white px-2 py-1.5 text-xs text-gray-700 outline-none transition-colors focus:border-blue-400 focus:ring-1 focus:ring-blue-100 disabled:bg-gray-50 disabled:text-gray-400";
export const buttonClass =
  "rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 transition-colors hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50";
export const primaryButton =
  "rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50";
export const dangerButton =
  "rounded-md border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 transition-colors hover:bg-red-50";
export const linkBtn = "text-xs font-semibold text-blue-600 hover:underline disabled:text-gray-400 disabled:no-underline";
export const iconBtn =
  "rounded px-1.5 py-0.5 text-xs text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-30 disabled:hover:bg-transparent";

export function Field({
  label, hint, children, className = "",
}: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={`flex min-w-0 flex-col gap-1 ${className}`} title={hint}>
      <span className={fieldLabel}>{label}</span>
      {children}
    </label>
  );
}

export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-bold uppercase tracking-widest text-gray-400">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

export const STATUS_DOT = {
  error: "bg-red-500",
  warning: "bg-amber-400",
  ok: "bg-green-500",
} as const;
