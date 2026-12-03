import { Loader } from "@/components/ui/loader";
import { useState, type ReactNode } from "react";
import "./plan.css";
import { ArrowUpRight, KeyRound, Lock, Sparkles, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  featureLabels,
  saveProviderKey,
  upgradeUrl,
  usePlan,
  type Feature,
} from "@/lib/plan";

const pitch: Record<Feature, { title: string; body: string; paid: string[] }> = {
  activity: {
    title: "See your work as it happens",
    body: "Activity records each piece of work and uses Jev to file follow-ups under the right work item instead of creating duplicates.",
    paid: ["Managed Jev decisions with a monthly allowance", "Work stored in your hosted workspace", "Invite your team"],
  },
  memory: {
    title: "Company memory that files itself",
    body: "Jev decides where new knowledge belongs, whether it is lasting, and whether a person should approve it before it becomes company memory.",
    paid: ["Managed Jev decisions with a monthly allowance", "Memory stored in your hosted workspace", "Invite your team"],
  },
  tools: {
    title: "Connect your apps to your AI",
    body: "App connections let your assistants act in Gmail, Slack, HubSpot and more, using each person's own account.",
    paid: ["Managed app connections with a monthly allowance", "Company-wide tool access by department", "Invite your team"],
  },
  invites: {
    title: "Work together in Control Station",
    body: "Invite colleagues as admins or members of a shared, hosted workspace.",
    paid: ["Admin and member roles", "Managed Jev and app connections", "Hosted company data"],
  },
};

function UpgradeButton({ label = "Upgrade to Paid" }: { label?: string }) {
  return upgradeUrl ? (
    <Button nativeButton={false} render={<a href={upgradeUrl} target="_blank" rel="noreferrer" />}>
      <Sparkles /> {label} <ArrowUpRight />
    </Button>
  ) : (
    <Button nativeButton={false} render={<a href="#/settings/plan" />}>
      <Sparkles /> {label}
    </Button>
  );
}

export function KeyForm({
  provider,
  onSaved,
}: {
  provider: "typesafe" | "composio";
  onSaved?: () => void;
}) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const label = provider === "typesafe" ? "TypeSafe API key" : "Composio API key";
  return (
    <form
      className="plan-key-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
          await saveProviderKey(provider, value);
          setValue("");
          onSaved?.();
        } catch (err) {
          setError(err instanceof Error ? err.message : "The key could not be saved.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        <span>{label}</span>
        <Input
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Paste your key"
        />
      </label>
      <Button type="submit" variant="outline" disabled={busy || value.trim().length < 16}>
        <KeyRound /> {busy ? (provider === "typesafe" ? "Checking…" : "Saving…") : "Save key"}
      </Button>
      {error && <p role="alert" className="plan-error">{error}</p>}
    </form>
  );
}

export function UpgradePrompt({ feature }: { feature: Feature }) {
  const { plan } = usePlan();
  const status = plan?.features[feature];
  const copy = pitch[feature];
  const provider = status?.provider;
  const key = provider ? plan?.keys?.[provider] : undefined;
  if (status?.state === "quota_exhausted")
    return (
      <section className="plan-gate" aria-labelledby="plan-gate-title">
        <span className="plan-gate-icon"><Lock /></span>
        <h1 id="plan-gate-title">This month's allowance is used</h1>
        <p>
          {featureLabels[feature]} decisions are paused until next month. Your
          records and drafts are kept, and Settings and export remain available.
        </p>
        <Button variant="outline" nativeButton={false} render={<a href="#/settings/plan" />}>See usage</Button>
      </section>
    );
  if (status?.state === "admin_only")
    return (
      <section className="plan-gate" aria-labelledby="plan-gate-title">
        <span className="plan-gate-icon"><Users /></span>
        <h1 id="plan-gate-title">Ask an admin</h1>
        <p>Only workspace admins can invite people.</p>
      </section>
    );
  return (
    <section className="plan-gate" aria-labelledby="plan-gate-title">
      <span className="plan-gate-icon"><Sparkles /></span>
      <span className="plan-gate-eyebrow">
        {plan?.plan === "lapsed" ? "Paid plan inactive" : "Available on Paid"}
      </span>
      <h1 id="plan-gate-title">{copy.title}</h1>
      <p>{copy.body}</p>
      <div className="plan-gate-options">
        <div className="plan-gate-option plan-gate-paid">
          <h2>Control Station Paid</h2>
          <ul>
            {copy.paid.map((line) => <li key={line}>{line}</li>)}
          </ul>
          <UpgradeButton />
        </div>
        {status?.state === "needs_key" && provider && (
          <div className="plan-gate-option">
            <h2>Stay on Free with your own key</h2>
            <p>
              {feature === "tools" ? "Add a Composio key" : "Add a TypeSafe key for Jev"}.
              It stays on this computer and is never written to company files.{" "}
              <a href={key?.setupUrl} target="_blank" rel="noreferrer">
                Get a key <ArrowUpRight size={13} />
              </a>
            </p>
            <KeyForm provider={provider} />
          </div>
        )}
      </div>
    </section>
  );
}

// Renders the feature when the plan allows it, otherwise the upgrade prompt.
export function FeatureGate({ feature, children }: { feature: Feature; children: ReactNode }) {
  const { plan, error } = usePlan();
  if (!plan)
    return error ? (
      <p role="alert" className="plan-error">{error}</p>
    ) : (
      <Loader label="Checking your plan" />
    );
  return plan.features[feature]?.state === "enabled" ? <>{children}</> : <UpgradePrompt feature={feature} />;
}

// Small inline badge for navigation items that need an upgrade or a key.
export function useLocked(feature: Feature) {
  const { plan } = usePlan();
  return !!plan && plan.features[feature]?.state !== "enabled";
}
