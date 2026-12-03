import brain, { companyName } from "../../lib/brain";
import { ProcessWorkspace } from "./Processes";
import type { Process } from "./process-data";

export function CompanyProcesses() {
  const existing = brain.processes.find(
    (p) => p.process_role === "company-root",
  );
  const used = new Set(
    brain.processes.flatMap((p) =>
      (p.lifecycle?.containers ?? []).flatMap((c) =>
        (c.references ?? []).map((r) => r.process),
      ),
    ),
  );
  const roots = brain.processes.filter((p) => !used.has(p.id));
  let mapId = "process.company-map";
  for (let i = 2; brain.processes.some((p) => p.id === mapId); i++)
    mapId = `process.company-map-${i}`;
  const virtual = {
    id: mapId,
    title: companyName,
    summary: "Explore how work moves through the company.",
    status: "draft",
    owner: null,
    source: "",
    body: "",
    process_role: "company-root",
    definition_stage: "discovery",
    object: "",
    state_property: "",
    related_objects: [],
    tools: [],
    people: [],
    entry: "",
    terminals: [],
    steps: [],
    transitions: [],
    purpose: "Connect the company's process definitions.",
    trigger: {
      kind: "manual",
      description: "Explore or update the company process map.",
    },
    prerequisites: "",
    exceptions: "",
    controls: "",
    clarification: "",
    cadence: "",
    sipoc: { suppliers: [], inputs: [], outputs: [], customers: [] },
    lifecycle: {
      version: 1,
      notes: "Company navigation; no process execution is implied.",
      containers: [
        {
          id: "company",
          title: companyName,
          parent: null,
          object: null,
          state_property: null,
          notes: "",
          states: [],
          transitions: [],
          references: roots.map((p, i) => ({
            id: `ref-${i + 1}`,
            process: p.id,
            position: { x: (i % 3) * 448, y: Math.floor(i / 3) * 288 },
          })),
          handoffs: [],
        },
      ],
    },
  } as Process;
  return (
    <ProcessWorkspace
      key={existing?.id ?? "new-company-map"}
      id={existing?.id ?? virtual.id}
      processOverride={existing ?? virtual}
      create={!existing}
    />
  );
}
