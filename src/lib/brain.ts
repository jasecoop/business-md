import type { AgentProfile } from "../features/agents/agent-types";
import type { WorkItem } from "../features/activity/activity-types";
import type { Lifecycle } from "../features/processes/lifecycle-types";
import demo from "../generated/brain.json" with { type: "json" };
import type { ObjectSources } from "../features/intelligence/sources-model";
import type { Overview } from "../features/overview/overview-types";
type Tool = {
  resourceType?: "tool" | "skill" | "asset";
  id: string;
  title: string;
  summary: string;
  url: string;
  body: string;
  source: string;
  status: string;
};
type Person = {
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
type Process = Omit<
  (typeof demo.processes)[number],
  | "tools"
  | "steps"
  | "example"
  | "lifecycle"
  | "process_role"
  | "owner"
  | "group"
> & {
  owner: string | null;
  group?: string | null;
  process_role?: "company-root" | "process";
  lifecycle?: Lifecycle;
  tools: string[];
  definition_stage?: string;
  people?: string[];
  cadence?: string;
  example?: boolean;
  steps: (Omit<
    (typeof demo.processes)[number]["steps"][number],
    "automation" | "tools" | "approval_required"
  > & {
    tools: string[];
    approval_required: boolean;
    automation: {
      mode: "demo";
      trigger: string;
      operation: string;
      result: string;
      on_failure: string;
    } | null;
  })[];
};
type AgentState = Omit<typeof demo.agent, "work"> & {
  work: WorkItem[];
};
export type Brain = Omit<
  typeof demo,
  | "tools"
  | "people"
  | "processes"
  | "overview"
  | "agent"
  | "agents"
  | "intelligence"
> & {
  intelligence?: { sources: ObjectSources[] };
  agent: AgentState;
  agents: AgentProfile[];
  overview: Overview | null;
  presentation?: {
    layoutRevision: string;
    notice: string;
    initialMinZoom?: number;
  };
  tools: Tool[];
  people: Person[];
  processes: Process[];
};
let brain = demo as Brain;
export let companyId = "footwear-example";
export let companyName = "Footwear example";
export let hosted = false;
export let toolsOnly = false;
export let companies = [{ id: companyId, name: companyName }];
export const scopedKey = (key: string) => `${key}:${companyId}`;
export const snapshotUrl = () =>
  `/api/brain/snapshot?company=${encodeURIComponent(companyId)}`;
export async function refreshCompanySnapshot() {
  const requestedCompany = companyId;
  const response = await fetch(snapshotUrl(), { cache: "no-store" });
  if (!response.ok)
    throw new Error(
      "Could not update Activity. Try refreshing the action list.",
    );
  const next = (await response.json()) as Brain & { company: string };
  if (companyId !== requestedCompany || next.company !== requestedCompany)
    throw new Error("The company changed while updating Activity.");
  brain = next;
  return next;
}
export async function loadCompany() {
  const requested = new URLSearchParams(window.location.search).get("company");
  let saved: string | null = null;
  try {
    saved = localStorage.getItem("control-station.company");
  } catch {
    /* URL remains available. */
  }
  companyId = requested ?? saved ?? "footwear-example";
  const response = await fetch("/api/companies");
  if (
    !response.ok ||
    !response.headers.get("content-type")?.includes("application/json")
  ) {
    if (companyId !== "footwear-example")
      throw new Error(
        "This company is available on the local development server. Start npm run dev and reload.",
      );
    return;
  }
  companies = await response.json();
  hosted = companies.some((c) => "revision" in c);
  const selected = companies.find((c) => c.id === companyId);
  if (hosted && !selected) {
    window.location.replace("/stations.html");
    throw new Error("Opening company stations.");
  }
  if (!selected)
    throw new Error(
      "Company not found. Choose a registered company using the company URL.",
    );
  companyName = selected.name;
  const snapshot = await fetch(snapshotUrl());
  if (!snapshot.ok)
    throw new Error(
      (await snapshot.json()).error ?? "Could not load company files.",
    );
  const next = await snapshot.json();
  if (next.company !== companyId)
    throw new Error(
      "The returned workspace does not match the selected company.",
    );
  toolsOnly = next.access === "tools";
  brain = next as Brain;
}
// After a rename, show the new name without reloading.
export function setCompanyName(name: string) {
  companyName = name;
  companies = companies.map((c) => (c.id === companyId ? { ...c, name } : c));
}
export function switchCompany(id: string) {
  if (!companies.some((c) => c.id === id) || id === companyId) return;
  try {
    localStorage.setItem("control-station.company", id);
  } catch {
    /* URL persists this selection. */
  }
  const url = new URL(window.location.href);
  url.searchParams.set("company", id);
  url.hash = "/processes";
  window.location.assign(url);
}
export { brain as default };
