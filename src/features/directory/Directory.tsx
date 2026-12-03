import { referenceText } from "../../lib/entity-references.mjs";
import { ReferenceText } from "../references/ReferenceText";
import { useRef, useState, type CSSProperties } from "react";
import {
  ArrowRight,
  Box,
  ChevronDown,
  ChevronRight,
  Info,
  ExternalLink,
  Mail,
  Search,
  Users,
  Workflow,
  Wrench,
} from "lucide-react";
import { ToolNav } from "../connections/Connections";
import { hosted } from "../../lib/brain";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { EditorButton } from "../editor/DefinitionEditor";
import { DefinitionText, Source } from "../catalogue/DefinitionContent";
import {
  groups,
  people,
  tools,
  processUses,
  personProcesses,
  type Tool,
  type Person,
} from "./directory-data";
import "../catalogue/catalogue.css";
import "./directory.css";
import "../workspace/resource-list.css";
const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
export function Directory({
  kind,
  id,
}: {
  kind: "tools" | "people";
  id?: string;
}) {
  const [query, setQuery] = useState(""),
    [group, setGroup] = useState("all");
  const headingRef = useRef<HTMLHeadingElement>(null);
  const isTools = kind === "tools",
    definitionKind = isTools ? "tool" : "person",
    Icon = isTools ? Wrench : Users;
  const matches = (text: string) =>
    text.toLowerCase().includes(query.trim().toLowerCase());
  const visibleTools = tools.filter((t) =>
    matches(
      `${t.title} ${t.summary} ${processUses(t.id)
        .map((p) => p.title)
        .join(" ")}`,
    ),
  );
  const visiblePeople = people.filter(
    (p) =>
      (group === "all" || p.group === group) &&
      matches(
        `${referenceText(p.title)} ${p.summary} ${p.role} ${groups.find((g) => g.id === p.group)?.name ?? ""}`,
      ),
  );
  const selected: Tool | Person | undefined = isTools
    ? tools.find((t) => t.id === id)
    : people.find((p) => p.id === id);
  const person = selected && !isTools ? (selected as Person) : null,
    tool = selected && isTools ? (selected as Tool) : null;
  const personGroup = person ? groups.find((g) => g.id === person.group) : null;
  const close = () => {
    window.location.hash = `/${kind}`;
  };
  return (
    <section className={`directory-page${isTools ? "" : " rl-page"}`}>
      <header className={isTools ? "directory-heading" : "rl-header"}>
        <div>
          <h1>{isTools ? "Tools" : "People"}</h1>
          <p>
            {isTools
              ? "The tools your business uses, connected to the processes they support."
              : "Who works here, what they do and the workflows they’re part of."}
          </p>
        </div>
        <div className={isTools ? undefined : "rl-actions"}>
          <EditorButton
            kind={definitionKind}
            label={isTools ? undefined : "Add person"}
          />
        </div>
      </header>
      {isTools && hosted && <ToolNav tab="directory" />}
      {isTools ? (
        <div className="directory-toolbar">
          <div className="directory-search">
            <Search size={15} />
            <Input
              type="search"
              aria-label="Search tools"
              placeholder="Search tools or processes…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <span>
            {`${tools.length} ${tools.length === 1 ? "tool" : "tools"}`}
          </span>
        </div>
      ) : (
        <div className="rl-toolbar">
          <div className="rl-search">
            <Search size={16} aria-hidden="true" />
            <Input
              type="search"
              aria-label="Search people"
              placeholder="Search people, roles or email"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="rl-select">
            <select
              aria-label="Filter people by department"
              value={group}
              onChange={(e) => setGroup(e.target.value)}
            >
              <option value="all">All departments</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
            <ChevronDown size={16} aria-hidden="true" />
          </div>
        </div>
      )}
      {isTools ? (
        <>
          {tools.length === 0 ? (
            <div className="directory-empty">
              <span className="directory-empty-icon">
                <Wrench size={25} />
              </span>
              <h2>Add the tools your business uses</h2>
              <p>
                Give each tool a home, then connect it to the processes it
                supports. Its purpose and usage stay in Markdown.
              </p>
              <EditorButton kind="tool" label="Add your first tool" />
            </div>
          ) : visibleTools.length === 0 ? (
            <div className="directory-no-results">
              <Search size={20} />
              <h2>No matching tools</h2>
              <p>Try another name or process.</p>
            </div>
          ) : (
            <div className="tool-grid">
              {visibleTools.map((t) => {
                const uses = processUses(t.id);
                return (
                  <a className="tool-card" href={`#/tools/${t.id}`} key={t.id}>
                    <div className="tool-card-heading">
                      <span className="tool-icon">
                        <Wrench size={18} />
                      </span>
                      <span className="catalogue-badge">{t.status}</span>
                    </div>
                    <h2>
                      {t.title}
                      <ArrowRight size={14} />
                    </h2>
                    <p>{t.summary}</p>
                    <footer>
                      <Workflow size={13} />
                      {uses.length
                        ? `${uses.length} ${uses.length === 1 ? "process" : "processes"}`
                        : "No processes linked"}
                      {uses.length > 0 && (
                        <span>
                          {uses.map((p) => referenceText(p.title)).join(", ")}
                        </span>
                      )}
                    </footer>
                  </a>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <>
          {people.length === 0 ? (
            <div className="rl-empty">
              <h2>Put people alongside their work</h2>
              <p>
                Add a person and choose their department. Roles and contact
                details appear only when you provide them.
              </p>
              <div className="rl-empty-action">
                <EditorButton kind="person" label="Add your first person" />
              </div>
            </div>
          ) : visiblePeople.length === 0 ? (
            <div className="rl-empty">
              <h2>No matching people</h2>
              <p>Try another name, role or department.</p>
            </div>
          ) : (
            groups
              .filter((g) => visiblePeople.some((p) => p.group === g.id))
              .map((g) => {
                const members = visiblePeople.filter((p) => p.group === g.id);
                return (
                  <section
                    className="rl-section"
                    key={g.id}
                    aria-label={g.name}
                  >
                    <div className="rl-section-heading">
                      <span
                        className="people-dot"
                        style={{ background: g.color }}
                        aria-hidden="true"
                      />
                      <h2>{g.name}</h2>
                      <p>
                        {members.length}{" "}
                        {members.length === 1 ? "person" : "people"}
                      </p>
                    </div>
                    {members.map((p) => {
                      const workflows = personProcesses(p.id).length;
                      return (
                        <div className="rl-row" key={p.id}>
                          <a
                            className="rl-main"
                            href={`#/people/${p.id}`}
                            style={
                              {
                                "--rl-lanes": "240px 120px 16px",
                              } as CSSProperties
                            }
                          >
                            <span
                              className="rl-mark people-avatar"
                              style={{ background: g.tint, color: g.color }}
                              aria-hidden="true"
                            >
                              {initials(referenceText(p.title))}
                            </span>
                            <span className="rl-name">
                              <strong>
                                <ReferenceText text={p.title} links={false} />
                              </strong>
                              {p.role && <small>{p.role}</small>}
                            </span>
                            <span
                              className={`rl-lane${p.email ? "" : " people-none"}`}
                            >
                              {p.email || "No email"}
                            </span>
                            <span className="rl-lane">
                              {workflows
                                ? `${workflows} ${workflows === 1 ? "workflow" : "workflows"}`
                                : "No workflows"}
                            </span>
                            <ChevronRight
                              size={16}
                              className="rl-chevron"
                              aria-hidden="true"
                            />
                          </a>
                        </div>
                      );
                    })}
                  </section>
                );
              })
          )}
          {people.length > 0 &&
            group === "all" &&
            !query.trim() &&
            (() => {
              const empty = groups.filter(
                (g) => !people.some((p) => p.group === g.id),
              );
              return empty.length ? (
                <p className="rl-footnote">
                  <Info size={13} aria-hidden="true" />
                  <span>
                    No one in{" "}
                    <strong>{empty.map((g) => g.name).join(", ")}</strong> yet.
                  </span>
                </p>
              ) : null;
            })()}
        </>
      )}
      <Sheet
        open={!!id}
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <SheetContent className="definition-sheet" initialFocus={headingRef}>
          <SheetHeader>
            <p className="definition-eyebrow">
              {isTools ? "Tool" : (personGroup?.name ?? "Person")}
            </p>
            <SheetTitle ref={headingRef} tabIndex={-1}>
              {selected?.title ?? `${isTools ? "Tool" : "Person"} not found`}
            </SheetTitle>
            <SheetDescription>
              {selected?.summary ??
                "This definition is not in the current Markdown workspace."}
            </SheetDescription>
          </SheetHeader>
          {selected ? (
            <div className="definition-details">
              <div className="directory-detail-toolbar">
                <EditorButton kind={definitionKind} id={selected.id} small />
                <span className="catalogue-badge">{selected.status}</span>
              </div>
              {tool?.url && (
                <a
                  className="directory-external"
                  href={tool.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open tool <ExternalLink size={13} />
                </a>
              )}
              {person && (
                <dl className="person-details">
                  <div>
                    <dt>Department</dt>
                    <dd>
                      <Box size={13} />
                      {personGroup?.name}
                    </dd>
                  </div>
                  {person.role && (
                    <div>
                      <dt>Role</dt>
                      <dd>{person.role}</dd>
                    </div>
                  )}
                  {person.email && (
                    <div>
                      <dt>Email</dt>
                      <dd>
                        <a href={`mailto:${person.email}`}>
                          <Mail size={13} />
                          {person.email}
                        </a>
                      </dd>
                    </div>
                  )}
                </dl>
              )}
              <DefinitionText body={selected.body} />
              {tool && (
                <section className="directory-usage">
                  <h3>Used in processes</h3>
                  {processUses(tool.id).length ? (
                    processUses(tool.id).map((p) => (
                      <a key={p.id} href={`#/processes/${p.id}/sipoc`}>
                        <Workflow size={15} />
                        <span>
                          <ReferenceText text={p.title} links={false} />
                          <small>{p.summary}</small>
                        </span>
                        <ArrowRight size={14} />
                      </a>
                    ))
                  ) : (
                    <p>
                      No processes linked. Edit this tool to choose where it is
                      used.
                    </p>
                  )}
                </section>
              )}
              <Source path={selected.source} />
            </div>
          ) : (
            <div className="definition-details">
              <Icon size={24} />
              <a href={`#/${kind}`}>Back to {kind}</a>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </section>
  );
}
