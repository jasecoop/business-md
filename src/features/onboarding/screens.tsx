import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { ArrowRight, Check, Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { refreshCompanySnapshot, type Brain } from "@/lib/brain";
import {
  profileApi,
  searchCatalogue,
  toolsApi,
  type CatalogueApp,
} from "./onboarding-api";
import { moveActive, searchApps, toolTint } from "./onboarding-tools";
import {
  addRecord,
  addTask,
  answerLink,
  answerOwner,
  builtSummary,
  choiceForKey,
  connectPosition,
  connectQuestions,
  draftFindings,
  recordChoices,
  taskSummary,
  toggleRecord,
  toggleTask,
  type Answers,
  type BuiltCounts,
  type Profile,
  type StepId,
  type ToolPick,
} from "./onboarding-model";

// Text typed into an add field but not yet added. Continue includes it, and
// a keyboard submit from inside the field adds it (phone keyboards don't
// always report Enter to the field itself).
export type PendingDraft = {
  patch: () => Partial<Answers>;
  commit: () => void;
};
export type ScreenProps = {
  step: StepId;
  // Registers (or clears, with null) the screen's unadded text.
  setPending: (draft: PendingDraft | null) => void;
  error?: string;
  // The Business Mapper had a draft in progress, so its brief was kept.
  briefKept?: boolean;
  // The profile Claude Code wrote, or null without one.
  profile: Profile | null;
  // True when the person came from Claude Code (the profile has their
  // business in it).
  claudeCode: boolean;
  answers: Answers;
  update: (patch: Partial<Answers>) => void;
  next: (patch?: Partial<Answers>) => Promise<void>;
  heading: RefObject<HTMLHeadingElement | null>;
};
const isEnter = (e: KeyboardEvent<HTMLElement>) =>
  e.key === "Enter" && !e.nativeEvent.isComposing;

// Registers a screen's unadded text with the shell while there is some.
function usePending(
  setPending: ScreenProps["setPending"],
  draft: string,
  patch: () => Partial<Answers>,
  commit: () => void,
) {
  const latest = useRef({ patch, commit });
  useEffect(() => {
    latest.current = { patch, commit };
  });
  const has = !!draft.trim();
  useEffect(() => {
    if (!has) return;
    const entry: PendingDraft = {
      patch: () => latest.current.patch(),
      commit: () => latest.current.commit(),
    };
    setPending(entry);
    return () => setPending(null);
  }, [has, setPending]);
}

function Title({
  heading,
  title,
  help,
}: {
  heading: ScreenProps["heading"];
  title: string;
  help?: ReactNode;
}) {
  return (
    <div className="onb-title">
      <h1 ref={heading} tabIndex={-1}>
        {title}
      </h1>
      {help && <p>{help}</p>}
    </div>
  );
}

export function Screen(props: ScreenProps) {
  const { step } = props;
  if (step === "email") return <EmailScreen {...props} />;
  if (step === "learnt") return <LearntScreen {...props} />;
  if (step === "tasks") return <TasksScreen {...props} />;
  if (step === "tools") return <ToolsScreen {...props} />;
  if (step === "records") return <RecordsScreen {...props} />;
  if (step.startsWith("link:") || step.startsWith("who:"))
    return <QuestionScreen {...props} />;
  if (step === "findings") return <FindingsScreen {...props} />;
  return <ReadyScreen {...props} />;
}

function EmailScreen({ answers, update, heading }: ScreenProps) {
  return (
    <>
      <Title
        heading={heading}
        title="What’s your email?"
        help="So we can send you Business.md updates and help if you get stuck. Your business stays on your computer."
      />
      <div className="onb-field">
        <input
          className="onb-text"
          type="email"
          autoFocus
          autoComplete="email"
          inputMode="email"
          aria-label="Email"
          placeholder="you@yourbusiness.com"
          value={answers.email}
          maxLength={254}
          onChange={(e) => update({ email: e.target.value })}
        />
        <label className="onb-tick">
          <input
            type="checkbox"
            checked={answers.tips}
            onChange={(e) => update({ tips: e.target.checked })}
          />
          Send me tips for getting more from Business.md
        </label>
      </div>
    </>
  );
}

// What Claude Code found: the business, the person's roles, connected tools
// and the notes it saved. The business and roles can be changed in place.
function LearntScreen({ answers, update, heading, profile }: ScreenProps) {
  const [editing, setEditing] = useState<"business" | "you" | null>(null);
  const [rolesDraft, setRolesDraft] = useState("");
  const connected = answers.tools.filter((t) => t.connected);
  const notes = profile?.learnt?.notes ?? [];
  const startRoles = () => {
    setRolesDraft(answers.roles.join(", "));
    setEditing("you");
  };
  const saveRoles = () => {
    update({
      roles: rolesDraft
        .split(",")
        .map((r) => r.trim())
        .filter(Boolean)
        .slice(0, 12),
    });
    setEditing(null);
  };
  const changeButton = (row: "business" | "you", label: string) =>
    editing === row ? (
      <button
        type="button"
        className="onb-row-action"
        onClick={() => (row === "you" ? saveRoles() : setEditing(null))}
      >
        Done
      </button>
    ) : (
      <button
        type="button"
        className="onb-row-action"
        onClick={() => (row === "you" ? startRoles() : setEditing(row))}
      >
        Change<span className="sr-only"> {label}</span>
      </button>
    );
  return (
    <>
      <Title
        heading={heading}
        title="Welcome. Here’s what we learnt"
        help="From your website and the tools you connected. Fix anything that’s off."
      />
      <dl className="onb-learnt">
        <div>
          <dt>The business</dt>
          <dd>
            {editing === "business" ? (
              <textarea
                className="onb-text onb-textarea"
                autoFocus
                aria-label="What the business does"
                rows={3}
                maxLength={1000}
                value={answers.description}
                onChange={(e) => update({ description: e.target.value })}
                onKeyDown={(e) => {
                  if (isEnter(e) && !e.shiftKey) {
                    e.preventDefault();
                    setEditing(null);
                  }
                }}
              />
            ) : (
              <span data-empty={!answers.description.trim() || undefined}>
                {answers.description.trim() || "Not described yet"}
              </span>
            )}
            {answers.website.trim() && (
              <small>From {answers.website.trim()}</small>
            )}
          </dd>
          {changeButton("business", "what the business does")}
        </div>
        <div>
          <dt>You</dt>
          <dd>
            {editing === "you" ? (
              <input
                className="onb-text onb-text-small"
                autoFocus
                aria-label="Your roles, separated by commas"
                value={rolesDraft}
                maxLength={300}
                placeholder="e.g. Founder or owner, Kitchen designer"
                onChange={(e) => setRolesDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (isEnter(e)) {
                    e.preventDefault();
                    saveRoles();
                  }
                }}
              />
            ) : (
              <span data-empty={!answers.roles.length || undefined}>
                {answers.roles.join(" · ") || "No role yet"}
              </span>
            )}
          </dd>
          {changeButton("you", "your roles")}
        </div>
        {connected.length > 0 && (
          <div>
            <dt>Connected</dt>
            <dd>
              <ul className="onb-pills" aria-label="Connected tools">
                {connected.map((tool) => (
                  <li key={tool.title}>{tool.title}</li>
                ))}
              </ul>
            </dd>
          </div>
        )}
        {notes.length > 0 && (
          <div className="onb-learnt-saved">
            <dt>Saved</dt>
            <dd>
              <span className="onb-saved-mark" aria-hidden="true" />
              <span>
                {notes.length} {notes.length === 1 ? "note" : "notes"} about
                your business in <strong>Intelligence</strong>
              </span>
            </dd>
          </div>
        )}
      </dl>
    </>
  );
}

