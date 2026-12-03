import {
  Bot,
  WandSparkles,
  Wrench,
  Layers,
  ChevronDown,
  ArrowUpRight,
} from "lucide-react";
import brain from "@/lib/brain";
import type { WorkItem, WorkResource } from "./activity-types";

const categories = [
  { kind: "agent", title: "Agents", icon: Bot },
  { kind: "skill", title: "Skills", icon: WandSparkles },
  { kind: "tool", title: "Tools", icon: Wrench },
  { kind: "asset", title: "Assets", icon: Layers },
] as const;
export function resourceLink(resource: WorkResource) {
  if (!resource.id) return null;
  return resource.kind === "agent"
    ? `#/processes/agents?agent=${encodeURIComponent(resource.id)}`
    : `#/${resource.kind === "tool" ? "tools" : resource.kind === "skill" ? "skills" : "assets"}/${encodeURIComponent(resource.id)}`;
}
export function WorkResources({ work }: { work: WorkItem }) {
  const used = work.resources ?? [];
  const selected = (work.agents ?? []).filter(
    (id) => !used.some((r) => r.kind === "agent" && r.id === id),
  );
  return (
    <section
      className="work-resources-panel"
      aria-labelledby="work-resources-title"
    >
      <div className="work-section-heading">
        <h3 id="work-resources-title">Resources used</h3>
        <span>
          {used.length ? `${used.length} recorded` : "Usage not yet recorded"}
        </span>
      </div>
      <p className="work-section-note">
        What helped with this work, and how it was used.
      </p>
      <div className="work-resource-groups">
        {categories.map(({ kind, title, icon: Icon }) => {
          const items = used.filter((r) => r.kind === kind);
          const selectedAgents = kind === "agent" ? selected : [];
          return (
            <details key={kind} className="work-resource-group">
              <summary>
                <Icon size={15} />
                <span>{title}</span>
                <span className="work-resource-names">
                  {items.length
                    ? items.map((r) => r.title).join(" · ")
                    : selectedAgents.length
                      ? `${selectedAgents.length} ${selectedAgents.length === 1 ? "profile" : "profiles"} selected`
                      : "None recorded"}
                </span>
                <ChevronDown size={14} />
              </summary>
              <div className="work-resource-items">
                {items.map((resource) => (
                  <div
                    className="work-resource-entry"
                    key={resource.id ?? resource.title}
                  >
                    {resourceLink(resource) ? (
                      <a href={resourceLink(resource)!}>
                        {resource.title}
                        <ArrowUpRight size={13} />
                      </a>
                    ) : (
                      <strong>{resource.title}</strong>
                    )}
                    <p>{resource.contribution}</p>
                    <details className="work-resource-source">
                      <summary>Source evidence</summary>
                      <p>{resource.evidence}</p>
                    </details>
                  </div>
                ))}
                {selectedAgents.map((id) => (
                  <div className="work-resource-entry" key={id}>
                    <a
                      href={`#/processes/agents?agent=${encodeURIComponent(id)}`}
                    >
                      {brain.agents.find((a) => a.id === id)?.title ?? id}
                      <ArrowUpRight size={13} />
                    </a>
                    <p>
                      Role instructions selected for this task. Their use has
                      not yet been recorded.
                    </p>
                  </div>
                ))}
                {!items.length && !selectedAgents.length && (
                  <p>
                    No {title.toLowerCase()} have been recorded for this work
                    item.
                  </p>
                )}
              </div>
            </details>
          );
        })}
      </div>
    </section>
  );
}
