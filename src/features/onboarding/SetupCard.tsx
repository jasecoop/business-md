import { useEffect, useState } from "react";
import { ArrowRight, ListChecks, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { companyId, companyName } from "@/lib/brain";
import { mapperApi, toolsApi } from "./onboarding-api";
import { dismissKey, progressKey, setupCard } from "./setup-card";
import "./setup-card.css";

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

// "Finish setting up {name}" at the top of Activity, for a company with no
// Business Mapper brief and no saved tools yet.
export function SetupCard() {
  const [data, setData] = useState<{
    brief: { business: string; questions: string[] } | null;
    tools: unknown[] | null;
  }>({ brief: null, tools: null });
  const [dismissed, setDismissed] = useState(
    () => read(dismissKey(companyId)) === "1",
  );
  useEffect(() => {
    if (dismissed) return;
    let live = true;
    void Promise.all([
      mapperApi.get().then(
        (s) => s.input,
        () => null,
      ),
      toolsApi.list().then(
        (d) => d.tools,
        () => null,
      ),
    ]).then(([brief, tools]) => live && setData({ brief, tools }));
    return () => {
      live = false;
    };
  }, [dismissed]);
  let step: string | null = null;
  try {
    step = JSON.parse(read(progressKey(companyId)) ?? "null")?.step ?? null;
  } catch {
    // Ignore unreadable progress.
  }
  const card = setupCard({ ...data, dismissed, step });
  if (!card) return null;
  const dismiss = () => {
    try {
      localStorage.setItem(dismissKey(companyId), "1");
    } catch {
      // Hide it for now even if it can't be remembered.
    }
    setDismissed(true);
  };
  return (
    <section className="setup-card" aria-labelledby="setup-card-title">
      <span className="setup-card-mark" aria-hidden="true">
        <ListChecks size={18} />
      </span>
      <div className="setup-card-text">
        <h2 id="setup-card-title">Finish setting up {companyName}</h2>
        <p>
          {card.resume
            ? `Pick up where you left off, at ${card.resume}.`
            : "Confirm your tasks, tools and important records and how they connect, then Claude Code builds your Control Station."}
        </p>
      </div>
      <Button
        nativeButton={false}
        render={<a href="#/onboarding" />}
        className="setup-card-go"
      >
        {card.resume ? "Continue setup" : "Get started"}
        <ArrowRight data-icon="inline-end" />
      </Button>
      <button
        type="button"
        className="setup-card-dismiss"
        aria-label="Dismiss"
        onClick={dismiss}
      >
        <X size={16} />
      </button>
    </section>
  );
}
