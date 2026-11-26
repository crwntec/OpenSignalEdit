import type { EntityKind, Infra } from "../../types";
import { patchEntity, validateEntityName } from "../../core/infra/entities";
import NameInput from "../NameInput";
import SteeringEditor from "./SteeringEditor";

interface EntityFormProps {
  infra: Infra;
  setInfra: React.Dispatch<React.SetStateAction<Infra>>;
  kind: EntityKind;
  entityKey: string;
}

const fieldLabel = "text-xs font-medium text-gray-500";
const inputClass =
  "w-full min-w-0 rounded border border-gray-200 bg-white px-2 py-1.5 text-xs text-gray-700 outline-none transition-colors focus:border-blue-400 focus:ring-1 focus:ring-blue-100";

// Only Esig and Asig are confirmed (LoopExample). "Sbk" comes from the guide's
// Example A and "Bksig" from spriteInfo; check both against Wuerzburg's data.
const SIGNAL_KINDS = ["Esig", "Asig", "Sbk", "Bksig", "Sperrsig"];

function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className={fieldLabel}>
        {label}
      </label>
      {children}
      {hint && <p className="text-xs text-gray-400">{hint}</p>}
    </div>
  );
}

function NumberInput({
  id,
  value,
  onChange,
  disabled = false,
}: {
  id: string;
  value: number;
  onChange: (n: number) => void;
  disabled?: boolean;
}) {
  return (
    <input
      id={id}
      type="number"
      min={0}
      disabled={disabled}
      className={`${inputClass} disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-400`}
      value={value}
      onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
    />
  );
}

