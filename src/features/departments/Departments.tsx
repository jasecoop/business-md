import { ReferenceText } from "../references/ReferenceText";
import { useState, type CSSProperties } from "react";
import { ArrowLeft, ArrowRight, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import brain, { companyName } from "../../lib/brain";
import { processHref } from "../processes/process-navigation";
import "./departments.css";

export function Departments() {
  const [query, setQuery] = useState("");
  const departments = brain.groups.filter((g) =>
    g.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const processes = brain.processes.filter(
    (p) => p.process_role !== "company-root",
  );
  const unassigned = processes.filter((p) => !p.group);
  return (
    <section className="departments-page">
      <header className="departments-heading">
        <h1>Departments</h1>
        <span className="catalogue-badge">{companyName}</span>
      </header>
      <p className="departments-description">
        The departments responsible for your company’s work.
      </p>
      <div className="department-search">
        <Search size={16} />
        <Input
          aria-label="Search departments"
          placeholder="Search departments…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className="department-directory">
        {departments.map((department) => {
          const assigned = processes.filter((p) => p.group === department.id);
          const people = brain.people.filter((p) => p.group === department.id);
          const objects = brain.objects.filter(
            (o) => o.group === department.id,
          );
          return (
            <section
              className="department-directory-card"
              key={department.id}
              style={
                { "--department-color": department.color } as CSSProperties
              }
            >
              <header>
                <span className="department-swatch" />
                <h2>{department.name}</h2>
              </header>
              <p className="department-counts">
                {assigned.length} processes · {people.length} people ·{" "}
                {objects.length} objects
              </p>
              {assigned.length ? (
                <ul>
                  {assigned.map((p) => (
                    <li key={p.id}>
                      <a href={processHref(p.id)}>
                        <ReferenceText text={p.title} links={false} />
                        <ArrowRight size={14} />
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="department-empty">No processes assigned yet.</p>
              )}
            </section>
          );
        })}
      </div>
      {!departments.length && (
        <p className="department-empty">No departments match your search.</p>
      )}
      {!!unassigned.length && !query && (
        <details className="department-unassigned">
          <summary>{unassigned.length} processes without a department</summary>
          <ul>
            {unassigned.map((p) => (
              <li key={p.id}>
                <a href={processHref(p.id)}>
                  <ReferenceText text={p.title} links={false} />
                </a>
              </li>
            ))}
          </ul>
        </details>
      )}
      <a className="department-back" href="#/processes">
        <ArrowLeft size={14} /> Back to Process Map
      </a>
    </section>
  );
}
