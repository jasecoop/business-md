export type ActivityTask = {
  id: string;
  title: string;
  details: string;
  actor: string;
  status: "needs-input" | "in-progress" | "queued" | "completed";
  time: string;
  assigned_to: string[];
  flag_reason?: string;
  workflow: string;
  step?: string;
};
export type SalesWeek = {
  start: string;
  end: string;
  label: string;
  leads: number;
  won: number;
  lost: number;
};
export type Overview = {
  data_mode: "illustrative";
  as_of: string;
  sales_weeks: SalesWeek[];
  opportunity_stages: { title: string; count: number }[];
  tasks: ActivityTask[];
  source: string;
};