/** Edits one registry entry. Shared by the tile inspector and the Infra sidebar. */
export default function EntityForm({
  infra,
  setInfra,
  kind,
  entityKey,
}: EntityFormProps) {
  const patch = (changes: Record<string, unknown>) =>
    setInfra((prev) => patchEntity(prev, kind, entityKey, changes));
  const id = (field: string) => `${kind}-${entityKey}-${field}`;

  const nameField = (name: string) => (
    <Field label="Name" htmlFor={id("name")}>
      <NameInput
        id={id("name")}
        value={name}
        validate={(n) => validateEntityName(infra, kind, n, entityKey)}
        onCommit={(n) => patch({ name: n })}
      />
    </Field>
  );

  if (kind === "signal") {
    const s = infra.signals[entityKey];
    if (!s) return null;
    return (
      <div className="space-y-3">
        {nameField(s.name)}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type" htmlFor={id("type")} hint="Direction it governs.">
            <select
              id={id("type")}
              className={inputClass}
              value={s.type}
              onChange={(e) => patch({ type: e.target.value })}
            >
              <option value="L">L (left)</option>
              <option value="R">R (right)</option>
            </select>
          </Field>
          <Field label="Max speed" htmlFor={id("speed")}>
            <NumberInput
              id={id("speed")}
              value={s.maxSpeed}
              onChange={(n) => patch({ maxSpeed: n })}
              disabled={s.classification==="DEShunt"}
            />
          </Field>
        </div>
        <Field label="Signal kind" htmlFor={id("kind")}>
          <input
            id={id("kind")}
            list="signal-kinds"
            className={inputClass}
            value={s.signalTypeName}
            onChange={(e) => patch({ signalTypeName: e.target.value })}
          />
          <datalist id="signal-kinds">
            {SIGNAL_KINDS.map((k) => (
              <option key={k} value={k} />
            ))}
          </datalist>
        </Field>
        <Field label="Can be disabled" htmlFor={id("disabled")}>
          <input
            id={id("disabled")}
            type="checkbox"
            className={inputClass}
            checked={s.canBeDisabled}
            onChange={(e) => patch({ canBeDisabled: e.target.checked })}
          />
        </Field>
        <Field label="Classification" htmlFor={id("class")}>
          <input
            id={id("class")}
            className={inputClass}
            value={s.classification}
            onChange={(e) => patch({ classification: e.target.value })}
          />
        </Field>
        <SteeringEditor infra={infra} setInfra={setInfra} signalKey={entityKey} />
      </div>
    );
  }
  if (kind === "distant") {
    const d = infra.distantSignals?.[entityKey];
    if (!d) return null;
    const tracks = Object.entries(infra.tracks).sort(([, a], [, b]) =>
      a.name.localeCompare(b.name, undefined, { numeric: true }),
    );
    const dangling = !infra.tracks[d.assignedTrack];
    return (
      <div className="space-y-3">
        {nameField(d.name)}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type" htmlFor={id("type")} hint="Direction it governs.">
            <select
              id={id("type")}
              className={inputClass}
              value={d.type}
              onChange={(e) => patch({ type: e.target.value })}
            >
              <option value="L">L (left)</option>
              <option value="R">R (right)</option>
            </select>
          </Field>
          <Field
            label="Distance (m)"
            htmlFor={id("distance")}
            hint="From its main signal."
          >
            <NumberInput
              id={id("distance")}
              value={d.distanceFromSignal}
              onChange={(n) => patch({ distanceFromSignal: n })}
            />
          </Field>
        </div>
        <Field
          label="Track"
          htmlFor={id("track")}
          hint={dangling ? undefined : "Track the distant signal stands on."}
        >
          <select
            id={id("track")}
            className={inputClass}
            value={d.assignedTrack}
            onChange={(e) => patch({ assignedTrack: e.target.value })}
          >
            {dangling && (
              <option value={d.assignedTrack}>
                Missing track ({d.assignedTrack})
              </option>
            )}
            {tracks.map(([key, t]) => (
              <option key={key} value={key}>
                {t.name}
              </option>
            ))}
          </select>
          {dangling && (
            <p className="text-xs text-red-600">
              This track no longer exists. Pick another one.
            </p>
          )}
        </Field>
        <label className="flex items-center gap-2 text-xs text-gray-600">
          <input
            type="checkbox"
            checked={d.isRepeater}
            onChange={(e) => patch({ isRepeater: e.target.checked })}
            className="h-4 w-4 accent-blue-600"
          />
          Repeater
        </label>
      </div>
    );
  }
  if (kind === "end") {
    const e = infra.endbuttons[entityKey];
    if (!e) return null;
    return (
      <div className="space-y-3">
        {nameField(e.name)}
        <Field
          label="Type"
          htmlFor={id("type")}
          hint="Direction of the routes that end here. An exit signal facing left ends at an L end button."
        >
          <select
            id={id("type")}
            className={inputClass}
            value={e.type}
            onChange={(ev) => patch({ type: ev.target.value })}
          >
            <option value="L">L (left)</option>
            <option value="R">R (right)</option>
          </select>
        </Field>
      </div>
    );
  }

  const w = infra.switches[entityKey];
  if (!w) return null;
  return (
    <div className="space-y-3">
      {nameField(w.name)}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Speed normal" htmlFor={id("sn")}>
          <NumberInput id={id("sn")} value={w.speedNormal} onChange={(n) => patch({ speedNormal: n })} />
        </Field>
        <Field label="Speed reverse" htmlFor={id("sr")}>
          <NumberInput id={id("sr")} value={w.speedReverse} onChange={(n) => patch({ speedReverse: n })} />
        </Field>
        <Field label="Length normal" htmlFor={id("ln")}>
          <NumberInput id={id("ln")} value={w.lengthNormal} onChange={(n) => patch({ lengthNormal: n })} />
        </Field>
        <Field label="Length reverse" htmlFor={id("lr")}>
          <NumberInput id={id("lr")} value={w.lengthReverse} onChange={(n) => patch({ lengthReverse: n })} />
        </Field>
      </div>
      <p className="text-xs text-gray-400">
        Stub track: {infra.tracks[w.stubTrack]?.name ?? "missing"} (edit it in the Tracks tab).
      </p>
    </div>
  );
}
