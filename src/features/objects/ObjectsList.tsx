import brain from "../../lib/brain.ts";
import type { CSSProperties } from "react";
import { ObjectCard } from "./ObjectCard";
import { groups, objects } from "./map-model";
import "./objects.css";
import { WorkspaceNote } from "../workspace/WorkspaceNote";
import { EditorButton } from "../editor/DefinitionEditor";

export function ObjectsList() {
  return (
    <section className="objects-page objects-directory" aria-label="Objects">
      <header className="objects-heading veroni-page-heading">
        <div className="veroni-page-title">
          <h1>Objects</h1>
          <span>{objects.length} objects</span>
        </div>
        <div className="veroni-heading-actions">
          <EditorButton kind="object" />
          <WorkspaceNote text={brain.presentation?.notice} />
        </div>
      </header>
      <div className="objects-directory-groups" aria-label="Business objects">
        {!objects.length && (
          <section className="objects-directory-group">
            <h2>No objects yet</h2>
            <p>Add the first building block of this company with New object.</p>
          </section>
        )}
        {groups.map((group) => {
          const members = objects.filter((object) => object.group === group.id);
          return (
            <section
              key={group.id}
              className="objects-directory-group"
              aria-labelledby={`group-${group.id}`}
              style={{ "--group-color": group.color } as CSSProperties}
            >
              <div className="objects-directory-group-heading">
                <span className="map-group-dot" aria-hidden="true" />
                <h2 id={`group-${group.id}`}>{group.name}</h2>
                <span>
                  {members.length} {members.length === 1 ? "object" : "objects"}
                </span>
              </div>
              <ul className="objects-directory-grid">
                {members.map((object) => (
                  <li key={object.id}>
                    <a
                      className="object-directory-link"
                      href={`#/business-map/objects/${object.id}/overview`}
                      aria-label={`Open ${object.name}`}
                    >
                      <ObjectCard object={object} />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </section>
  );
}
