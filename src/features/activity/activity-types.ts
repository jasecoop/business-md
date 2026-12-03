export type WorkEvent = {
  id: string;
  kind: string;
  summary: string;
  time: string;
  actor: string;
  path: string;
};
export type WorkResource = {
  kind: "agent" | "skill" | "tool" | "asset";
  id: string | null;
  title: string;
  contribution: string;
  evidence: string;
};
export type WorkItem = {
  resources?: WorkResource[];
  people?: string[];
  area?: string | null;
  displayTitle?: string | null;
  summary?: string | null;
  parentId?: string | null;
  mappingSource?: string | null;
  clarification?: {
    confirmed: boolean;
    confirmation_note: string;
    questions: { id: string; question: string; answer: string }[];
  } | null;
  agents?: string[];
  prompts?: { body: string; time: string; path: string; id?: string }[];
  id: string;
  title: string;
  target: string | null;
  process: string | null;
  sourceRevision: string;
  state: string;
  stage: number | null;
  reason: string;
  path: string;
  body: string;
  created: string;
  updated: string;
  attention: string | null;
  draft: {
    title: string;
    summary: string;
    body: string;
    status: "draft" | "adopted" | "dismissed";
    process: string | null;
    path: string;
    updated: string;
  } | null;
  outputs: { stage: number; title: string; body: string; path: string }[];
  events: WorkEvent[];
};
