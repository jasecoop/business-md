export type AgentProfile = {
  id: string;
  title: string;
  summary: string;
  status: "draft" | "active" | "archived";
  owner: string | null;
  group: string | null;
  role: "coordinator" | "specialist";
  origin: "user" | "system";
  processes: string[];
  tools: string[];
  body: string;
  source: string;
  updated: string;
};
