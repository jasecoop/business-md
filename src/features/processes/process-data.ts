import brain from "../../lib/brain.ts";
export const processes = brain.processes;
export type Process = (typeof processes)[number];
// Explicit responsibility takes precedence. Legacy inferred groups are search
// context only; they never assign responsibility or a process colour.
export function processGroupIds(process: Process): string[] {
  if (process.group) return [process.group];
  const reportedGroups = (process.people ?? []).flatMap((id) => {
    const person = brain.people.find((p) => p.id === id);
    return person ? [person.group] : [];
  });
  if (reportedGroups.length) return [...new Set(reportedGroups)];
  const lifecycleGroups = (process.lifecycle?.containers ?? []).flatMap((c) => {
    const o = brain.objects.find((o) => o.id === c.object);
    return o ? [o.group] : [];
  });
  if (lifecycleGroups.length) return [...new Set(lifecycleGroups)];
  const object = brain.objects.find((o) => o.id === process.object);
  return object ? [object.group] : [];
}
export type Step = Process["steps"][number];
export type SipocKind = "suppliers" | "inputs" | "outputs" | "customers";
export type SipocCard = {
  id: string;
  title: string;
  object: string | null;
  supplied_by?: string[];
  received_by?: string[];
};
export const kindLabel = (kind: string) =>
  ({
    task: "Human task",
    decision: "Decision",
    action: "Linked action",
    "human-input": "Needs your input",
    "automation-proposal": "Automation opportunity",
    automation: "Automated · demo",
  })[kind] ?? kind;
export const automationRoute = (processId: string, stepId: string) =>
  `#/processes/${processId}/automation/${stepId}`;