// An add row that turns into a text field: "+ Add a task".
function AddRow({
  className,
  label,
  placeholder,
  maxLength,
  draft,
  setDraft,
  onAdd,
}: {
  className: string;
  label: string;
  placeholder: string;
  maxLength: number;
  draft: string;
  setDraft: (value: string) => void;
  onAdd: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const add = () => {
    onAdd();
    setAdding(false);
  };
  return adding ? (
    <div className={className} data-add data-editing>
      <Plus size={15} aria-hidden="true" />
      <input
        autoFocus
        aria-label={label}
        value={draft}
        maxLength={maxLength}
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => (draft.trim() ? add() : setAdding(false))}
        onKeyDown={(e) => {
          if (isEnter(e)) {
            e.preventDefault();
            add();
          } else if (e.key === "Escape") {
            e.preventDefault();
            setDraft("");
            setAdding(false);
          }
        }}
      />
    </div>
  ) : (
    <button
      type="button"
      className={className}
      data-add
      onClick={() => setAdding(true)}
    >
      <Plus size={15} aria-hidden="true" />
      {label}
    </button>
  );
}

function TasksScreen({ answers, update, heading, setPending }: ScreenProps) {
  const [draft, setDraft] = useState("");
  const addOwn = () => {
    update(addTask(answers, draft));
    setDraft("");
  };
  usePending(setPending, draft, () => addTask(answers, draft), addOwn);
  return (
    <>
      <Title
        heading={heading}
        title="What do you work on?"
        help="We suggested these from your role and your tools. Tick what’s yours and add anything missing."
      />
      <div className="onb-tasks" role="group" aria-label="Your tasks">
        {answers.tasks.map((task) => (
          <button
            type="button"
            role="checkbox"
            aria-checked={task.ticked}
            key={task.title}
            className="onb-task"
            onClick={() => update(toggleTask(answers, task.title))}
          >
            <span className="onb-check" aria-hidden="true">
              {task.ticked && <Check size={11} strokeWidth={3} />}
            </span>
            <span className="onb-task-title">{task.title}</span>
            <small>{task.source}</small>
          </button>
        ))}
        <AddRow
          className="onb-task"
          label="Add a task"
          placeholder="e.g. Plan the week’s fits"
          maxLength={160}
          draft={draft}
          setDraft={setDraft}
          onAdd={addOwn}
        />
      </div>
    </>
  );
}

