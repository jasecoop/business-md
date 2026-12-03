import { ReferenceInput } from "../references/ReferenceInput";
import { referenceText } from "../../lib/entity-references.mjs";
import type { ReactNode } from "react";
import { Input } from "@/components/ui/input";
import brain from "../../lib/brain";
import type { ProcessStart, StartEvent } from "./lifecycle-types";
import { newStartEvent, startKinds } from "./process-starts";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="editor-field">
      <span>{label}</span>
      {children}
    </label>
  );
}
export function StartEditor({
  value,
  onChange,
  targets,
  processId,
}: {
  value: ProcessStart;
  onChange: (value: ProcessStart) => void;
  targets: { id: string; title: string }[];
  processId: string;
}) {
  const e = value.event;
  const setEvent = (event: StartEvent) => onChange({ ...value, event });
  const object =
    e.kind === "object-change"
      ? brain.objects.find((o) => o.id === e.object)
      : undefined;
  const property =
    e.kind === "object-change"
      ? object?.properties.find((p) => p.id === e.property)
      : undefined;
  return (
    <>
      <Field label="Starts when">
        <select
          value={e.kind}
          onChange={(event) =>
            setEvent(newStartEvent(event.target.value as StartEvent["kind"]))
          }
        >
          {Object.entries(startKinds).map(([kind, name]) => (
            <option key={kind} value={kind}>
              {name}
            </option>
          ))}
        </select>
      </Field>
      {e.kind === "parent" && (
        <p className="editor-info">
          The parent starts this process through its incoming connection. No
          separate event is needed.
        </p>
      )}
      {e.kind === "schedule" && (
        <>
          <Field label="Repeat">
            <select
              value={e.frequency}
              onChange={(event) =>
                setEvent({
                  ...e,
                  frequency: event.target.value as typeof e.frequency,
                })
              }
            >
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
          </Field>
          {e.frequency === "weekly" && (
            <Field label="Day">
              <select
                value={e.weekday}
                onChange={(event) =>
                  setEvent({ ...e, weekday: Number(event.target.value) })
                }
              >
                {[
                  "Sunday",
                  "Monday",
                  "Tuesday",
                  "Wednesday",
                  "Thursday",
                  "Friday",
                  "Saturday",
                ].map((d, i) => (
                  <option key={d} value={i}>
                    {d}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {e.frequency === "monthly" && (
            <Field label="Day of month">
              <select
                value={e.day}
                onChange={(event) =>
                  setEvent({ ...e, day: Number(event.target.value) })
                }
              >
                {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Time">
            <Input
              required
              type="time"
              value={e.time}
              onChange={(event) => setEvent({ ...e, time: event.target.value })}
            />
          </Field>
          <Field label="Timezone">
            <select
              value={e.timezone}
              onChange={(event) =>
                setEvent({ ...e, timezone: event.target.value })
              }
            >
              {[
                ...new Set([
                  e.timezone,
                  "UTC",
                  ...Intl.supportedValuesOf("timeZone"),
                ]),
              ].map((zone) => (
                <option key={zone}>{zone}</option>
              ))}
            </select>
          </Field>
        </>
      )}
      {e.kind === "object-change" && (
        <>
          <Field label="Object">
            <select
              required
              value={e.object}
              onChange={(event) =>
                setEvent({
                  ...e,
                  object: event.target.value,
                  property: "",
                  value: null,
                })
              }
            >
              <option value="">Choose an object…</option>
              {brain.objects.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Property">
            <select
              required
              disabled={!object}
              value={e.property}
              onChange={(event) =>
                setEvent({ ...e, property: event.target.value, value: null })
              }
            >
              <option value="">Choose a property…</option>
              {object?.properties
                .filter((p) => ["text", "enum"].includes(p.type))
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name ?? p.id}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Change">
            <select
              value={e.value === null ? "any" : "specific"}
              onChange={(event) =>
                setEvent({
                  ...e,
                  value:
                    event.target.value === "any"
                      ? null
                      : (property?.options?.[0] ?? ""),
                })
              }
            >
              <option value="any">Any change</option>
              <option value="specific">Changes to a value</option>
            </select>
          </Field>
          {e.value !== null && (
            <Field label="New value">
              {property?.type === "enum" ? (
                <select
                  required
                  value={e.value}
                  onChange={(event) =>
                    setEvent({ ...e, value: event.target.value })
                  }
                >
                  {property.options?.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              ) : (
                <Input
                  required
                  value={e.value}
                  onChange={(event) =>
                    setEvent({ ...e, value: event.target.value })
                  }
                />
              )}
            </Field>
          )}
        </>
      )}
      {e.kind === "process" && (
        <>
          <Field label="Source process">
            <select
              required
              value={e.process}
              onChange={(event) =>
                setEvent({ ...e, process: event.target.value })
              }
            >
              <option value="">Choose a process…</option>
              {brain.processes
                .filter(
                  (p) =>
                    p.id !== processId && p.process_role !== "company-root",
                )
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {referenceText(p.title)}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Signal">
            <select
              value={e.signal}
              onChange={(event) =>
                setEvent({
                  ...e,
                  signal: event.target.value as typeof e.signal,
                })
              }
            >
              <option value="completed">Process completes</option>
              <option value="handoff">Explicit handoff received</option>
            </select>
          </Field>
          <p className="editor-info">
            Information and feedback links do not start a process.
          </p>
        </>
      )}
      {e.kind === "external" && (
        <>
          <Field label="Event source">
            <ReferenceInput
              label="Event source"
              required
              placeholder="e.g. Website form"
              value={e.source}
              onChange={(event) => setEvent({ ...e, source: event })}
            />
          </Field>
          <Field label="Event name">
            <ReferenceInput
              label="Event name"
              required
              placeholder="e.g. Submission received"
              value={e.event}
              onChange={(event) => setEvent({ ...e, event: event })}
            />
          </Field>
        </>
      )}
      <Field label="Starts with">
        <select
          value={value.target ?? ""}
          onChange={(event) =>
            onChange({
              ...value,
              target: event.target.value || null,
              handles: undefined,
            })
          }
        >
          <option value="">Connect on the map later</option>
          {targets.map((node) => (
            <option key={node.id} value={node.id}>
              {referenceText(node.title)}
            </option>
          ))}
        </select>
      </Field>
      <p className="editor-info">
        This defines when work starts. Saving does not activate a schedule or
        event listener.
      </p>
    </>
  );
}
