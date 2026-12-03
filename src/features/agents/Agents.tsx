import { useState, type CSSProperties } from "react";
import {
  ArrowRight,
  Bot,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Copy,
  Info,
  Plus,
  Search,
  Workflow,
} from "lucide-react";
import brain, { companyName, companyId, hosted, scopedKey } from "@/lib/brain";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { ReferenceText } from "../references/ReferenceText";
import type { AgentProfile } from "./agent-types";
import "../processes/processes.css";
import "./agents.css";
import "../workspace/resource-list.css";
const statuses = { active: "Available", draft: "Draft", archived: "Archived" };
const initialInstructions = `## Inputs\nWhich task inputs, processes and evidence does this role need?\n\n## Process\nDescribe when to use this role and how it performs the task. Keep progress in the existing work item.\n\n## Outputs\nWhat should this role produce?\n\n## Check\nHow should the result be checked, and what should be handed back?`;
function Instructions({ body }: { body: string }) {
  return (
    <div className="agent-instructions">
      {body
        .split(/\n\s*\n/)
        .filter((block) => !block.startsWith("# "))
        .map((block, index) =>
          /^## /.test(block) ? (
            <h3 key={index}>{block.replace(/^## /, "")}</h3>
          ) : (
            <p key={index}>
              <ReferenceText text={block} />
            </p>
          ),
        )}
    </div>
  );
}
function AgentForm({
  profile,
  close,
}: {
  profile?: AgentProfile;
  close: () => void;
}) {
  const storageKey = scopedKey(`agent-form:${profile?.id ?? "new"}`);
  const [fields, setFields] = useState(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? "null");
      if (saved?.revision && saved?.fields)
        return saved.fields as {
          title: string;
          summary: string;
          body: string;
          group: string;
          owner: string;
          status: AgentProfile["status"];
          processes: string[];
          tools: string[];
        };
    } catch {
      /* Start from the canonical profile. */
    }
    return {
      title: profile?.title ?? "",
      summary: profile?.summary ?? "",
      body: profile?.body ?? initialInstructions,
      group: profile?.group ?? "",
      owner: profile?.owner ?? "",
      status: profile?.status ?? "draft",
      processes: profile?.processes ?? [],
      tools: profile?.tools ?? [],
    };
  });
  const [revision] = useState(() => {
    try {
      return (
        JSON.parse(sessionStorage.getItem(storageKey) ?? "null")?.revision ??
        brain.revision
      );
    } catch {
      return brain.revision;
    }
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const update = (patch: Partial<typeof fields>) => {
    const next = { ...fields, ...patch };
    setFields(next);
    try {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({ fields: next, revision }),
      );
    } catch {
      /* In-memory draft remains editable. */
    }
  };
  const toggle = (key: "processes" | "tools", id: string) =>
    update({
      [key]: fields[key].includes(id)
        ? fields[key].filter((value) => value !== id)
        : [...fields[key], id],
    });
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <SheetContent className="agent-sheet">
        <SheetHeader>
          <SheetTitle>{profile ? "Edit agent" : "Create agent"}</SheetTitle>
          <SheetDescription>
            A reusable role with instructions. Creating it does not start a
            running service.
          </SheetDescription>
        </SheetHeader>
        <form
          className="agent-form"
          onSubmit={async (event) => {
            event.preventDefault();
            setSaving(true);
            setError("");
            const slug = fields.title
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, "-")
              .replace(/^-|-$/g, "")
              .slice(0, 60);
            const id =
              profile?.id ??
              `agent.${slug || "custom"}-${crypto.randomUUID().slice(0, 8)}`;
            try {
              const response = await fetch("/api/brain/save", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  company: companyId,
                  revision,
                  kind: "agent",
                  mode: profile ? "edit" : "create",
                  id,
                  fields: {
                    ...fields,
                    group: fields.group || null,
                    owner: fields.owner || null,
                  },
                }),
              });
              const result = await response.json();
              if (!response.ok)
                throw new Error(result.error || "Could not save agent.");
              sessionStorage.removeItem(storageKey);
              window.location.hash = `/processes/agents?agent=${encodeURIComponent(id)}`;
              window.location.reload();
            } catch (error) {
              setError(
                error instanceof Error
                  ? error.message
                  : "Could not save agent.",
              );
              setSaving(false);
            }
          }}
        >
          <label>
            Name
            <Input
              required
              maxLength={120}
              value={fields.title}
              onChange={(e) => update({ title: e.target.value })}
              placeholder="e.g. Brief reviewer"
            />
          </label>
          <label>
            Purpose
            <textarea
              required
              maxLength={2000}
              value={fields.summary}
              onChange={(e) => update({ summary: e.target.value })}
              placeholder="What is this agent responsible for?"
            />
          </label>
          <div className="agent-form-pair">
            <label>
              Department
              <select
                value={fields.group}
                onChange={(e) => update({ group: e.target.value })}
              >
                <option value="">Company-wide</option>
                {brain.groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Status
              <select
                value={fields.status}
                onChange={(e) =>
                  update({ status: e.target.value as AgentProfile["status"] })
                }
              >
                {Object.entries(statuses).map(([value, name]) => (
                  <option key={value} value={value}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label>
            Responsible owner{" "}
            <span>
              {fields.status === "active"
                ? "Required for an available agent"
                : "Optional"}
            </span>
            <Input
              required={fields.status === "active"}
              value={fields.owner}
              onChange={(e) => update({ owner: e.target.value })}
              placeholder="Person or team responsible"
            />
          </label>
          <label>
            Instructions
            <textarea
              className="agent-instructions-input"
              required
              value={fields.body}
              onChange={(e) => update({ body: e.target.value })}
            />
          </label>
          <details className="agent-reference-options">
            <summary>Processes and tools</summary>
            <p>
              References give context; they do not grant access or execute a
              tool.
            </p>
            <fieldset>
              <legend>Processes</legend>
              {brain.processes
                .filter((p) => p.process_role !== "company-root")
                .map((p) => (
                  <label key={p.id}>
                    <input
                      type="checkbox"
                      checked={fields.processes.includes(p.id)}
                      onChange={() => toggle("processes", p.id)}
                    />
                    <ReferenceText text={p.title} links={false} />
                  </label>
                ))}
            </fieldset>
            <fieldset>
              <legend>Tools</legend>
              {brain.tools.map((tool) => (
                <label key={tool.id}>
                  <input
                    type="checkbox"
                    checked={fields.tools.includes(tool.id)}
                    onChange={() => toggle("tools", tool.id)}
                  />
                  {tool.title}
                </label>
              ))}
            </fieldset>
          </details>
          {error && (
            <div role="alert" className="agent-form-error">
              <p>{error}</p>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  sessionStorage.removeItem(storageKey);
                  window.location.reload();
                }}
              >
                Reload latest (discard draft)
              </Button>
            </div>
          )}
          <div className="agent-form-footer">
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                sessionStorage.removeItem(storageKey);
                close();
              }}
            >
              Discard
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
export function Agents({ agentId }: { agentId: string | null }) {
  const [query, setQuery] = useState("");
  const [department, setDepartment] = useState("all");
  const [status, setStatus] = useState("current");
  const [editing, setEditing] = useState<AgentProfile | "new" | null>(null);
  const [showStart, setShowStart] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">(
    "idle",
  );
  const profiles = brain.agents ?? [];
  const selected = profiles.find((p) => p.id === agentId);
  const visible = profiles
    .filter(
      (p) =>
        (status === "all" ||
          (status === "current"
            ? p.status !== "archived"
            : p.status === status)) &&
        (department === "all" ||
          p.group === department ||
          (department === "none" && !p.group)) &&
        `${p.title} ${p.summary}`.toLowerCase().includes(query.toLowerCase()),
    )
    .sort(
      (a, b) =>
        Number(b.role === "coordinator") - Number(a.role === "coordinator") ||
        a.title.localeCompare(b.title),
    );
  const hasCoordinator = profiles.some(
    (p) => p.role === "coordinator" && p.status === "active",
  );
  const prompt = `Open the ${companyName} company workspace and read ${hasCoordinator ? "BUSINESS.md, then follow the Work Coordinator" : "AGENTS.md"}. Record or resume my task, read any matching process and keep the brief, outputs and review in its work item.`;
  const sections = [
    {
      title: "Built in",
      note: "provided with Control Station",
      items: visible.filter((p) => p.origin === "system"),
    },
    {
      title: "Your agents",
      note: "created for this company",
      items: visible.filter((p) => p.origin !== "system"),
    },
  ];
  const stateTone: Record<string, string> = {
    active: "",
    draft: "draft",
    archived: "off",
  };
  return (
    <section className="process-page agents-page rl-page">
      <header className="rl-header">
        <div>
          <h1>Agents</h1>
          <p>Reusable roles that carry out the work in your business.</p>
        </div>
        <div className="rl-actions">
          <Button
            variant="ghost"
            aria-expanded={showStart}
            aria-controls="agents-start"
            onClick={() => setShowStart(!showStart)}
          >
            <BookOpen data-icon="inline-start" /> How to start
          </Button>
          {!hosted && (
            <Button onClick={() => setEditing("new")}>
              <Plus data-icon="inline-start" />
              Create agent
            </Button>
          )}
        </div>
      </header>
      {showStart && (
        <section className="agents-start" id="agents-start">
          <h2>How to start</h2>
          <p>
            {hasCoordinator
              ? "Start with the Work Coordinator. It connects each prompt to a work item and the right business process. Paste this into an AI tool that can read this company’s files:"
              : "Paste this into an AI tool that can read this company’s files:"}
          </p>
          <blockquote>{prompt}</blockquote>
          <div className="agents-start-actions">
            <Button
              variant="outline"
              size="sm"
              onClick={async (event) => {
                const button = event.currentTarget;
                try {
                  await navigator.clipboard.writeText(prompt);
                  setCopyState("copied");
                } catch {
                  const field = document.createElement("textarea");
                  field.value = prompt;
                  field.style.position = "fixed";
                  field.style.opacity = "0";
                  button.parentElement?.appendChild(field);
                  try {
                    field.select();
                    setCopyState(
                      document.execCommand("copy") ? "copied" : "failed",
                    );
                  } catch {
                    setCopyState("failed");
                  } finally {
                    field.remove();
                    button.focus();
                  }
                }
              }}
            >
              <Copy data-icon="inline-start" />
              {copyState === "copied" ? "Copied" : "Copy starting prompt"}
            </Button>
            <a href="#/activity">
              View activity <ArrowRight size={14} aria-hidden="true" />
            </a>
          </div>
          {copyState === "failed" && (
            <p role="status">
              Copy unavailable. Select and copy the prompt above.
            </p>
          )}
          <p className="agents-start-note">
            Workspace instructions guide routing; prompts are not intercepted
            automatically.
          </p>
        </section>
      )}
      <div className="rl-toolbar">
        <div className="rl-search">
          <Search size={16} aria-hidden="true" />
          <Input
            type="search"
            aria-label="Search agents"
            placeholder="Search agents or responsibilities"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="rl-select">
          <select
            aria-label="Filter agents by department"
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
          >
            <option value="all">All departments</option>
            <option value="none">Company-wide</option>
            {brain.groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
          <ChevronDown size={16} aria-hidden="true" />
        </div>
        <div className="rl-select">
          <select
            aria-label="Filter agents by status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="current">Current</option>
            <option value="all">All statuses</option>
            {Object.entries(statuses).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
          <ChevronDown size={16} aria-hidden="true" />
        </div>
      </div>
      {sections
        .filter((section) => section.items.length)
        .map((section) => (
          <section
            className="rl-section"
            key={section.title}
            aria-label={section.title}
          >
            <div className="rl-section-heading">
              <h2>{section.title}</h2>
              <p>
                {section.items.length} · {section.note}
              </p>
            </div>
            {section.items.map((profile) => (
              <div
                className={`rl-row${profile.status === "archived" ? " off" : ""}`}
                key={profile.id}
              >
                <a
                  className="rl-main"
                  href={`#/processes/agents?agent=${encodeURIComponent(profile.id)}`}
                  style={{ "--rl-lanes": "180px 120px 16px" } as CSSProperties}
                >
                  <span className="rl-mark" aria-hidden="true">
                    {profile.role === "coordinator" ? (
                      <Workflow size={16} />
                    ) : (
                      <Bot size={16} />
                    )}
                  </span>
                  <span className="rl-name">
                    <strong>
                      {profile.title}
                      {profile.role === "coordinator" &&
                        profile.status === "active" && (
                          <span className="rl-badge">Start here</span>
                        )}
                    </strong>
                    <small>{profile.summary}</small>
                  </span>
                  <span className="rl-lane">
                    {brain.groups.find((g) => g.id === profile.group)?.name ??
                      "Company-wide"}
                  </span>
                  <span
                    className={`rl-state ${stateTone[profile.status] ?? ""}`}
                  >
                    {statuses[profile.status]}
                  </span>
                  <ChevronRight
                    size={16}
                    className="rl-chevron"
                    aria-hidden="true"
                  />
                </a>
              </div>
            ))}
          </section>
        ))}
      {!visible.length && (
        <div className="rl-empty">
          <h2>
            {profiles.length ? "No matching agents" : "Create your first agent"}
          </h2>
          <p>
            {profiles.length
              ? "Try another search, department or status."
              : "Give a role a purpose and instructions. Work stays visible in Activity."}
          </p>
        </div>
      )}
      <p className="rl-footnote">
        <Info size={13} aria-hidden="true" />
        Available means the role can be used for work. Agents don’t run in the
        background.
      </p>
      <Sheet
        open={!!agentId && !editing}
        onOpenChange={(open) => {
          if (!open) window.location.hash = "/processes/agents";
        }}
      >
        <SheetContent className="agent-sheet">
          <SheetHeader>
            <p className="definition-eyebrow">
              {selected?.role === "coordinator"
                ? "Work routing"
                : "Agent profile"}{" "}
              · {selected ? statuses[selected.status] : "Not found"}
            </p>
            <SheetTitle>{selected?.title ?? "Agent unavailable"}</SheetTitle>
            <SheetDescription>
              {selected?.summary ??
                "This profile is not in the selected company."}
            </SheetDescription>
          </SheetHeader>
          {selected && (
            <div className="agent-detail">
              <div className="agent-detail-meta">
                <span>
                  {brain.groups.find((g) => g.id === selected.group)?.name ??
                    "Company-wide"}
                </span>
                <span>
                  {selected.origin === "system"
                    ? "System-created"
                    : "User-created"}
                </span>
                {selected.owner && <span>Owner: {selected.owner}</span>}
                {!hosted && (
                  <Button
                    variant="outline"
                    onClick={() => setEditing(selected)}
                  >
                    Edit agent
                  </Button>
                )}
              </div>
              <Instructions body={selected.body} />
              {!!selected.processes.length && (
                <section>
                  <h3>Referenced processes</h3>
                  {selected.processes.map((id) => (
                    <a
                      className="agent-related-link"
                      key={id}
                      href={`#/processes/${id}`}
                    >
                      <ReferenceText
                        text={
                          brain.processes.find((p) => p.id === id)?.title ?? id
                        }
                        links={false}
                      />
                      <ArrowRight size={14} />
                    </a>
                  ))}
                </section>
              )}
              {!!selected.tools.length && (
                <section>
                  <h3>Referenced tools</h3>
                  {selected.tools.map((id) => (
                    <a
                      className="agent-related-link"
                      key={id}
                      href={`#/tools/${id}`}
                    >
                      {brain.tools.find((t) => t.id === id)?.title ?? id}
                      <ArrowRight size={14} />
                    </a>
                  ))}
                </section>
              )}
              <section>
                <h3>Linked work</h3>
                {brain.agent.work
                  .filter((w) => w.agents?.includes(selected.id))
                  .map((w) => (
                    <a
                      className="agent-related-link"
                      key={w.id}
                      href={`#/activity?work=${w.id}`}
                    >
                      {w.title}
                      <ArrowRight size={14} />
                    </a>
                  ))}
                {!brain.agent.work.some((w) =>
                  w.agents?.includes(selected.id),
                ) && <p>No work items reference this profile yet.</p>}
              </section>
              <details>
                <summary>Source and usage</summary>
                <p>{selected.source}</p>
                <pre>node _tools/agent.mjs context {selected.id}</pre>
                <p>
                  Load this profile’s instructions for the selected work item.
                  Creating or editing the profile does not launch an agent.
                </p>
              </details>
            </div>
          )}
        </SheetContent>
      </Sheet>
      {editing && (
        <AgentForm
          key={editing === "new" ? "new" : editing.id}
          profile={editing === "new" ? undefined : editing}
          close={() => setEditing(null)}
        />
      )}
    </section>
  );
}
