export type CanvasPosition = { x: number; y: number };
export type LifecycleState = {
  position?: CanvasPosition;
  value: string;
  label: string;
  initial: boolean;
  terminal: boolean;
};
export type ObjectMention = { object: string; label: string };
export type ProcessReference = {
  id: string;
  process: string;
  position?: CanvasPosition;
};
export type ProcessHandoff = {
  id: string;
  title: string;
  from: string;
  to: string;
  kind: "handoff" | "feedback" | "information";
  object: string | null;
  notes: string;
};
export type LifecycleTransition = {
  mentions?: ObjectMention[];
  handles?: {
    input?: [
      "left" | "right" | "top" | "bottom",
      "left" | "right" | "top" | "bottom",
    ];
    output?: [
      "left" | "right" | "top" | "bottom",
      "left" | "right" | "top" | "bottom",
    ];
  };
  position?: CanvasPosition;
  id: string;
  title: string;
  from: string | null;
  to: string | null;
  action: string | null;
  step: string | null;
  trigger: "manual" | "automatic" | "external";
  notes: string;
  // Tool record IDs this step uses (for example HubSpot, Gmail).
  tools?: string[];
};
export type StartEvent =
  | { kind: "manual" | "parent" }
  | {
      kind: "schedule";
      frequency: "daily" | "weekly" | "monthly";
      time: string;
      timezone: string;
      weekday: number;
      day: number;
    }
  | {
      kind: "object-change";
      object: string;
      property: string;
      value: string | null;
    }
  | { kind: "process"; process: string; signal: "completed" | "handoff" }
  | { kind: "external"; source: string; event: string };
export type ProcessStart = {
  id: string;
  event: StartEvent;
  target: string | null;
  position?: CanvasPosition;
  handles?: [
    "left" | "right" | "top" | "bottom",
    "left" | "right" | "top" | "bottom",
  ];
};
export type ProcessContainer = {
  starts?: ProcessStart[];
  references?: ProcessReference[];
  handoffs?: ProcessHandoff[];
  position?: CanvasPosition;
  id: string;
  title: string;
  object: string | null;
  state_property: string | null;
  parent: string | null;
  notes: string;
  states: LifecycleState[];
  transitions: LifecycleTransition[];
  issues?: string[];
};
export type Lifecycle = {
  version: number;
  notes: string;
  containers: ProcessContainer[];
};
export const emptyLifecycle = (): Lifecycle => ({
  version: 1,
  notes: "",
  containers: [],
});
