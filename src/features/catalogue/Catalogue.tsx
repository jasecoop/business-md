import { ReferenceText } from "../references/ReferenceText";
import { companyName } from "../../lib/brain.ts";
import { useRef, useState } from "react";
import { ArrowRight, Link2, Search, ShieldCheck, Zap } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import brain from "../../lib/brain.ts";
import { groups, objects } from "../objects/map-model";
import "../objects/objects.css";
import "./catalogue.css";
import { EditorButton } from "../editor/DefinitionEditor";
import { Source, DefinitionText } from "./DefinitionContent";

type CatalogueKind = "properties" | "link-types" | "actions";
const headings = {
  properties: {
    title: "Properties",
    description: "The fields that describe your business objects.",
  },
  "link-types": {
    title: "Link types",
    description: "The meaningful connections between your business objects.",
  },
  actions: {
    title: "Actions",
    description:
      "Define how business records can change, and what needs checking first.",
  },
};
const objectName = (id: string) => objects.find((o) => o.id === id)?.name ?? id;
const typeName = (type: string) => type.charAt(0).toUpperCase() + type.slice(1);
const cardinality = (value: string) => value.split("-").join(" ");

export function Catalogue({ kind }: { kind: CatalogueKind }) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const heading = headings[kind];
  const match = (...values: string[]) =>
    values.join(" ").toLowerCase().includes(query.trim().toLowerCase());
  const inGroup = (objectId: string) =>
    !group || objects.find((o) => o.id === objectId)?.group === group;
  const properties = brain.properties.filter(
    (p) =>
      (!group || p.usedBy.some((use) => inGroup(use.object))) &&
      match(
        p.name,
        p.id,
        p.type,
        p.description,
        ...p.usedBy.flatMap((use) => [objectName(use.object), use.property]),
      ),
  );
  const links = brain.relationships.filter(
    (link) =>
      (inGroup(link.from) || inGroup(link.to)) &&
      match(
        link.label,
        link.id,
        link.description,
        objectName(link.from),
        objectName(link.to),
        link.cardinality,
      ),
  );
  const actions = brain.actions.filter(
    (action) =>
      inGroup(action.object) &&
      match(
        action.name,
        action.id,
        action.description,
        objectName(action.object),
      ),
  );
  const count =
    kind === "properties"
      ? properties.length
      : kind === "link-types"
        ? links.length
        : actions.length;
  const total =
    kind === "properties"
      ? brain.properties.length
      : kind === "link-types"
        ? brain.relationships.length
        : brain.actions.length;
  const selectedProperty =
    kind === "properties"
      ? brain.properties.find((p) => p.id === selected)
      : undefined;
  const selectedLink =
    kind === "link-types"
      ? brain.relationships.find((link) => link.id === selected)
      : undefined;
  const selectedAction =
    kind === "actions"
      ? brain.actions.find((action) => action.id === selected)
      : undefined;
  const title =
    selectedProperty?.name ?? selectedLink?.label ?? selectedAction?.name;
  const description =
    selectedProperty?.description ??
    selectedLink?.description ??
    selectedAction?.description ??
    "";

  return (
    <section className="catalogue-page" aria-label={heading.title}>
      <div className="objects-heading">
        <div>
          <div className="flex items-center gap-3">
            <h1>{heading.title}</h1>
            <span className="objects-total">{total}</span>
          </div>
          <p>{heading.description}</p>
        </div>
        <div className="flex items-center gap-4">
          <EditorButton
            kind={
              kind === "properties"
                ? "local-property"
                : kind === "link-types"
                  ? "relationship"
                  : "action"
            }
            label={
              kind === "properties"
                ? "New property"
                : kind === "link-types"
                  ? "New link type"
                  : "New action"
            }
          />
          <span className="sample-label">
            <span />
            {companyName}
          </span>
        </div>
      </div>
      <div className="catalogue-content">
        <div className="catalogue-toolbar">
          <div className="catalogue-search">
            <Search size={15} aria-hidden="true" />
            <Input
              type="search"
              aria-label={`Search ${heading.title.toLowerCase()}`}
              placeholder={`Search ${heading.title.toLowerCase()}…`}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <select
            className="object-finder"
            aria-label="Filter by department"
            value={group}
            onChange={(event) => setGroup(event.target.value)}
          >
            <option value="">All departments</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
          <span className="catalogue-count" role="status">
            {count} of {total}
          </span>
        </div>
        {kind === "properties" && count > 0 && (
          <div className="catalogue-table-scroll">
            <table className="catalogue-table">
              <caption className="sr-only">
                Property definitions and the objects that use them
              </caption>
              <thead>
                <tr>
                  <th>Property</th>
                  <th>Type</th>
                  <th>Used by</th>
                  <th>Definition</th>
                </tr>
              </thead>
              <tbody>
                {properties.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <button
                        className="catalogue-name"
                        onClick={() => setSelected(p.id)}
                      >
                        {p.name}
                      </button>
                      <code>{p.id}</code>
                    </td>
                    <td>
                      <span className="catalogue-badge">
                        {typeName(p.type)}
                      </span>
                    </td>
                    <td>
                      <div className="catalogue-uses">
                        {p.usedBy.map((use) => (
                          <span
                            key={`${use.object}.${use.property}`}
                            title={`${use.property} · ${use.required ? "Required" : "Optional"}${use.primaryKey ? " · Primary key" : ""}`}
                          >
                            {objectName(use.object)}
                          </span>
                        ))}
                        {!p.usedBy.length && <span>Not used yet</span>}
                      </div>
                    </td>
                    <td>
                      <span
                        className={
                          p.shared ? "catalogue-shared" : "catalogue-muted"
                        }
                      >
                        {p.shared ? "Shared" : "Object-specific"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {kind === "link-types" && count > 0 && (
          <div className="catalogue-table-scroll">
            <table className="catalogue-table">
              <caption className="sr-only">
                Connections between business objects
              </caption>
              <thead>
                <tr>
                  <th>Link type</th>
                  <th>From</th>
                  <th>To</th>
                  <th>Cardinality</th>
                  <th>Backing property</th>
                </tr>
              </thead>
              <tbody>
                {links.map((link) => (
                  <tr key={link.id}>
                    <td>
                      <button
                        className="catalogue-name"
                        onClick={() => setSelected(link.id)}
                      >
                        <Link2 size={14} />
                        {link.label}
                      </button>
                      <code>{link.id}</code>
                    </td>
                    <td>{objectName(link.from)}</td>
                    <td>{objectName(link.to)}</td>
                    <td>
                      <span className="catalogue-badge">
                        {cardinality(link.cardinality)}
                      </span>
                    </td>
                    <td>
                      <code>
                        {link.backing.object}.{link.backing.property}
                      </code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {kind === "actions" && count > 0 && (
          <>
            <p className="catalogue-note">
              <ShieldCheck size={15} />
              Example definitions · human review required · execution not
              connected
            </p>
            <div className="catalogue-actions">
              {actions.map((action) => (
                <button
                  className="action-definition-card"
                  key={action.id}
                  onClick={() => setSelected(action.id)}
                >
                  <span className="action-card-heading">
                    <Zap size={18} />
                    <strong>{action.name}</strong>
                    <ArrowRight size={16} />
                  </span>
                  <span className="action-card-description">
                    {action.description}
                  </span>
                  <span className="action-card-object">
                    {objectName(action.object)}
                    <span className="catalogue-badge">
                      {typeName(action.status)}
                    </span>
                  </span>
                  <span className="action-card-transition">
                    {action.preconditions
                      .map((p) => String(p.equals))
                      .join(", ")}
                    <ArrowRight size={14} />
                    {action.effects
                      .map((effect) => String(effect.set))
                      .join(", ")}
                  </span>
                </button>
              ))}
            </div>
          </>
        )}
        {count === 0 && (
          <div className="catalogue-empty">
            <Search size={24} />
            <h2>No matching {heading.title.toLowerCase()}</h2>
            <p>Try a different search or department.</p>
            <Button
              variant="outline"
              onClick={() => {
                setQuery("");
                setGroup("");
              }}
            >
              Clear filters
            </Button>
          </div>
        )}
      </div>
      <Sheet
        open={!!title}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <SheetContent className="definition-sheet" initialFocus={titleRef}>
          <SheetHeader>
            <p className="definition-eyebrow">
              {kind === "properties"
                ? "PROPERTY"
                : kind === "link-types"
                  ? "LINK TYPE"
                  : "ACTION DEFINITION"}
            </p>
            <SheetTitle ref={titleRef} tabIndex={-1}>
              {title}
            </SheetTitle>
            <SheetDescription>
              {description || "A field defined by its business object."}
            </SheetDescription>
          </SheetHeader>
          <div className="definition-details">
            {selectedProperty && (
              <EditorButton
                small
                kind={selectedProperty.shared ? "property" : "local-property"}
                id={
                  selectedProperty.shared
                    ? selectedProperty.id
                    : selectedProperty.usedBy[0]?.property
                }
                object={selectedProperty.usedBy[0]?.object}
                label="Edit property"
              />
            )}
            {selectedLink && (
              <EditorButton small kind="relationship" id={selectedLink.id} />
            )}
            {selectedAction && (
              <EditorButton small kind="action" id={selectedAction.id} />
            )}

            {selectedProperty && (
              <>
                <dl className="definition-facts">
                  <div>
                    <dt>Type</dt>
                    <dd>{typeName(selectedProperty.type)}</dd>
                  </div>
                  <div>
                    <dt>Definition</dt>
                    <dd>
                      {selectedProperty.shared
                        ? "Shared across object bindings"
                        : "Specific to one object"}
                    </dd>
                  </div>
                </dl>
                <h3>Used by</h3>
                <ul className="definition-usage">
                  {selectedProperty.usedBy.map((use) => (
                    <li key={`${use.object}.${use.property}`}>
                      <strong>{objectName(use.object)}</strong>
                      <code>{use.property}</code>
                      <span>
                        {use.required ? "Required" : "Optional"}
                        {use.primaryKey ? " · Primary key" : ""}
                      </span>
                    </li>
                  ))}
                </ul>
                <Source path={selectedProperty.source} />
              </>
            )}
            {selectedLink && (
              <>
                <div className="definition-connection">
                  <span>{objectName(selectedLink.from)}</span>
                  <ArrowRight size={18} />
                  <span>{objectName(selectedLink.to)}</span>
                </div>
                <dl className="definition-facts">
                  <div>
                    <dt>Cardinality</dt>
                    <dd>{cardinality(selectedLink.cardinality)}</dd>
                  </div>
                  <div>
                    <dt>Backing field</dt>
                    <dd>
                      <code>
                        {selectedLink.backing.object}.
                        {selectedLink.backing.property}
                      </code>
                    </dd>
                  </div>
                  <div>
                    <dt>References</dt>
                    <dd>
                      <code>
                        {selectedLink.backing.target_object}.
                        {selectedLink.backing.target_property}
                      </code>
                    </dd>
                  </div>
                  <div>
                    <dt>Status</dt>
                    <dd>{typeName(selectedLink.status)}</dd>
                  </div>
                </dl>
                <DefinitionText body={selectedLink.body} />
                <Source path={selectedLink.source} />
              </>
            )}
            {selectedAction && (
              <>
                <p className="catalogue-note">
                  <ShieldCheck size={16} />
                  Definition only. No execution service is connected.
                </p>
                <dl className="definition-facts">
                  <div>
                    <dt>Affected object</dt>
                    <dd>{objectName(selectedAction.object)}</dd>
                  </div>
                  <div>
                    <dt>Review</dt>
                    <dd>Human review required</dd>
                  </div>
                  <div>
                    <dt>Status</dt>
                    <dd>{typeName(selectedAction.status)}</dd>
                  </div>
                </dl>
                <h3>Required state</h3>
                {selectedAction.preconditions.map((p) => (
                  <p className="definition-rule" key={p.property}>
                    <code>{p.property}</code>
                    <span>is</span>
                    <strong>{String(p.equals)}</strong>
                  </p>
                ))}
                <h3>Changes</h3>
                {selectedAction.effects.map((effect) => (
                  <p className="definition-rule" key={effect.property}>
                    <code>{effect.property}</code>
                    <ArrowRight size={14} />
                    <strong>{String(effect.set)}</strong>
                  </p>
                ))}
                <h3>Inputs</h3>
                <ul className="definition-usage">
                  {selectedAction.parameters.map((p) => (
                    <li key={p.id}>
                      <strong>
                        <ReferenceText text={p.title} links={false} />
                      </strong>
                      <code>{p.id}</code>
                      <span>
                        {typeName(p.type)} ·{" "}
                        {p.required ? "Required" : "Optional"}
                        {"min_length" in p
                          ? ` · At least ${p.min_length} characters`
                          : ""}
                      </span>
                    </li>
                  ))}
                </ul>
                <h3>Before making the change</h3>
                <ul className="definition-checks">
                  {selectedAction.checks.map((check) => (
                    <li key={check}>{check}</li>
                  ))}
                </ul>
                <DefinitionText body={selectedAction.body} />
                <Source path={selectedAction.source} />
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </section>
  );
}
