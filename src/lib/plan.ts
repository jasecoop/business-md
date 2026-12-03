// What the current workspace's plan allows. Self-hosted Free reports which of
// the user's own keys are configured; the hosted Paid plan reports server-side
// entitlements and monthly allowance. The server enforces both: this store
// only decides what to show.
import { useSyncExternalStore } from "react";
import { companyId, hosted } from "@/lib/brain";

export type Feature = "activity" | "memory" | "tools" | "invites";
export type FeatureState =
  | "enabled"
  | "needs_key"
  | "upgrade_required"
  | "quota_exhausted"
  | "admin_only";
export type ProviderKey = {
  label: string;
  setupUrl: string;
  configured: boolean;
  hint: string | null;
  checkedAt: string | null;
};
export type Plan = {
  edition: "self-hosted" | "hosted";
  plan: "free" | "paid" | "lapsed";
  features: Record<
    Feature,
    { state: FeatureState; provider?: "typesafe" | "composio"; reason?: string }
  >;
  keys?: Record<"typesafe" | "composio", ProviderKey>;
  usage?: Record<
    "jev_tokens" | "tool_calls",
    { used: number; limit: number; period: string }
  >;
};
type Snapshot = { plan: Plan | null; error: string; loading: boolean };

// Where "Upgrade" leads. Hosted sign-up is configured per deployment.
export const upgradeUrl: string | undefined =
  import.meta.env.VITE_UPGRADE_URL || undefined;

// A static build without the local service behaves like a fresh Free install.
const offline: Plan = {
  edition: "self-hosted",
  plan: "free",
  features: {
    activity: { state: "needs_key", provider: "typesafe" },
    memory: { state: "needs_key", provider: "typesafe" },
    tools: { state: "needs_key", provider: "composio" },
    invites: { state: "upgrade_required" },
  },
};

let snapshot: Snapshot = { plan: null, error: "", loading: false };
const listeners = new Set<() => void>();
const emit = (next: Partial<Snapshot>) => {
  snapshot = { ...snapshot, ...next };
  listeners.forEach((l) => l());
};
const planUrl = () =>
  hosted ? `/api/plan?company=${encodeURIComponent(companyId)}` : "/api/plan";

export async function refreshPlan() {
  emit({ loading: true, error: "" });
  try {
    const response = await fetch(planUrl(), { cache: "no-store" });
    if (
      !response.ok ||
      !response.headers.get("content-type")?.includes("application/json")
    ) {
      if (!hosted && response.status === 404) return emit({ plan: offline, loading: false });
      throw new Error(
        (await response.json().catch(() => null))?.error ??
          "Could not load your plan.",
      );
    }
    emit({ plan: (await response.json()) as Plan, loading: false });
  } catch (e) {
    emit({
      loading: false,
      error: e instanceof Error ? e.message : "Could not load your plan.",
    });
  }
}

export function usePlan() {
  const value = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      if (!snapshot.plan && !snapshot.loading && !snapshot.error) void refreshPlan();
      return () => listeners.delete(l);
    },
    () => snapshot,
  );
  return value;
}

async function keyRequest(method: "POST" | "DELETE", body: object) {
  const response = await fetch("/api/settings/keys", {
    method,
    headers: {
      "content-type": "application/json",
      "x-control-station": "1",
    },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error ?? "The key could not be saved.");
  emit({ plan: data as Plan });
  return data as Plan;
}
export const saveProviderKey = (provider: "typesafe" | "composio", key: string) =>
  keyRequest("POST", { provider, key });
export const removeProviderKey = (provider: "typesafe" | "composio") =>
  keyRequest("DELETE", { provider });

export const featureLabels: Record<Feature, string> = {
  activity: "Activity",
  memory: "Memory",
  tools: "App connections",
  invites: "Team invitations",
};
