import { ReferenceText } from "../references/ReferenceText";
import { documentReferences } from "../../lib/entity-references.mjs";
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Box, KeyRound, Link2, Zap } from "lucide-react";
import { EditorButton } from "../editor/DefinitionEditor";
import brain from "../../lib/brain.ts";
import { groups, objects, relationships } from "./map-model";
import { Source, DefinitionText } from "../catalogue/DefinitionContent";
import "../catalogue/catalogue.css";
import "./object-detail.css";

const titleCase = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);
const objectPath = (id: string, tab = "overview") =>
  `#/business-map/objects/${id}/${tab}`;
const objectName = (id: string) =>
  objects.find((object) => object.id === id)?.name ?? id;
function Panel({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="object-detail-panel">
      <header>
        <h2>{title}</h2>
        {action}
      </header>
      {children}
    </section>
  );
}

export function ObjectDetail({
  id,
  tab = "overview",
  embedded = false,
}: {
  id: string;
  tab?: string;
  embedded?: boolean;
}) {
  const propertyId = new URLSearchParams(
    window.location.hash.split("?")[1],
  ).get("property");
  const propertyRow = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    propertyRow.current?.scrollIntoView({ block: "center" });
  }, [id, tab, propertyId]);
  const object = objects.find((item) => item.id === id);
  const document = brain.documents.find(
    (item) => item.kind === "object" && item.id === id,
  );
  if (!object || !document)
    return (
      <section className="object-detail-page">
        <h1>Object not found</h1>
        {!embedded && (
          <a className="object-back" href="#/business-map/objects">
            <ArrowLeft size={14} />
            Back to Objects
          </a>
        )}
      </section>
    );
  const group = groups.find((item) => item.id === object.group)!;
  const related = relationships.filter(
    (link) => link.from === id || link.to === id,
  );
  const actions = brain.actions.filter((action) => action.object === id);
  const usedInProcesses = brain.processes.filter(
    (p) =>
      documentReferences(p).some((r) => r.object === id) ||
      p.lifecycle?.containers.some(
        (c) =>
          c.object === id ||
          c.handoffs?.some((h) => h.object === id) ||
          c.transitions.some((t) => t.mentions?.some((m) => m.object === id)),
      ),
  );
  const tabs = [
    { id: "overview", title: "Overview" },
    ...(object.properties.length
      ? [
          {
            id: "properties",
            title: "Properties",
            count: object.properties.length,
          },
        ]
      : []),
    ...(related.length
      ? [{ id: "links", title: "Link types", count: related.length }]
      : []),
    ...(actions.length
      ? [{ id: "actions", title: "Actions", count: actions.length }]
      : []),
  ];
  const activeTab = tabs.some((item) => item.id === tab) ? tab : "overview";
  const primary = object.properties.find((property) => property.primaryKey);

  function propertyTable(preview = false) {
    return (
      <div className="catalogue-table-scroll object-detail-table">
        <table className="catalogue-table">
          <caption className="sr-only">
            {object!.name} property definitions
          </caption>
          <thead>
            <tr>
              <th>Property</th>
              <th>Type</th>
              <th>Required</th>
              <th>Definition</th>
            </tr>
          </thead>
          <tbody>
            {object!.properties
              .slice(0, preview ? 5 : undefined)
              .map((property) => (
                <tr
                  key={property.id}
                  ref={property.id === propertyId ? propertyRow : undefined}
                  className={
                    property.id === propertyId
                      ? "referenced-property"
                      : undefined
                  }
                >
                  <td>
                    <span className="object-detail-property-name">
                      {property.primaryKey && (
                        <KeyRound size={12} aria-label="Primary key" />
                      )}
                      {property.name}
                    </span>
                    <code>{property.id}</code>
                    {!preview && property.description && (
                      <p className="object-property-description">
                        {property.description}
                      </p>
                    )}
                    {!preview && property.options.length > 0 && (
                      <p className="object-property-description">
                        {property.options.join(" · ")}
                      </p>
                    )}
                    {!preview && property.unit && (
                      <p className="object-property-description">
                        {property.unit}
                      </p>
                    )}
                    {!preview && (
                      <div className="mt-3">
                        <EditorButton
                          small
                          kind={property.shared ? "property" : "local-property"}
                          id={
                            property.shared
                              ? property.definitionId
                              : property.id
                          }
                          object={id}
                          label="Edit property"
                        />
                      </div>
                    )}
                  </td>
                  <td>{titleCase(property.type)}</td>
                  <td>{property.required ? "Yes" : "No"}</td>
                  <td>
                    {preview ? (
                      <span
                        className={
                          property.shared
                            ? "catalogue-shared"
                            : "catalogue-muted"
                        }
                      >
                        {property.shared ? "Shared" : "Object-specific"}
                      </span>
                    ) : (
                      <>
                        <span
                          className={
                            property.shared
                              ? "catalogue-shared"
                              : "catalogue-muted"
                          }
                        >
                          {property.shared ? "Shared" : "Object-specific"}
                        </span>
                        <Source path={property.source} />
                      </>
                    )}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    );
  }
  function connections(detailed = false) {
    return (
      <div className="object-detail-connections">
        {related.map((link) => (
          <article key={link.id} className="object-detail-connection">
            <div className="object-detail-connection-path">
              <a
                href={objectPath(link.from)}
                className={link.from === id ? "is-current" : ""}
              >
                {objectName(link.from)}
              </a>
              <span>
                <span>{link.label}</span>
                <ArrowRight size={16} aria-hidden="true" />
              </span>
              <a
                href={objectPath(link.to)}
                className={link.to === id ? "is-current" : ""}
              >
                {objectName(link.to)}
              </a>
            </div>
            {detailed && (
              <>
                <p>{link.description}</p>
                <dl>
                  <div>
                    <dt>Cardinality</dt>
                    <dd>{link.cardinality.replaceAll("-", " ")}</dd>
                  </div>
                  <div>
                    <dt>Backing field</dt>
                    <dd>
                      <code>
                        {link.backing.object}.{link.backing.property}
                      </code>
                    </dd>
                  </div>
                  <div>
                    <dt>References</dt>
                    <dd>
                      <code>
                        {link.backing.target_object}.
                        {link.backing.target_property}
                      </code>
                    </dd>
                  </div>
                </dl>
                <Source path={link.source} />
              </>
            )}
          </article>
        ))}
      </div>
    );
  }

  return (
    <section
      className="object-detail-page"
      aria-label={`${object.name} definition`}
      style={
        {
          "--detail-color": group.color,
          "--detail-tint": group.tint,
        } as CSSProperties
      }
    >
      {!embedded && (
        <a className="object-back" href="#/business-map/objects">
          <ArrowLeft size={14} />
          Objects
        </a>
      )}
      <div className="object-detail-heading">
        <span className="object-detail-icon">
          <Box size={25} aria-hidden="true" />
        </span>
        <div>
          <div className="object-detail-title">
            <h1>{object.name}</h1>
            <span className="catalogue-badge">
              {titleCase(document.status)}
            </span>
          </div>
          <code>{object.id}</code>
        </div>
        <EditorButton kind="object" id={id} label="Edit object" />
        <span className="object-detail-group">
          <span />
          {group.name}
        </span>
      </div>
      <nav className="object-detail-tabs" aria-label="Object sections">
        {tabs.map((item) => (
          <a
            key={item.id}
            href={objectPath(id, item.id)}
            aria-current={activeTab === item.id ? "page" : undefined}
          >
            {item.title}
            {"count" in item && <span>{item.count}</span>}
          </a>
        ))}
      </nav>
      {activeTab === "overview" && (
        <div className="object-detail-columns">
          <div className="object-detail-stack">
            <Panel title="Overview">
              <div className="object-detail-panel-body">
                <DefinitionText body={document.body || document.summary} />
              </div>
            </Panel>
            {usedInProcesses.length > 0 && (
              <Panel title="Used in processes">
                <div className="object-detail-panel-body">
                  {usedInProcesses.map((p) => (
                    <p key={p.id}>
                      <a href={`#/processes/${p.id}/lifecycle`}>
                        <ReferenceText text={p.title} links={false} />{" "}
                        <ArrowRight size={12} className="inline" />
                      </a>
                    </p>
                  ))}
                </div>
              </Panel>
            )}
            {related.length > 0 && (
              <Panel
                title="Connections"
                action={
                  <a href={objectPath(id, "links")}>
                    View all <ArrowRight size={13} />
                  </a>
                }
              >
                {connections()}
              </Panel>
            )}
            {object.properties.length > 0 && (
              <Panel
                title="Properties"
                action={
                  <a href={objectPath(id, "properties")}>
                    View all {object.properties.length} <ArrowRight size={13} />
                  </a>
                }
              >
                {propertyTable(true)}
              </Panel>
            )}
          </div>
          <aside
            className="object-detail-stack"
            aria-label="Definition information"
          >
            <Panel title="Definition">
              <dl className="object-detail-metadata">
                <div>
                  <dt>Department</dt>
                  <dd>{group.name}</dd>
                </div>
                {primary && (
                  <div>
                    <dt>Primary key</dt>
                    <dd>
                      <KeyRound size={12} />
                      <code>{primary.id}</code>
                    </dd>
                  </div>
                )}
                <div>
                  <dt>Status</dt>
                  <dd>{titleCase(document.status)}</dd>
                </div>
                <div>
                  <dt>Updated</dt>
                  <dd>
                    <time dateTime={document.updated}>
                      {new Intl.DateTimeFormat("en-GB", {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                        timeZone: "UTC",
                      }).format(new Date(document.updated))}
                    </time>
                  </dd>
                </div>
                {document.owner && (
                  <div>
                    <dt>Owner</dt>
                    <dd>{document.owner}</dd>
                  </div>
                )}
              </dl>
            </Panel>
            {actions.length > 0 && (
              <Panel title="Actions">
                <div className="object-detail-action-previews">
                  {actions.map((action) => (
                    <a key={action.id} href={objectPath(id, "actions")}>
                      <Zap size={16} />
                      <span>
                        <strong>{action.name}</strong>
                        <span>{action.description}</span>
                      </span>
                      <ArrowRight size={14} />
                    </a>
                  ))}
                </div>
              </Panel>
            )}
            <Panel title="Sources">
              <div className="object-detail-panel-body">
                <ul className="object-detail-sources">
                  {document.sources.map((source, i) => (
                    <li key={i}>{source}</li>
                  ))}
                </ul>
                <Source path={document.source} />
              </div>
            </Panel>
          </aside>
        </div>
      )}
      {activeTab === "properties" && (
        <Panel
          title="Properties"
          action={
            <EditorButton
              kind="local-property"
              object={id}
              label="Add property"
              small
            />
          }
        >
          {propertyTable()}
        </Panel>
      )}
      {activeTab === "links" && (
        <Panel
          title="Link types"
          action={<Link2 size={16} aria-hidden="true" />}
        >
          {connections(true)}
        </Panel>
      )}
      {activeTab === "actions" && (
        <div className="object-detail-stack">
          {actions.map((action) => (
            <Panel
              key={action.id}
              title={action.name}
              action={
                <span className="catalogue-badge">
                  {titleCase(action.status)}
                </span>
              }
            >
              <div className="object-detail-action-body">
                <div className="object-detail-stack">
                  <DefinitionText body={action.body} />
                  <h3>Inputs</h3>
                  <ul className="definition-usage">
                    {action.parameters.map((parameter) => (
                      <li key={parameter.id}>
                        <strong>{parameter.title}</strong>
                        <code>{parameter.id}</code>
                        <span>
                          {titleCase(parameter.type)} ·{" "}
                          {parameter.required ? "Required" : "Optional"}
                          {"min_length" in parameter
                            ? ` · At least ${parameter.min_length} characters`
                            : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <Source path={action.source} />
                </div>
                <div className="object-detail-stack">
                  <h3>Required state</h3>
                  {action.preconditions.map((condition) => (
                    <p className="definition-rule" key={condition.property}>
                      <code>{condition.property}</code>
                      <span>is</span>
                      <strong>{String(condition.equals)}</strong>
                    </p>
                  ))}
                  <h3>Changes</h3>
                  {action.effects.map((effect) => (
                    <p className="definition-rule" key={effect.property}>
                      <code>{effect.property}</code>
                      <ArrowRight size={14} />
                      <strong>{String(effect.set)}</strong>
                    </p>
                  ))}
                  <h3>Review</h3>
                  <p>{titleCase(action.review)}</p>
                  {action.checks.length > 0 && (
                    <>
                      <h3>Checks</h3>
                      <ul className="definition-checks">
                        {action.checks.map((check) => (
                          <li key={check}>{check}</li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>
              </div>
            </Panel>
          ))}
        </div>
      )}
    </section>
  );
}
