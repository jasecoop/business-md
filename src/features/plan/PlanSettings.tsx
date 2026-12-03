import { Loader } from "@/components/ui/loader";
import { useState } from "react";
import { ArrowUpRight, Check, KeyRound, Lock, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  featureLabels,
  removeProviderKey,
  upgradeUrl,
  usePlan,
  type Feature,
  type FeatureState,
} from "@/lib/plan";
import { KeyForm } from "./FeatureGate";
import "./plan.css";

const stateLabel: Record<FeatureState, string> = {
  enabled: "Available",
  needs_key: "Needs your key",
  upgrade_required: "Paid plan",
  quota_exhausted: "Allowance used",
  admin_only: "Admins only",
};

export default function PlanSettings() {
  const { plan, error } = usePlan();
  const [message, setMessage] = useState("");
  if (!plan)
    return (
      <section className="plan-settings">
        {error ? <p role="alert" className="plan-error">{error}</p> : <Loader label="Loading your plan" />}
      </section>
    );
  const free = plan.plan === "free";
  return (
    <section className="plan-settings">
      <span className="plan-gate-eyebrow">Settings</span>
      <h1>Plan & keys</h1>
      <p className="plan-subtitle">
        {free
          ? "You're on Free: Control Station runs on this computer with your company files and your own provider keys."
          : plan.plan === "paid"
            ? "You're on Paid: hosted workspace with managed Jev decisions, managed app connections and team invitations."
            : "This workspace's Paid plan is inactive. Records stay readable; managed decisions, app calls and invitations are paused."}
      </p>

      <h2>Features</h2>
      <ul className="plan-features">
        {(Object.keys(featureLabels) as Feature[]).map((f) => {
          const s = plan.features[f].state;
          return (
            <li key={f} data-state={s}>
              {s === "enabled" ? <Check aria-hidden /> : <Lock aria-hidden />}
              <span>{featureLabels[f]}</span>
              <small>{stateLabel[s]}</small>
            </li>
          );
        })}
      </ul>

      {plan.keys && (
        <>
          <h2>Your provider keys</h2>
          <p className="plan-subtitle">
            Keys stay in this computer's private Control Station store. They are
            never written to company Markdown, exports or the browser bundle.
            Jev decisions send only the selected excerpts to TypeSafe.
          </p>
          {(["typesafe", "composio"] as const).map((id) => {
            const key = plan.keys![id];
            return (
              <div className="plan-key" key={id}>
                <div>
                  <h3>
                    <KeyRound size={16} aria-hidden /> {key.label}
                  </h3>
                  <p>
                    {id === "typesafe"
                      ? "Unlocks Activity and Memory decisions."
                      : "Unlocks app connections for your assistants."}{" "}
                    <a href={key.setupUrl} target="_blank" rel="noreferrer">
                      Get a key <ArrowUpRight size={13} />
                    </a>
                  </p>
                </div>
                {key.configured ? (
                  <div className="plan-key-set">
                    <span>
                      Saved {key.hint}
                      {key.checkedAt && ` · checked ${new Date(key.checkedAt).toLocaleDateString()}`}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={async () => {
                        try {
                          await removeProviderKey(id);
                          setMessage(`${key.label} key removed.`);
                        } catch (e) {
                          setMessage(e instanceof Error ? e.message : "Could not remove the key.");
                        }
                      }}
                    >
                      Remove
                    </Button>
                  </div>
                ) : (
                  <KeyForm provider={id} onSaved={() => setMessage(`${key.label} key saved.`)} />
                )}
              </div>
            );
          })}
          {message && <p role="status">{message}</p>}
        </>
      )}

      {plan.usage && (
        <>
          <h2>This month's usage</h2>
          {(["jev_tokens", "tool_calls"] as const).map((m) => {
            const u = plan.usage![m];
            const pct = Math.min(100, Math.round((u.used / Math.max(1, u.limit)) * 100));
            return (
              <div className="plan-meter" key={m}>
                <div>
                  <span>{m === "jev_tokens" ? "Jev decisions (input tokens)" : "App connection calls"}</span>
                  <small>
                    {u.used.toLocaleString()} of {u.limit.toLocaleString()} · {u.period}
                  </small>
                </div>
                <div className="plan-meter-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                  <span style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </>
      )}

      {plan.plan !== "paid" && (
        <div className="plan-gate-option plan-gate-paid plan-upsell">
          <h2>
            <Sparkles size={18} aria-hidden /> Control Station Paid
          </h2>
          <ul>
            <li>Company data stored in a hosted workspace</li>
            <li>Managed Jev decisions — no TypeSafe key needed</li>
            <li>Managed app connections — no Composio key needed</li>
            <li>Invite your team as admins or members</li>
          </ul>
          {upgradeUrl ? (
            <Button nativeButton={false} render={<a href={upgradeUrl} target="_blank" rel="noreferrer" />}>
              Upgrade <ArrowUpRight />
            </Button>
          ) : (
            <p className="plan-subtitle">Hosted sign-up isn't open on this installation yet.</p>
          )}
        </div>
      )}
    </section>
  );
}
