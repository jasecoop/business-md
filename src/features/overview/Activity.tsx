import { MemoryReviewNotice } from "../memory/MemoryReviewNotice";
import { useRef, useState } from "react";
import {
  Activity as ActivityIcon,
  ArrowRight,
  Check,
  CircleHelp,
  Clock3,
  FileText,
  Plus,
  Search,
  Workflow,
  Copy,
  UserRound,
  FolderOpen,
  ChevronDown,
  ArrowUpRight,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import brain, {
  companyId,
  companyName,
  hosted,
  refreshCompanySnapshot,
} from "@/lib/brain";
import {
  activityGroups,
  earlierContext,
  workTitle,
  attentionReasons,
} from "../activity/activity-model";
import { QuickWorkActions } from "../activity/QuickWorkActions";
import { WorkResources } from "../activity/WorkResources";
import type { WorkItem } from "../activity/activity-types";
import { DefinitionText } from "../catalogue/DefinitionContent";
import { ReferenceText } from "../references/ReferenceText";
import "../catalogue/catalogue.css";
import "./overview.css";
import "../activity/activity.css";

const label: Record<string, string> = {
  ready: "In progress",
  "needs-check": "Needs review",
  blocked: "Blocked",
  complete: "Checked",
  earlier: "Earlier context",
};
function workReason(work: WorkItem) {
  if (work.reason.startsWith("Company context changed"))
    return "Company instructions have changed since this task was recorded. Review the saved work before continuing.";
  if (work.state === "needs-check")
    return "Work has been saved. Its review still needs to be recorded.";
  return work.reason;
}
const workStages = [
  {
    title: "Task brief",
    description: "The goal, inputs and scope of the requested task.",
  },
  {
    title: "Work and outputs",
    description:
      "What was produced, with supporting evidence and outstanding questions.",
  },
  {
    title: "Review and handover",
    description: "What was checked, the outcome and what needs to happen next.",
  },
];
function eventTitle(summary: string) {
  return summary
    .replace(/^Understand /, "Task brief · ")
    .replace(/^Work (output|review)/, "Work and outputs · $1")
    .replace(/^Check /, "Review and handover · ");
}
function revealWorkSection(id: string) {
  const section = document.getElementById(id);
  if (!section) return;
  if (section instanceof HTMLDetailsElement) section.open = true;
  section.scrollIntoView({ block: "nearest", behavior: "instant" });
  (section.querySelector("summary") ?? section).focus();
}
const timeLabel = (value: string) =>
  new Date(value).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
const stateTone: Record<string, string> = {
  ready: "progress",
  "needs-check": "review",
  blocked: "blocked",
  complete: "checked",
};
function statusSummary(groups: { root: WorkItem }[]) {
  const names: [string, string][] = [
    ["progress", "in progress"],
    ["review", "to review"],
    ["blocked", "blocked"],
    ["checked", "checked"],
  ];
  return names
    .map(([tone, name]) => ({
      tone,
      name,
      count: groups.filter(
        ({ root }) =>
          !earlierContext(root) &&
          (stateTone[root.state] ?? "progress") === tone,
      ).length,
    }))
    .filter(({ count }) => count > 0);
}
// The eyebrow and edge colour of an action card, from its most urgent member.
function actionKind(members: WorkItem[]) {
  if (members.some((w) => w.state === "blocked" && !earlierContext(w)))
    return { tone: "blocked", label: "Blocked" };
  if (members.some((w) => w.attention))
    return { tone: "review", label: "Input requested" };
  if (members.some((w) => w.state === "needs-check"))
    return { tone: "review", label: "Review requested" };
  return { tone: "proposal", label: "Proposed workflow" };
}
function relativeTime(value: string) {
  const then = new Date(value);
  const minutes = Math.round((Date.now() - then.getTime()) / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}h ago`;
  const days = Math.floor(minutes / (24 * 60));
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return then.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
const openWork = (id: string) => {
  window.location.hash = `/activity?work=${encodeURIComponent(id)}`;
};
async function saveWork(payload: Record<string, unknown>) {
  const response = await fetch("/api/brain/work", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      company: companyId,
      revision: brain.revision,
      workRevision: brain.agent.revision,
      ...payload,
    }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Could not save work.");
  return result as { id: string; process?: string };
}
function ContinueWork({
  work,
  id = "work-ai-continuation",
}: {
  work: WorkItem;
  id?: string;
}) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">(
    "idle",
  );
  const prompt = work.mappingSource
    ? `Help me clarify and map a repeatable process in the ${companyName} company workspace (company ID: ${companyId}). Mapping work ID: ${work.id}. Source work ID: ${work.mappingSource}. Read AGENTS.md, BUSINESS.md, ${brain.agents.find((agent) => agent.id === "agent.process-mapper")?.source ?? "resources/agents/profiles/process-mapper.md"} and _shared/business-md/mapping.md. Read work/${work.id}/request.md and clarification.md, then work/${work.mappingSource}/request.md, draft-process.md and the relevant saved evidence. Resume this mapping work; do not create a duplicate. Answer what the evidence establishes, then ask me the remaining clarification questions in small batches. Record my answers and obtain my confirmation before marking clarification confirmed. Map the states, actions, starts and subprocesses in the source proposal, using existing ontology IDs. Record mapping outputs and checks in work/${work.id}/. Keep it a proposal for my review in Activity; do not assume permission for external actions.`
    : `Continue the task “${workTitle(work)}” in the ${companyName} company workspace. Read AGENTS.md and work/${work.id}/request.md, then run node _tools/agent.mjs next ${work.id}. Use the saved brief, outputs and review to establish what is done and what remains. Follow any linked process or action, preserve existing evidence, and record further work in this same work item. Do not assume permission for external actions from the saved process.`;
  return (
    <details id={id} className="work-evidence work-continue">
      <summary>
        <Copy size={15} />
        {work.mappingSource
          ? "Clarify this process with AI"
          : "Continue with AI"}
        <ChevronDown size={14} />
      </summary>
      <p>
        Copy this prompt into your AI tool to pick up from the saved work. It
        will need access to the {companyName} workspace.
      </p>
      <p className="work-continuation-prompt">{prompt}</p>
      <Button
        variant="outline"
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
            field.setAttribute("aria-label", "Continuation prompt");
            button.parentElement?.appendChild(field);
            try {
              field.focus();
              field.select();
              setCopyState(document.execCommand("copy") ? "copied" : "failed");
            } catch {
              setCopyState("failed");
            } finally {
              field.remove();
              button.focus();
            }
          }
        }}
      >
        <Copy size={14} />
        {copyState === "copied"
          ? "Copied"
          : work.mappingSource
            ? "Copy clarification prompt"
            : "Copy continuation prompt"}
      </Button>
      <p role="status">
        {copyState === "failed"
          ? "Copy unavailable. Select and copy the prompt above."
          : copyState === "copied"
            ? "Ready to paste into your AI tool."
            : ""}
      </p>
    </details>
  );
}
function WorkForm({ work }: { work: WorkItem }) {
  const draft = work.draft;
  const mapping = brain.agent.work.find(
    (item) => item.mappingSource === work.id,
  );
  const mapperAvailable = brain.agents.some(
    (agent) => agent.id === "agent.process-mapper" && agent.status === "active",
  );
  const [title, setTitle] = useState(draft?.title ?? "");
  const [summary, setSummary] = useState(draft?.summary ?? "");
  const [body, setBody] = useState(draft?.body ?? "");
  const [resolution, setResolution] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const proposalChanged =
    title !== draft?.title ||
    summary !== draft?.summary ||
    body !== draft?.body;
  async function submit(payload: Record<string, unknown>) {
    setSaving(true);
    setError("");
    try {
      const result = await saveWork({ id: work.id, ...payload });
      if (payload.action === "map-process") openWork(result.id);
      window.location.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
      setSaving(false);
    }
  }
  return (
    <>
      {work.mappingSource && work.clarification && (
        <section className="work-proposal">
          <h3>Process clarification</h3>
          <p>
            {work.clarification.confirmed
              ? "Owner confirmation recorded. The mapped proposal still needs adoption."
              : "Confirm the interpretation with Process Mapper before adding the process to your library."}
          </p>
          <p className="work-record-id">
            Work ID: <code>{work.id}</code>
          </p>
          <button
            className="overview-link-button"
            onClick={() => openWork(work.mappingSource!)}
          >
            Open source work and proposal <ArrowRight size={14} />
          </button>
          <ol className="process-clarification-questions">
            {work.clarification.questions.map((question) => (
              <li key={question.id}>
                <strong>{question.question}</strong>
                <p>{question.answer || "Awaiting clarification"}</p>
              </li>
            ))}
          </ol>
          {work.clarification.confirmation_note && (
            <p>{work.clarification.confirmation_note}</p>
          )}
          <p>
            Use “Continue with AI” to answer with your AI tool. Your answers are
            saved with this work record.
          </p>
        </section>
      )}
      {work.attention && (
        <section className="work-attention">
          <h3>Input requested</h3>
          <p>{work.attention}</p>
          {!hosted && !work.mappingSource && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submit({ action: "resolve-input", summary: resolution });
              }}
            >
              <label>
                Response
                <textarea
                  required
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value)}
                  placeholder="Record the answer or decision…"
                />
              </label>
              <Button disabled={saving} type="submit">
                Resolve request
              </Button>
            </form>
          )}
        </section>
      )}
      {draft && !!(draft.summary.trim() || draft.body.trim()) && (
        <section className="work-proposal">
          <div className="work-section-title">
            <FileText size={16} />
            <h3>Proposed process</h3>
            <span className="catalogue-badge">
              {draft.status === "draft" ? "Awaiting decision" : draft.status}
            </span>
          </div>
          {draft.status === "draft" &&
            (mapping ? (
              <div className="work-mapping-handoff">
                <p>
                  {mapping.clarification?.confirmed
                    ? "Clarification confirmed. Review the mapped proposal before adoption."
                    : "Process Mapper is helping clarify this proposal. Open the mapping task for questions and the AI prompt."}
                </p>
                <Button variant="outline" onClick={() => openWork(mapping.id)}>
                  Open mapping task <ArrowRight size={14} />
                </Button>
              </div>
            ) : !hosted && mapperAvailable ? (
              <div className="work-mapping-handoff">
                <p>
                  Turn this repeatable task into a process map. Process Mapper
                  will help clarify the flow, objects and responsibilities.
                </p>
                <Button
                  variant="outline"
                  disabled={saving || proposalChanged}
                  onClick={() => void submit({ action: "map-process" })}
                >
                  Map with Process Mapper <ArrowRight size={14} />
                </Button>
                {proposalChanged && (
                  <p>
                    Save your proposal edits before starting the mapping task.
                  </p>
                )}
              </div>
            ) : null)}
          {draft.status === "draft" && !hosted ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submit({
                  action: "proposal",
                  decision: "save",
                  title,
                  summary,
                  body,
                });
              }}
            >
              <p>
                Capture the repeatable sequence. Keep observed steps and
                suggested improvements distinct.
              </p>
              <label>
                Process name
                <Input
                  required
                  maxLength={200}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
              <label>
                Summary
                <textarea
                  maxLength={2000}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                />
              </label>
              <label>
                States, actions and instructions
                <textarea
                  className="work-instructions"
                  maxLength={20000}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Describe what happened, reference the objects used, and link the evidence. Mark any proposed steps clearly."
                />
              </label>
              <p>
                Adding this to the library keeps it as a discovery draft, ready
                to refine on the process map.
              </p>
              <div className="work-form-actions">
                <Button type="submit" variant="outline" disabled={saving}>
                  Save
                </Button>
                <Button
                  type="button"
                  disabled={
                    saving || !title.trim() || !summary.trim() || !body.trim()
                  }
                  onClick={() =>
                    void submit({
                      action: "proposal",
                      decision: "adopt",
                      title,
                      summary,
                      body,
                    })
                  }
                >
                  Add to processes
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={saving}
                  onClick={() =>
                    void submit({
                      action: "proposal",
                      decision: "dismiss",
                      title,
                      summary,
                      body,
                    })
                  }
                >
                  Dismiss
                </Button>
              </div>
            </form>
          ) : (
            <>
              <h4>{draft.title}</h4>
              <p>{draft.summary}</p>
              <DefinitionText body={draft.body} />
              {draft.process && (
                <a
                  className="overview-link-button"
                  href={`#/processes/${draft.process}`}
                >
                  Open process <ArrowRight size={14} />
                </a>
              )}
            </>
          )}
        </section>
      )}
      {error && (
        <p role="alert" className="work-error">
          {error}
        </p>
      )}
    </>
  );
}
function NewWork({ close }: { close: () => void }) {
  const [summary, setSummary] = useState("");
  const [title, setTitle] = useState("");
  const [target, setTarget] = useState("none");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <SheetContent className="definition-sheet work-sheet">
        <SheetHeader>
          <SheetTitle>New work item</SheetTitle>
          <SheetDescription>
            Record the task and choose the process to follow.
          </SheetDescription>
        </SheetHeader>
        <form
          className="work-new-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setSaving(true);
            setError("");
            const slug = title
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, "-")
              .replace(/^-|-$/g, "")
              .slice(0, 55);
            const id = `work-${slug || "task"}-${crypto.randomUUID().slice(0, 8)}`;
            try {
              await saveWork({ action: "create", id, target, title, summary });
              openWork(id);
              window.location.reload();
            } catch (e) {
              setError(
                e instanceof Error ? e.message : "Could not create work.",
              );
              setSaving(false);
            }
          }}
        >
          <label>
            Work title
            <Input
              required
              maxLength={85}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Organise company Memory into project folders"
            />
          </label>
          <label>
            What outcome are we working toward?
            <textarea
              required
              maxLength={1000}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Describe the result, scope and any known next step…"
            />
          </label>
          <label>
            Process
            <select value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="none">No existing process</option>
              {brain.processes
                .filter((p) => p.process_role !== "company-root")
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
            </select>
          </label>
          <p>
            {target === "none"
              ? "The task brief will guide this work. A reusable process can be proposed later if needed."
              : "This work will reference the selected process and its current company context."}{" "}
            Creating a work item records the task; it does not start work
            automatically.
          </p>
          {error && (
            <p role="alert" className="work-error">
              {error}
            </p>
          )}
          <Button type="submit" disabled={saving}>
            {saving ? "Creating…" : "Create work item"}
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}
export function Activity({ workId }: { workId: string | null }) {
  const [snapshot, setSnapshot] = useState(brain);
  const [actionNotice, setActionNotice] = useState("");
  const [refreshError, setRefreshError] = useState("");
  const [syncing, setSyncing] = useState(false);
  const savingAction = useRef(false);
  async function updateActions() {
    setSyncing(true);
    try {
      setSnapshot(await refreshCompanySnapshot());
      setRefreshError("");
    } catch {
      setRefreshError(
        "Your decision was saved, but the action list could not update. Refresh the list before taking another action.",
      );
    } finally {
      setSyncing(false);
    }
  }
  async function saveQuickAction(payload: Record<string, unknown>) {
    if (savingAction.current || refreshError)
      throw new Error(
        "Wait for the action list to update before saving another decision.",
      );
    savingAction.current = true;
    setSyncing(true);
    try {
      await saveWork(payload);
      setActionNotice(
        payload.decision === "adopt"
          ? "Proposal approved and added to processes."
          : payload.decision === "dismiss"
            ? "Proposal rejected."
            : "Response saved.",
      );
      await updateActions();
    } finally {
      savingAction.current = false;
      setSyncing(false);
    }
  }
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [creating, setCreating] = useState(false);
  const [quickAction, setQuickAction] = useState<string | null>(null);
  const work = snapshot.agent.work;
  const selected = work.find((w) => w.id === workId);
  const groups = activityGroups(work);
  const actions = groups.filter((group) => group.actions.length);
  const visible = activityGroups(work, query, filter);
  const parts = selected ? work.filter((w) => w.parentId === selected.id) : [];
  const parent = selected?.parentId
    ? work.find((w) => w.id === selected.parentId)
    : null;
  const hasDecision =
    !!selected &&
    (!!selected.attention ||
      (!!selected.mappingSource && !selected.clarification?.confirmed) ||
      (selected.draft?.status === "draft" &&
        !!(selected.draft.summary.trim() || selected.draft.body.trim())));
  const actionableParts = parts.filter((part) => attentionReasons(part).length);
  const process = snapshot.processes.find((p) => p.id === selected?.process);
  const target = snapshot.index.find((entry) => entry.id === selected?.target);
  const step = process?.steps.find((entry) => entry.id === selected?.target);
  return (
    <section className="overview-page business-activity">
      <div className="activity-page-header">
        <div>
          <h1>Activity</h1>
          <p>
            {actions.length
              ? `${actions.length} ${actions.length === 1 ? "item needs" : "items need"} you`
              : "Nothing needs you right now"}
            {groups.length > 0 &&
              ` · ${groups.length} ${groups.length === 1 ? "piece" : "pieces"} of work`}
          </p>
        </div>
        <div className="activity-header-side">
          {groups.length > 0 && (
            <ul className="activity-summary" aria-label="Work by status">
              {statusSummary(groups).map(({ tone, count, name }) => (
                <li key={tone}>
                  <span className={`activity-dot ${tone}`} aria-hidden="true" />
                  <strong>{count}</strong> {name}
                </li>
              ))}
            </ul>
          )}
          {!hosted && (
            <Button onClick={() => setCreating(true)}>
              <Plus data-icon="inline-start" />
              New work item
            </Button>
          )}
        </div>
      </div>
      <MemoryReviewNotice />
      <div className="activity-columns">
        <section
          className="activity-for-you"
          aria-labelledby="action-items-title"
        >
          <div className="activity-column-heading">
            <h2 id="action-items-title">
              Needs you <span className="overview-count">{actions.length}</span>
            </h2>
          </div>
          <p className="activity-action-notice" role="status">
            {actionNotice}
          </p>
          {refreshError && (
            <div className="activity-action-refresh">
              <p role="alert">{refreshError}</p>
              <Button
                variant="outline"
                disabled={syncing}
                onClick={() => void updateActions()}
              >
                {syncing ? "Updating…" : "Refresh action list"}
              </Button>
            </div>
          )}
          {actions.length ? (
            <div className="activity-action-list">
              {actions.map((item) => {
                const kind = actionKind(item.actions.map((a) => a.work));
                return (
                  <article
                    className={`activity-action-card ${kind.tone}`}
                    key={item.root.id}
                  >
                    <h3>{workTitle(item.root)}</h3>
                    <div className="activity-action-meta">
                      <span className="activity-action-kind">
                        <span
                          className={`activity-dot ${kind.tone}`}
                          aria-hidden="true"
                        />
                        {kind.label}
                        {item.actions.length > 1 &&
                          ` · ${item.actions.length} items`}
                      </span>
                      <time
                        dateTime={item.updated}
                        title={timeLabel(item.updated)}
                      >
                        {relativeTime(item.updated)}
                      </time>
                    </div>
                    <p>
                      {item.actions
                        .map(
                          (action) =>
                            `${action.work.parentId ? workTitle(action.work) + ": " : ""}${action.reason}`,
                        )
                        .join(" ")}
                    </p>
                    <div className="activity-card-controls">
                      <Button
                        size="sm"
                        variant={
                          quickAction === item.root.id ? "outline" : "default"
                        }
                        aria-expanded={quickAction === item.root.id}
                        aria-controls={`quick-actions-${item.root.id}`}
                        onClick={() =>
                          setQuickAction(
                            quickAction === item.root.id ? null : item.root.id,
                          )
                        }
                      >
                        {quickAction === item.root.id
                          ? "Close actions"
                          : "Take action"}
                        <ChevronDown data-icon="inline-end" />
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openWork(item.root.id)}
                      >
                        View work
                      </Button>
                    </div>
                    {quickAction === item.root.id && (
                      <fieldset
                        disabled={syncing || !!refreshError}
                        id={`quick-actions-${item.root.id}`}
                        className="activity-quick-actions"
                      >
                        {item.members
                          .filter((member) => attentionReasons(member).length)
                          .map((member) => {
                            const mapping = work.find(
                              (candidate) =>
                                candidate.mappingSource === member.id,
                            );
                            return (
                              <QuickWorkActions
                                key={member.id}
                                work={member}
                                mapping={mapping}
                                readOnly={hosted}
                                save={saveQuickAction}
                                continuation={
                                  <ContinueWork
                                    work={mapping ?? member}
                                    id={`quick-continue-${member.id}`}
                                  />
                                }
                              />
                            );
                          })}
                      </fieldset>
                    )}
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="activity-empty activity-empty-card">
              <span className="activity-empty-check" aria-hidden="true">
                <Check size={18} />
              </span>
              <h3>Nothing needs attention</h3>
              <p>
                When an agent needs a decision or a review, it will appear here.
              </p>
            </div>
          )}
        </section>
        <section className="activity-all" aria-labelledby="activity-feed-title">
          <div className="activity-column-heading">
            <h2 id="activity-feed-title">
              All work <span className="overview-count">{groups.length}</span>
            </h2>
            {groups.length > 0 && (
              <div className="activity-filters">
                <div className="activity-search">
                  <Search size={16} aria-hidden="true" />
                  <Input
                    type="search"
                    aria-label="Search activity"
                    placeholder="Search activity"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>
                <div className="activity-select">
                  <select
                    aria-label="Filter activity by work status"
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                  >
                    <option value="all">All work</option>
                    {Object.entries(label).map(([value, name]) => (
                      <option key={value} value={value}>
                        {name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={16} aria-hidden="true" />
                </div>
              </div>
            )}
          </div>
          <div className="activity-feed">
            {visible.map((group) => {
              const tone = earlierContext(group.root)
                ? "earlier"
                : (stateTone[group.root.state] ?? "progress");
              const workflow = snapshot.processes.find(
                (p) => p.id === group.root.process,
              );
              return (
                <button
                  className="activity-task-row activity-event"
                  key={group.root.id}
                  onClick={() => openWork(group.root.id)}
                >
                  <span className="activity-event-icon">
                    <FileText size={16} />
                  </span>
                  <div className="activity-event-content">
                    <h3>{workTitle(group.root)}</h3>
                    <span className="activity-work-tags">
                      {workflow && (
                        <span className="activity-work-tag" title="Workflow">
                          <Workflow size={12} aria-hidden="true" />
                          {workflow.title}
                        </span>
                      )}
                      {(group.root.people ?? []).map((id) => (
                        <span
                          className="activity-work-tag"
                          key={id}
                          title="Requested by"
                        >
                          <UserRound size={12} aria-hidden="true" />
                          {snapshot.people.find((person) => person.id === id)
                            ?.title ?? id}
                        </span>
                      ))}
                      {group.root.area && (
                        <span className="activity-work-tag" title="Work area">
                          <FolderOpen size={12} aria-hidden="true" />
                          {group.root.area}
                        </span>
                      )}
                      {group.members.length > 1 && (
                        <span className="activity-work-tag">
                          {group.members.length} parts
                        </span>
                      )}
                    </span>
                  </div>
                  <span className="activity-task-status">
                    <span
                      className={`activity-dot ${tone}`}
                      aria-hidden="true"
                    />
                    {earlierContext(group.root)
                      ? "Earlier context"
                      : label[group.root.state]}
                  </span>
                  <time
                    className="activity-task-time"
                    dateTime={group.updated}
                    title={timeLabel(group.updated)}
                  >
                    {relativeTime(group.updated)}
                  </time>
                </button>
              );
            })}
            {!visible.length &&
              (groups.length ? (
                <div className="activity-empty">
                  <h3>No matching activity</h3>
                  <p>Try another search or work status.</p>
                </div>
              ) : (
                <div className="activity-feed-empty">
                  <span className="activity-feed-empty-icon" aria-hidden="true">
                    <ActivityIcon size={20} />
                  </span>
                  <h3>No work recorded yet</h3>
                  <p>
                    Work appears here as soon as you or an agent starts
                    something. Each item shows its workflow, who asked for it
                    and where it’s up to.
                  </p>
                  <div className="activity-feed-empty-actions">
                    {!hosted && (
                      <Button onClick={() => setCreating(true)}>
                        <Plus data-icon="inline-start" />
                        New work item
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      onClick={() => {
                        window.location.hash = "/processes/workflows";
                      }}
                    >
                      Browse workflows
                    </Button>
                  </div>
                </div>
              ))}
          </div>
          {visible.length > 0 && (
            <p className="activity-source-note">
              Newest first. Stage checks and individual updates are kept inside
              each work item. Earlier context means instructions changed; it
              does not mean the delivered output failed.
            </p>
          )}
        </section>
      </div>
      {creating && <NewWork close={() => setCreating(false)} />}
      <Sheet
        open={!!workId}
        onOpenChange={(open) => {
          if (!open) window.location.hash = "/activity";
        }}
      >
        <SheetContent className="definition-sheet work-sheet work-item-sheet">
          <SheetHeader className="work-item-header">
            <SheetTitle>
              {selected ? workTitle(selected) : "Work item unavailable"}
            </SheetTitle>
            <SheetDescription className="sr-only">
              {selected
                ? "Work summary, next actions, resources used and supporting evidence."
                : "This work item is not recorded in the selected company."}
            </SheetDescription>
            {selected && (
              <div className="work-item-meta">
                <span
                  className={`work-state-tag ${hasDecision ? "decision" : selected.state === "complete" ? "checked" : ""}`}
                >
                  {hasDecision
                    ? "Needs your input"
                    : earlierContext(selected)
                      ? "Earlier context"
                      : label[selected.state]}
                </span>
                {(selected.people ?? []).map((id) => (
                  <span
                    className="activity-work-tag"
                    key={id}
                    title="Requested by"
                  >
                    <UserRound size={12} />
                    {snapshot.people.find((person) => person.id === id)
                      ?.title ?? id}
                  </span>
                ))}
                {selected.area && (
                  <span className="activity-work-tag">
                    <FolderOpen size={12} />
                    {selected.area}
                  </span>
                )}
                <time dateTime={selected.updated}>
                  {timeLabel(selected.updated)}
                </time>
              </div>
            )}
          </SheetHeader>
          {selected && (
            <div key={selected.id} className="work-item-grid">
              <section className="work-human-summary">
                <p className="work-lead">
                  {selected.summary || selected.title}
                </p>
                {selected.outputs.length > 0 && (
                  <button
                    className="work-text-link"
                    onClick={() => revealWorkSection("work-outputs")}
                  >
                    View the saved work
                    <ArrowUpRight size={14} />
                  </button>
                )}
                {parent && (
                  <button
                    className="work-text-link"
                    onClick={() => openWork(parent.id)}
                  >
                    Part of: {workTitle(parent)}
                    <ArrowRight size={14} />
                  </button>
                )}
                {!!parts.length && (
                  <details className="work-parts-disclosure">
                    <summary>
                      {parts.length} related parts
                      <ChevronDown size={14} />
                    </summary>
                    <div>
                      {parts.map((part) => (
                        <button key={part.id} onClick={() => openWork(part.id)}>
                          <span>{workTitle(part)}</span>
                          <ArrowRight size={14} />
                        </button>
                      ))}
                    </div>
                  </details>
                )}
              </section>
              <aside
                className="work-action-rail"
                aria-labelledby="work-actions-title"
              >
                <h3 id="work-actions-title">
                  {hasDecision || actionableParts.length
                    ? "Your next step"
                    : "Next steps"}
                </h3>
                <p>
                  {selected.attention
                    ? selected.attention
                    : selected.mappingSource
                      ? "Review the process questions and continue the clarification."
                      : hasDecision
                        ? "Review the proposed process before adding it to your library."
                        : actionableParts.length
                          ? "A related part of this work has a decision waiting."
                          : earlierContext(selected)
                            ? "The saved work is available below. Review the changed instructions before continuing."
                            : selected.state === "complete"
                              ? "No decision is waiting on you. The saved work and its supporting record are available below."
                              : workReason(selected)}
                </p>
                <div className="work-rail-buttons">
                  {hasDecision ? (
                    <Button onClick={() => revealWorkSection("work-decisions")}>
                      {selected.attention
                        ? "Respond to request"
                        : selected.mappingSource
                          ? "Review clarification"
                          : "Review proposed process"}
                      <ArrowUpRight size={14} />
                    </Button>
                  ) : (
                    selected.outputs.length === 0 && (
                      <Button
                        onClick={() =>
                          revealWorkSection("work-original-request")
                        }
                      >
                        Review the brief
                        <ArrowUpRight size={14} />
                      </Button>
                    )
                  )}
                  <Button
                    variant="outline"
                    onClick={() => revealWorkSection("work-ai-continuation")}
                  >
                    Continue with AI
                  </Button>
                </div>
                {!!actionableParts.length && (
                  <div className="work-part-actions">
                    <h4>Decisions in related work</h4>
                    {actionableParts.map((part) => (
                      <button key={part.id} onClick={() => openWork(part.id)}>
                        {workTitle(part)}
                        <ArrowRight size={14} />
                      </button>
                    ))}
                  </div>
                )}
                {!!selected.people?.length && (
                  <div className="work-requester">
                    <UserRound size={16} />
                    <div>
                      <strong>Requested by</strong>
                      <p>
                        {selected.people
                          .map(
                            (id) =>
                              snapshot.people.find((person) => person.id === id)
                                ?.title ?? id,
                          )
                          .join(", ")}
                      </p>
                      {selected.area && <p>Area: {selected.area}</p>}
                    </div>
                  </div>
                )}
              </aside>
              <WorkResources work={selected} />
              <section className="work-record-panel">
                <h3>Work record</h3>
                <p className="work-section-note">
                  The detail behind the summary, ready for you or your AI.
                </p>
                {(hasDecision ||
                  selected.mappingSource ||
                  (selected.draft &&
                    !!(
                      selected.draft.summary.trim() ||
                      selected.draft.body.trim()
                    ))) && (
                  <details id="work-decisions" className="work-evidence">
                    <summary>
                      <CircleHelp size={15} />
                      Reviews & decisions
                      <ChevronDown size={14} />
                    </summary>
                    <WorkForm
                      key={`${selected.id}:${selected.updated}`}
                      work={selected}
                    />
                  </details>
                )}
                <details id="work-original-request" className="work-evidence">
                  <summary>
                    <FileText size={15} />
                    Original request & scope
                    <ChevronDown size={14} />
                  </summary>
                  <p className="work-original-request">{selected.title}</p>
                  <DefinitionText body={selected.body} />
                </details>
                <details id="work-outputs" className="work-evidence">
                  <summary>
                    <Check size={15} />
                    Outputs & checks
                    <ChevronDown size={14} />
                  </summary>
                  <p className="work-output-status">{workReason(selected)}</p>
                  {workStages.map((stage, index) => {
                    const output = selected.outputs.find(
                      (entry) => entry.stage === index + 1,
                    );
                    return (
                      <details key={stage.title} className="work-stage">
                        <summary>
                          <span>{stage.title}</span>
                          <small>
                            {selected.stage === index + 1
                              ? "Current stage"
                              : output
                                ? "Saved"
                                : "Not recorded"}
                          </small>
                          <ChevronDown size={14} />
                        </summary>
                        <p>{stage.description}</p>
                        {output ? (
                          <DefinitionText body={output.body} />
                        ) : (
                          <p>No {stage.title.toLowerCase()} saved yet.</p>
                        )}
                      </details>
                    );
                  })}
                </details>
                <ContinueWork work={selected} />
                <details className="work-evidence work-process-context">
                  <summary>
                    <Workflow size={15} />
                    Linked instructions
                    <ChevronDown size={14} />
                  </summary>
                  <h3>
                    {selected.mappingSource
                      ? "Process mapping task"
                      : step
                        ? "Linked process and step"
                        : process
                          ? "Process reference"
                          : target?.kind === "action"
                            ? "Action reference"
                            : "No process linked"}
                  </h3>
                  {selected.mappingSource ? (
                    <p>
                      Clarify the repeatable work and prepare its proposed
                      process map. The original task and proposal stay linked
                      below.
                    </p>
                  ) : process ? (
                    <>
                      <a
                        className="overview-link-button"
                        href={`#/processes/${process.id}`}
                      >
                        <ReferenceText text={process.title} links={false} />
                        <ArrowRight size={14} />
                      </a>
                      {step ? (
                        <>
                          <p>
                            <strong>Linked step:</strong>{" "}
                            <ReferenceText text={step.title} links={false} />
                          </p>
                          <p>
                            This task references this step within the process
                            above.
                          </p>
                        </>
                      ) : (
                        <p>
                          This task references the whole process for guidance.
                          No specific action or step has been linked.
                        </p>
                      )}
                    </>
                  ) : target?.kind === "action" ? (
                    <>
                      <a
                        className="overview-link-button"
                        href="#/business-map/actions"
                      >
                        {target.title}
                        <ArrowRight size={14} />
                      </a>
                      <p>
                        This task references this action. No parent process has
                        been linked.
                      </p>
                    </>
                  ) : (
                    <p>
                      This task has no linked business process.{" "}
                      {selected.draft?.status === "draft" &&
                      !!(
                        selected.draft.summary.trim() ||
                        selected.draft.body.trim()
                      )
                        ? "A proposed process is available for review below."
                        : selected.draft?.status === "adopted"
                          ? "A new process was added to the library from this work; its proposal is recorded below."
                          : "Its request defines the work to carry out."}
                    </p>
                  )}
                </details>

                {!!selected.prompts?.length && (
                  <details className="work-evidence">
                    <summary>
                      <FileText size={15} />
                      Follow-up requests
                      <ChevronDown size={14} />
                    </summary>
                    {selected.prompts.map((prompt) => (
                      <div key={prompt.id ?? prompt.path}>
                        <time dateTime={prompt.time}>
                          {timeLabel(prompt.time)}
                        </time>
                        <p className="work-original-request">{prompt.body}</p>
                      </div>
                    ))}
                  </details>
                )}
                <details className="work-evidence">
                  <summary>
                    <Clock3 size={15} />
                    Activity history
                    <span className="work-history-count">
                      {selected.events.length}
                    </span>
                    <ChevronDown size={14} />
                  </summary>
                  <ol className="work-history">
                    {selected.events.map((event) => (
                      <li key={event.id}>
                        <time dateTime={event.time}>
                          {timeLabel(event.time)}
                        </time>
                        <p>{eventTitle(event.summary)}</p>
                      </li>
                    ))}
                  </ol>
                </details>
                <details className="work-evidence">
                  <summary>
                    <FolderOpen size={15} />
                    Files & version details
                    <ChevronDown size={14} />
                  </summary>
                  <p>
                    Request file: <code>{selected.path}</code>
                  </p>
                  <p>
                    Company context: <code>{selected.sourceRevision}</code>
                  </p>
                  <p>{selected.reason}</p>
                </details>
              </section>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </section>
  );
}
