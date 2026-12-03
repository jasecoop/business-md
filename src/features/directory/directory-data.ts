import brain from "../../lib/brain.ts";
export type Tool = {
  resourceType?: "tool" | "skill" | "asset";
  id: string;
  title: string;
  summary: string;
  url: string;
  body: string;
  source: string;
  status: string;
};
export type Person = {
  id: string;
  title: string;
  summary: string;
  group: string;
  role: string;
  email: string;
  body: string;
  source: string;
  status: string;
};
export const tools = brain.tools as Tool[];
export const people = brain.people as Person[];
export const groups = brain.groups;
// Processes that use a tool, for the whole process or in one of its steps.
export const processUses = (id: string) =>
  brain.processes.filter(
    (p) =>
      (p.tools as string[]).includes(id) ||
      (p.lifecycle?.containers ?? []).some((c) =>
        c.transitions.some((t) => t.tools?.includes(id)),
      ),
  );
// Workflows a person takes part in or owns.
export const personProcesses = (id: string) =>
  brain.processes.filter(
    (p) => (p.people ?? []).includes(id) || p.owner === id,
  );
