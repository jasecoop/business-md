import { ArrowLeft, ArrowRight, Zap } from "lucide-react";
import { DefinitionText, Source } from "../catalogue/DefinitionContent";
import { tools } from "../directory/directory-data";
import { automationRoute, type Process } from "./process-data";

export function AutomationDetail({
  process,
  stepId,
}: {
  process: Process;
  stepId?: string;
}) {
  const step = process.steps.find((s) => s.id === stepId);
  const automation = step?.automation;
  const flow = `#/processes/${process.id}/flow`;
  if (!step || !automation)
    return (
      <section className="process-page">
        <a className="process-back" href={flow}>
          <ArrowLeft size={14} />
          Back to flow
        </a>
        <h1>Automation not found</h1>
      </section>
    );
  const opportunity = step.step_type === "automation-proposal";
  return (
    <section className="process-page">
      <a className="process-back" href={flow}>
        <ArrowLeft size={14} />
        {process.title} · Back to flow
      </a>
      <div className="process-heading">
        <div>
          <div className="process-title">
            <Zap size={24} />
            <h1>{step.title}</h1>
          </div>
          <p>
            {opportunity ? "Automation opportunity" : "Automation"} ·{" "}
            {step.responsible}
          </p>
        </div>
        <span className="catalogue-badge">
          {opportunity ? "Proposed" : "Demo only"}
        </span>
      </div>
      <p className="process-example-notice">
        {opportunity
          ? "An opportunity to explore"
          : "An illustrative automation"}{" "}
        · No connected runner, live execution or external sending.
      </p>
      <div className="automation-detail-grid">
        <div>
          <section className="procedure-card">
            <h2>How it would work</h2>
            <dl>
              {[
                ["Starts when", automation.trigger],
                ["Work performed", automation.operation],
                ["Produces", automation.result],
                ["If something goes wrong", automation.on_failure],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </section>
          <section className="procedure-card">
            <h2>Instructions</h2>
            <DefinitionText body={step.body} />
            <Source path={step.source} />
          </section>
        </div>
        <aside>
          <section className="procedure-card">
            <h2>Tools used</h2>
            <div className="process-step-tools">
              {step.tools.map((id) => (
                <a key={id} href={`#/tools/${id}`}>
                  {tools.find((t) => t.id === id)?.title ?? id}
                  <ArrowRight size={12} />
                </a>
              ))}
            </div>
          </section>
          <section className="procedure-card">
            <h2>Human approval in this flow</h2>
            {process.steps
              .filter((s) => s.approval_required)
              .map((s) => (
                <div key={s.id} className="automation-approval">
                  <strong>{s.title}</strong>
                  <p>{s.responsible}</p>
                  <p>{s.summary}</p>
                </div>
              ))}
            <a className="process-back" href={flow}>
              See approval routes <ArrowRight size={12} />
            </a>
          </section>
          <section className="procedure-card">
            <h2>Next in the flow</h2>
            {process.transitions
              .filter((e) => e.from === step.id)
              .map((e) => {
                const next = process.steps.find((s) => s.id === e.to)!;
                return (
                  <a
                    className="automation-next"
                    key={e.outcome}
                    href={
                      next.automation
                        ? automationRoute(process.id, next.id)
                        : flow
                    }
                  >
                    <small>{e.outcome.replaceAll("-", " ")}</small>
                    <span>
                      {next.title}
                      <ArrowRight size={12} />
                    </span>
                  </a>
                );
              })}
            {!step.outcomes.length && <p>End of this illustrative route.</p>}
          </section>
        </aside>
      </div>
    </section>
  );
}