// A tinted letter avatar; own tools get a dashed outline instead.
export function ToolAvatar({
  tool,
  size = 24,
}: {
  tool: Pick<ToolPick, "title" | "provider">;
  size?: number;
}) {
  const tint = toolTint(tool.title);
  return (
    <span
      className="onb-avatar"
      data-own={!tool.provider || undefined}
      style={{
        width: size,
        height: size,
        ...(tool.provider ? tint : {}),
      }}
      aria-hidden="true"
    >
      {tool.title.trim().charAt(0).toUpperCase()}
    </span>
  );
}

// The tools Claude Code found, plus any the person adds. Connections live
// in Claude Code, so there is nothing to connect here.
function ToolsScreen({ answers, update, heading }: ScreenProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CatalogueApp[]>([]);
  const [active, setActive] = useState(0);
  const term = query.trim();
  useEffect(() => {
    if (!term) return;
    let current = true;
    const timer = setTimeout(() => {
      void searchApps(term, searchCatalogue).then((found) => {
        if (current) {
          setResults(found);
          setActive(0);
        }
      });
    }, 200);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [term]);
  const chosen = (title: string) =>
    answers.tools.some(
      (t) => t.title.trim().toLowerCase() === title.trim().toLowerCase(),
    );
  type Option = { key: string; pick: ToolPick; app?: CatalogueApp };
  const options: Option[] = term
    ? [
        ...results
          .filter((app) => !chosen(app.title))
          .slice(0, 5)
          .map((app) => ({
            key: app.id,
            app,
            pick: {
              title: app.title,
              summary: app.summary,
              provider: app.id,
              url: app.url,
            },
          })),
        ...(chosen(term) ||
        results.some((r) => r.title.toLowerCase() === term.toLowerCase())
          ? []
          : [{ key: "own", pick: { title: term, summary: "" } }]),
      ]
    : [];
  const at = Math.min(Math.max(0, active), options.length - 1);
  const add = (pick: ToolPick) => {
    if (!chosen(pick.title)) update({ tools: [...answers.tools, pick] });
    setQuery("");
    setResults([]);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setActive(moveActive(at, e.key === "ArrowDown" ? 1 : -1, options.length));
    } else if (e.key === "Enter" && term) {
      // Enter adds the highlighted result; with an empty search it submits
      // the screen as usual.
      e.preventDefault();
      const option = options[at];
      if (option) add(option.pick);
    } else if (e.key === "Escape" && term) {
      e.preventDefault();
      setQuery("");
    }
  };
  const optionId = (i: number) => `onb-tool-option-${i}`;
  return (
    <>
      <Title
        heading={heading}
        title="Which tools do you use?"
        help={
          answers.tools.some((t) => t.connected)
            ? "We found these connected to Claude Code. Add anything else you use."
            : "Add the tools your business runs on, like your email, CRM or accounts."
        }
      />
      {answers.tools.length > 0 && (
        <ul className="onb-tool-list" aria-label="Your tools">
          {answers.tools.map((tool) => (
            <li key={tool.title}>
              <ToolAvatar tool={tool} size={26} />
              <span className="onb-tool-name">{tool.title}</span>
              <span className="onb-tool-state" data-connected={tool.connected || undefined}>
                <i aria-hidden="true" />
                {tool.connected ? "Connected in Claude Code" : "Added by you"}
              </span>
              <button
                type="button"
                aria-label={`Remove ${tool.title}`}
                onClick={() =>
                  update({ tools: answers.tools.filter((t) => t !== tool) })
                }
              >
                <X size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="onb-combobox">
        <div className="onb-search">
          <Search size={16} aria-hidden="true" />
          <input
            autoFocus
            aria-label="Add another tool"
            role="combobox"
            aria-expanded={options.length > 0}
            aria-controls="onb-tool-results"
            aria-autocomplete="list"
            aria-activedescendant={options.length ? optionId(at) : undefined}
            value={query}
            placeholder="Add another tool, e.g. Google Sheets"
            maxLength={100}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKey}
          />
        </div>
        {options.length > 0 && (
          <ul className="onb-results" id="onb-tool-results" role="listbox">
            {options.map((option, i) => (
              <li
                key={option.key}
                id={optionId(i)}
                role="option"
                aria-selected={i === at}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => add(option.pick)}
              >
                {option.app ? (
                  <ToolAvatar tool={option.pick} size={30} />
                ) : (
                  <span className="onb-own-mark" aria-hidden="true">
                    <Plus size={14} />
                  </span>
                )}
                <span className="onb-result-text">
                  <strong>
                    {option.app ? option.pick.title : `Add “${term}”`}
                  </strong>
                  <small>
                    {option.app
                      ? option.app.category
                      : "Not in the list? Add it as your own tool."}
                  </small>
                </span>
                {i === at && (
                  <kbd className="onb-result-enter" aria-hidden="true">
                    Enter
                  </kbd>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

// Compact record cards, three to a row.
function RecordsScreen({ answers, update, heading, setPending }: ScreenProps) {
  const choices = recordChoices(answers);
  const [draft, setDraft] = useState("");
  const addOwn = () => {
    update(addRecord(answers, draft));
    setDraft("");
  };
  usePending(setPending, draft, () => addRecord(answers, draft), addOwn);
  return (
    <>
      <Title
        heading={heading}
        title="List the key objects of your business that result in revenue"
        help={`For example designs, clients, customers or orders. We found ${choices.length} in your tools and tasks; untick any that don’t fit, and add what’s missing.`}
      />
      <div className="onb-records" role="group" aria-label="Kinds of record">
        {choices.map(({ record, ticked, custom }) => (
          <button
            type="button"
            role="checkbox"
            aria-checked={ticked}
            key={record.name}
            className="onb-record"
            onClick={() => update(toggleRecord(answers, record.name))}
          >
            <span className="onb-check" aria-hidden="true">
              {ticked && <Check size={9} strokeWidth={4} />}
            </span>
            <span className="onb-record-text">
              <strong>{record.name}</strong>
              <small>
                {record.sources.length
                  ? record.sources.join(", ")
                  : custom
                    ? "Added by you"
                    : "Most businesses"}
              </small>
            </span>
          </button>
        ))}
        <AddRow
          className="onb-record"
          label="Add another"
          placeholder="e.g. Suppliers"
          maxLength={60}
          draft={draft}
          setDraft={setDraft}
          onAdd={addOwn}
        />
      </div>
    </>
  );
}

// One "How things connect" question: how two records link, or who does a
// task. Numbered answers; a click or number key moves on.
function QuestionScreen({ step, answers, next, heading }: ScreenProps) {
  const entry = connectQuestions(answers).find((q) => q.step === step);
  const { index, total } = connectPosition(step, answers);
  const chosen = entry
    ? entry.kind === "link"
      ? answers.links[entry.question.id]
      : answers.taskOwners[entry.question.id]
    : undefined;
  const pick = (label: string) => {
    if (!entry) return;
    void next(
      entry.kind === "link"
        ? answerLink(answers, entry.question.id, label)
        : answerOwner(answers, entry.question.id, label),
    );
  };
  const onKey = useEffectEvent((e: globalThis.KeyboardEvent) => {
    if (!entry || e.metaKey || e.ctrlKey || e.altKey) return;
    if ((e.target as HTMLElement | null)?.closest("input, textarea")) return;
    const label = choiceForKey(e.key, entry.question);
    if (label) {
      e.preventDefault();
      pick(label);
    }
  });
  useEffect(() => {
    const listener = (e: globalThis.KeyboardEvent) => onKey(e);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
  if (!entry) return null;
  const { question } = entry;
  return (
    <>
      {question.from && question.to && (
        <div className="onb-pair">
          <span>{question.from}</span>
          <ArrowRight size={14} aria-hidden="true" />
          <span>{question.to}</span>
        </div>
      )}
      <Title
        heading={heading}
        title={question.question}
        help={`How things connect · question ${index} of ${total}`}
      />
      <div
        className="onb-options"
        role="radiogroup"
        aria-label={question.question}
      >
        {question.options.map((option, i) => (
          <button
            type="button"
            role="radio"
            aria-checked={chosen === option.label}
            key={option.label}
            className="onb-option"
            onClick={() => pick(option.label)}
          >
            <kbd aria-hidden="true">{i + 1}</kbd>
            <span>{option.label}</span>
            {chosen === option.label && (
              <Check size={16} strokeWidth={2.5} aria-hidden="true" />
            )}
          </button>
        ))}
      </div>
    </>
  );
}

// Review your map: the records, links and tasks found, each easy to
// correct, before Claude Code builds from them.
function FindingsScreen({ answers, update, heading }: ScreenProps) {
  const findings = draftFindings(answers);
  const setRejected = (id: string, rejected: boolean) =>
    update({
      rejectedLinks: rejected
        ? [...new Set([...answers.rejectedLinks, id])]
        : answers.rejectedLinks.filter((x) => x !== id),
    });
  return (
    <>
      <Title
        heading={heading}
        title={`Here’s how ${answers.name.trim() || "your business"} fits together`}
        help="Your findings. Remove anything that’s wrong, then we’ll build your Control Station."
      />
      <div className="onb-review-groups">
        <section className="onb-review" aria-labelledby="onb-review-records">
          <h2 id="onb-review-records">
            Important records · {findings.records.length}
          </h2>
          {findings.records.length ? (
            <ul className="onb-review-records">
              {findings.records.map((record) => (
                <li key={record.name}>
                  {record.name}
                  <button
                    type="button"
                    aria-label={`Remove ${record.name}`}
                    onClick={() => update(toggleRecord(answers, record.name))}
                  >
                    <X size={13} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="onb-hint">
              No records left. Go back to Important records to add some.
            </p>
          )}
        </section>
        {findings.links.length > 0 && (
          <section className="onb-review" aria-labelledby="onb-review-links">
            <h2 id="onb-review-links">How they connect</h2>
            <ul className="onb-review-links">
              {findings.links.map((link) => (
                <li key={link.id} data-rejected={link.rejected || undefined}>
                  <span>{link.text}</span>
                  <span
                    className="onb-segmented"
                    role="radiogroup"
                    aria-label={link.text}
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={!link.rejected}
                      onClick={() => setRejected(link.id, false)}
                    >
                      Right
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={link.rejected}
                      onClick={() => setRejected(link.id, true)}
                    >
                      Not right
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {findings.tasks.length > 0 && (
          <section className="onb-review" aria-labelledby="onb-review-tasks">
            <h2 id="onb-review-tasks">What you do</h2>
            <p className="onb-review-tasks">
              {findings.tasks.map(taskSummary).join(" · ")}
            </p>
          </section>
        )}
      </div>
    </>
  );
}

const buildInstruction = "Build my Control Station from my onboarding answers";
type Preview = { id: string; title: string; group?: string; color?: string };
// What the built workspace holds, and its main processes for the preview,
// in department order. Tools are counted from the tools catalogue, where
// onboarding saves them, when it can be read.
function summarise(brain: Brain, catalogue: unknown[] | null) {
  const groupIndex = (id?: string | null) => {
    const i = brain.groups.findIndex((g) => g.id === id);
    return i < 0 ? brain.groups.length : i;
  };
  const processes = brain.processes
    .filter((p) => p.process_role !== "company-root")
    .sort((a, b) => groupIndex(a.group) - groupIndex(b.group));
  const counts: BuiltCounts = {
    departments: brain.groups.length,
    records: brain.objects.length,
    processes: processes.length,
    people: brain.people.length,
    tools:
      catalogue?.length ??
      brain.tools.filter((t) => !t.resourceType || t.resourceType === "tool")
        .length,
  };
  const preview: Preview[] = processes.slice(0, 4).map((p) => {
    const group = brain.groups.find((g) => g.id === p.group);
    return { id: p.id, title: p.title, group: group?.name, color: group?.color };
  });
  return { counts, preview };
}

// The final screen: waits for Claude Code to build the workspace, then
// shows what it made.
function ReadyScreen({ answers, heading, profile, claudeCode, briefKept }: ScreenProps) {
  const [status, setStatus] = useState(profile?.status);
  const [folder, setFolder] = useState(profile?.folder);
  const [built, setBuilt] = useState<ReturnType<typeof summarise> | null>(null);
  const [copied, setCopied] = useState(false);
  const isBuilt = status === "built";
  useEffect(() => {
    if (isBuilt) return;
    let live = true;
    const check = () =>
      void profileApi.get().then(
        (p) => {
          if (!live) return;
          setStatus(p?.status);
          if (p?.folder) setFolder(p.folder);
        },
        () => undefined,
      );
    check();
    const timer = setInterval(check, 3000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [isBuilt]);
  useEffect(() => {
    if (!isBuilt) return;
    let live = true;
    void Promise.all([
      refreshCompanySnapshot(),
      toolsApi.list().then(
        (data) =>
          data.tools.filter((t) => !t.resourceType || t.resourceType === "tool"),
        () => null,
      ),
    ]).then(
      ([brain, catalogue]) => live && setBuilt(summarise(brain, catalogue)),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [isBuilt]);
  const open = () => {
    const url = new URL(window.location.href);
    url.hash = "/processes";
    window.location.assign(url);
    window.location.reload();
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(buildInstruction);
      setCopied(true);
    } catch {
      // Selecting the text by hand still works.
    }
  };
  if (!isBuilt)
    return (
      <>
        <div className="onb-building-title">
          <span className="onb-spinner" aria-hidden="true" />
          <Title
            heading={heading}
            title="Building your Control Station"
            help="Claude Code is setting up your departments, records and processes. Keep Claude Code open; this page updates by itself."
          />
        </div>
        {!claudeCode && (
          <div className="onb-prompt">
            <p>Paste this into Claude Code to build it:</p>
            <div>
              <code>{buildInstruction}</code>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void copy()}
              >
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          </div>
        )}
        {briefKept && (
          <p className="onb-hint">
            Your Business Mapper already had a draft in progress, so we left
            its brief as it was.
          </p>
        )}
        <p className="sr-only" role="status">
          {status === "building" ? "Claude Code is building." : "Waiting for Claude Code."}
        </p>
      </>
    );
  return (
    <>
      <Title
        heading={heading}
        title="Your Business Control Station is ready"
        help={
          built
            ? `${builtSummary(answers.name, built.counts)} Everything is a draft you can change.`
            : "Everything is a draft you can change."
        }
      />
      {built && built.preview.length > 0 && (
        <ol className="onb-map" aria-label="Main processes">
          {built.preview.map((p) => (
            <li
              key={p.id}
              style={
                p.color
                  ? ({ "--onb-map-color": p.color } as CSSProperties)
                  : undefined
              }
            >
              <div className="onb-map-card">
                {p.group && <small>{p.group}</small>}
                <strong>{p.title}</strong>
              </div>
            </li>
          ))}
        </ol>
      )}
      <Button type="button" size="lg" className="onb-open" onClick={open}>
        Open your Control Station <ArrowRight data-icon="inline-end" />
      </Button>
      {folder && (
        <p className="onb-folder">
          Your Business.md lives in <code>{folder}</code>. Open Claude Code
          there whenever you work on your business.
        </p>
      )}
    </>
  );
}
