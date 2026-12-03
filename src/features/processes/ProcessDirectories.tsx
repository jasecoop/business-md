import { ReferenceText } from "../references/ReferenceText";
import { useState } from "react";
import { ArrowRight, Search, Zap } from "lucide-react";
import { Input } from "@/components/ui/input";
import { companyName } from "@/lib/brain";
import { tools } from "../directory/directory-data";
import { automationRoute, processes } from "./process-data";
import "./processes.css";

export function Automations() {
  const [query, setQuery] = useState("");
  const automations = processes.flatMap((process) =>
    process.steps
      .filter((step) => step.step_type === "automation" && step.automation)
      .map((step) => ({
        process,
        step,
        toolNames: step.tools
          .map((id) => tools.find((tool) => tool.id === id)?.title ?? id)
          .join(", "),
      })),
  );
  const visible = automations.filter(({ process, step, toolNames }) =>
    `${step.title} ${step.summary} ${process.title} ${toolNames}`
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <section className="process-page">
      <div className="process-heading">
        <div>
          <h1>Automations</h1>
          <p>Automated tasks across your workflows.</p>
        </div>
        <span className="catalogue-badge">{companyName}</span>
      </div>
      <div className="process-search">
        <Search size={15} />
        <Input
          type="search"
          aria-label="Search automations"
          placeholder="Search automations, workflows or tools…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      {!!visible.length && (
        <>
          <p className="automation-list-count">
            {visible.length}{" "}
            {visible.length === 1 ? "automation" : "automations"}
          </p>
          <ul className="process-group-list">
            {visible.map(({ process, step, toolNames }) => (
              <li key={step.id}>
                <a
                  className="process-library-row"
                  href={automationRoute(process.id, step.id)}
                >
                  <Zap
                    size={18}
                    className="process-row-icon"
                    aria-hidden="true"
                  />
                  <div className="process-row-description">
                    <h3>
                      <ReferenceText text={step.title} links={false} />
                    </h3>
                    <p>
                      <ReferenceText text={process.title} links={false} />
                    </p>
                  </div>
                  <div className="process-row-person">
                    <span>{toolNames || "No tools specified"}</span>
                  </div>
                  <div className="process-row-state">
                    <span className="catalogue-badge">Demo only</span>
                    <small>Not connected</small>
                  </div>
                  <ArrowRight
                    size={16}
                    className="process-row-arrow"
                    aria-hidden="true"
                  />
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
      {!visible.length && (
        <p className="catalogue-empty">
          {automations.length
            ? "No matching automations."
            : "No automated tasks defined yet."}
        </p>
      )}
    </section>
  );
}

export { AgentEntry as Agents } from "./AgentEntry";
