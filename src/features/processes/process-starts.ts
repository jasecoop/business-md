import type { ProcessStart, StartEvent } from "./lifecycle-types";

export const startKinds = {
  manual: "Someone starts it",
  schedule: "A scheduled time arrives",
  "object-change": "An object changes",
  process: "Another process signals it",
  parent: "Started by parent process",
  external: "An external event arrives",
};
export function newStartEvent(kind: StartEvent["kind"]): StartEvent {
  switch (kind) {
    case "schedule":
      return {
        kind,
        frequency: "daily",
        time: "09:00",
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        weekday: 1,
        day: 1,
      };
    case "object-change":
      return { kind, object: "", property: "", value: null };
    case "process":
      return { kind, process: "", signal: "completed" };
    case "external":
      return { kind, source: "", event: "" };
    default:
      return { kind };
  }
}
export function startLabel(
  start: ProcessStart,
  names: (id: string) => string = (id) => id,
) {
  const e = start.event;
  switch (e.kind) {
    case "manual":
      return "Manual start";
    case "parent":
      return "Started by parent";
    case "schedule":
      return `${e.frequency === "weekly" ? ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][e.weekday] : e.frequency === "monthly" ? `Day ${e.day} each month` : "Every day"} · ${e.time}`;
    case "object-change":
      return `${names(e.object)} · ${e.property} ${e.value === null ? "changes" : `becomes ${e.value}`}`;
    case "process":
      return `${names(e.process)} · ${e.signal === "completed" ? "completed" : "handoff received"}`;
    case "external":
      return `${e.source} · ${e.event}`;
  }
}
