import { Loader } from "@/components/ui/loader";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  Download,
  FileText,
  RefreshCw,
  Upload,
  X,
} from "lucide-react";
import { zipSync, strToU8 } from "fflate";
import { Button } from "@/components/ui/button";
import { companyId, companyName, hosted } from "@/lib/brain";
import type {
  MapperInput,
  MapperSession,
  Ontology,
} from "../../../shared/business-mapper";
import "./business-mapper.css";

type Preview = {
  files: Record<string, string>;
  changes: { path: string; operation: string; title: string; kind: string }[];
};
type Connector = { id: string; upstream: string; connected: boolean };
const emptyInput = (): MapperInput => ({
  business: "",
  purpose: "",
  questions: [],
  sources: [],
});
const steps = [
  "Business brief",
  "Sources",
  "Map with an agent",
  "Review & publish",
];
async function api<T>(operation = "get", body?: unknown): Promise<T> {
  const response = await fetch(
    `/api/business-mapper?company=${encodeURIComponent(companyId)}&operation=${operation}`,
    body === undefined
      ? undefined
      : {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  if (!response.headers.get("content-type")?.includes("application/json"))
    throw Error(
      "Business Mapper needs the local development server or a hosted station with the mapper migration installed.",
    );
  const data = await response.json();
  if (!response.ok)
    throw Error(data.error ?? "The mapping request failed. Try again.");
  return data;
}
function download(name: string, content: BlobPart, type = "application/json") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function readText(file: File) {
  if (file.size > 150000)
    throw Error(
      `${file.name}: choose a file smaller than 150 KB. Larger sources can be compiled in agent2kb.`,
    );
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(
      await file.arrayBuffer(),
    );
  } catch {
    throw Error(
      `${file.name}: choose a UTF-8 text file. Compile binary documents in agent2kb first.`,
    );
  }
}
function DraftReview({ draft }: { draft: Ontology }) {
  const object = (id: string) =>
    draft.objects.find((o) => o.id === id)?.title ?? id;
  return (
    <div className="mapper-review">
      <p>{draft.summary}</p>
      <h3>Primary business map</h3>
      <p className="mapper-muted">
        The concepts that explain the business. Supporting objects remain in the
        full model below.
      </p>
      <div className="mapper-primary-map" aria-label="Primary business objects">
        {draft.objects
          .filter((o) => o.primary)
          .map((o) => (
            <a
              key={o.id}
              href={`#mapper-object-${o.id}`}
              onClick={(e) => {
                e.preventDefault();
                const el = document.getElementById(
                  `mapper-object-${o.id}`,
                ) as HTMLDetailsElement | null;
                if (el) {
                  el.open = true;
                  el.scrollIntoView({ block: "center" });
                  el.querySelector("summary")?.focus();
                }
              }}
            >
              <strong>{o.title}</strong>
              <span>{o.summary}</span>
            </a>
          ))}
      </div>
      <ul className="mapper-links">
        {draft.links
          .filter(
            (l) =>
              draft.objects.find((o) => o.id === l.from)?.primary &&
              draft.objects.find((o) => o.id === l.to)?.primary,
          )
          .map((l) => (
            <li key={l.id}>
              {object(l.from)} <ArrowRight size={14} aria-hidden="true" />{" "}
              <span>{l.title}</span> <ArrowRight size={14} aria-hidden="true" />{" "}
              {object(l.to)}
            </li>
          ))}
      </ul>
      <h3>Complete model</h3>
      {draft.objects.map((o) => (
        <details key={o.id} id={`mapper-object-${o.id}`}>
          <summary>
            {o.title}
            <span>
              {o.primary ? "Primary" : "Supporting"} · {o.properties.length}{" "}
              properties
            </span>
          </summary>
          <p>{o.summary}</p>
          <dl>
            <dt>Identity</dt>
            <dd>{o.identity}</dd>
            <dt>Owner</dt>
            <dd>{o.owner || "Unassigned"}</dd>
            <dt>Access</dt>
            <dd>{o.access}</dd>
            <dt>Evidence</dt>
            <dd>{o.evidence.join(", ")}</dd>
          </dl>
          <div className="mapper-table-wrap">
            <table>
              <caption>Properties of {o.title}</caption>
              <thead>
                <tr>
                  <th>Property</th>
                  <th>Type</th>
                  <th>Definition and source</th>
                </tr>
              </thead>
              <tbody>
                {o.properties.map((p) => (
                  <tr key={p.id}>
                    <td>
                      {p.title}
                      {p.primary_key && <strong> · Primary key</strong>}
                      {p.required && <small>Required</small>}
                    </td>
                    <td>
                      {p.type}
                      {p.unit && ` (${p.unit})`}
                      {p.options.length > 0 && (
                        <small>{p.options.join(", ")}</small>
                      )}
                    </td>
                    <td>
                      {p.description}
                      <small>{p.sourceMapping}</small>
                      {p.derived && <small>Derived: {p.derived}</small>}
                      <small>Evidence: {p.evidence.join(", ")}</small>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ))}
      <details>
        <summary>
          Link types<span>{draft.links.length}</span>
        </summary>
        {draft.links.map((l) => (
          <article key={l.id}>
            <h4>
              {object(l.from)} → {l.title} → {object(l.to)}
            </h4>
            <p>{l.summary}</p>
            <p>
              {l.cardinality} · {l.backing.object}.{l.backing.property} →{" "}
              {l.backing.target_object}.{l.backing.target_property}
            </p>
            <small>Evidence: {l.evidence.join(", ")}</small>
          </article>
        ))}
      </details>
      <details>
        <summary>
          Actions
          <span>
            {draft.actions.length}{" "}
            {draft.actions.length === 1 ? "definition" : "definitions"} · human
            review
          </span>
        </summary>
        {draft.actions.length === 0 && (
          <p>
            No actions have been defined. Check that the important business
            decisions are covered before publishing.
          </p>
        )}
        {draft.actions.map((a) => (
          <article key={a.id}>
            <h4>{a.title}</h4>
            <p>{a.summary}</p>
            <dl>
              <dt>Object</dt>
              <dd>{object(a.object)}</dd>
              <dt>Owner</dt>
              <dd>{a.owner || "Unassigned"}</dd>
              <dt>Permission</dt>
              <dd>{a.permission}</dd>
              <dt>Inputs</dt>
              <dd>
                {a.parameters
                  .map(
                    (p) =>
                      `${p.title}: ${p.type}${p.required ? " (required)" : ""}${p.options.length ? " — " + p.options.join(", ") : ""}`,
                  )
                  .join("; ") || "None"}
              </dd>
              <dt>Before</dt>
              <dd>
                {a.preconditions
                  .map((r) => `${r.property} = ${String(r.equals)}`)
                  .join("; ")}
              </dd>
              <dt>After</dt>
              <dd>
                {a.effects
                  .map((r) => `${r.property} = ${String(r.set)}`)
                  .join("; ")}
              </dd>
              <dt>Human checks</dt>
              <dd>{a.checks.join("; ")}</dd>
              <dt>Implementation</dt>
              <dd>{a.implementation}</dd>
              <dt>Evidence</dt>
              <dd>{a.evidence.join(", ")}</dd>
            </dl>
          </article>
        ))}
      </details>
      <details>
        <summary>Workflows & information architecture</summary>
        {draft.workflows.map((w, i) => (
          <article key={`w${i}`}>
            <h4>{w.title}</h4>
            <p>{w.objects.map(object).join(" → ")}</p>
            <p>{w.description}</p>
          </article>
        ))}
        {draft.navigation.map((n, i) => (
          <article key={`n${i}`}>
            <h4>{n.title}</h4>
            <p>{n.purpose}</p>
            <p>{n.objects.map(object).join(", ")}</p>
          </article>
        ))}
      </details>
      <details>
        <summary>
          Business questions<span>{draft.competency.length} walkthroughs</span>
        </summary>
        {draft.competency.map((c, i) => (
          <article key={i}>
            <h4>{c.question}</h4>
            <p>{c.answer}</p>
            <small>
              Objects: {c.objects.map(object).join(", ")} · Evidence:{" "}
              {c.evidence.join(", ")}
            </small>
          </article>
        ))}
      </details>
      <details>
        <summary>
          Evidence ledger<span>{draft.evidence.length} citations</span>
        </summary>
        <p>
          Check the cited sources before accepting interpretations. External app
          citations are supplied by the agent.
        </p>
        {draft.evidence.map((e) => (
          <article key={e.id}>
            <h4>
              {e.id} · {e.sourceId}
            </h4>
            <p>{e.locator}</p>
            <blockquote>{e.excerpt}</blockquote>
          </article>
        ))}
      </details>
      {draft.questions.length > 0 && (
        <section className="mapper-questions">
          <h3>Questions to resolve</h3>
          <ul>
            {draft.questions.map((q, i) => (
              <li key={i}>
                <strong>
                  {q.blocking ? "Blocks publication: " : "Open: "}
                </strong>
                {q.question}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
export function BusinessMapper() {
  const [session, setSession] = useState<MapperSession | null>(null);
  const [input, setInput] = useState<MapperInput>(emptyInput);
  const [questions, setQuestions] = useState("");
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [connectors, setConnectors] = useState<Connector[]>([]);
  const [connectionError, setConnectionError] = useState("");
  const [draftText, setDraftText] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  function applySession(next: MapperSession, restoreInput = true) {
    setSession(next);
    setPreview(null);
    setReviewed(false);
    if (restoreInput) {
      setInput(next.input);
      setQuestions(next.input.questions.join("\n"));
    }
    setDraftText(next.draft ? JSON.stringify(next.draft, null, 2) : "");
  }
  useEffect(() => {
    let active = true;
    api<MapperSession>()
      .then((next) => {
        if (!active) return;
        setSession(next);
        setInput(next.input);
        setQuestions(next.input.questions.join("\n"));
        setDraftText(next.draft ? JSON.stringify(next.draft, null, 2) : "");
        setStep(next.draft || next.published ? 3 : next.run ? 2 : 0);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!hosted) return;
    let active = true;
    fetch(`/api/team-tools?station=${encodeURIComponent(companyId)}`)
      .then(async (r) => {
        if (!r.ok)
          throw Error(
            "Could not load connected apps. Retry from Company tools.",
          );
        return r.json();
      })
      .then((data) => {
        if (active)
          setConnectors(data.tools.filter((t: Connector) => t.connected));
      })
      .catch((e) => {
        if (active) setConnectionError(e.message);
      });
    return () => {
      active = false;
    };
  }, []);
  function go(next: number) {
    setStep(next);
    setError("");
    requestAnimationFrame(() => title.current?.focus());
  }
  async function work(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Mapping failed. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  const editedInput = {
    ...input,
    questions: questions
      .split("\n")
      .map((q) => q.trim())
      .filter(Boolean),
  };
  const dirty =
    session && JSON.stringify(editedInput) !== JSON.stringify(session.input);
  async function save() {
    if (!session) throw Error("Load the mapping session first.");
    if (!dirty) return session;
    const next = await api<MapperSession>("save", {
      revision: session.revision,
      input: editedInput,
    });
    applySession(next);
    return next;
  }
  async function addFiles(files: FileList | null) {
    if (!files) return;
    await work(async () => {
      const additions: MapperInput["sources"] = [];
      for (const file of Array.from(files)) {
        if (!/\.(md|txt|csv|json)$/i.test(file.name))
          throw Error(
            `${file.name}: upload Markdown, text, CSV or JSON. Use agent2kb for PDF, office documents and media.`,
          );
        const content = await readText(file);
        if (!content.trim() || content.includes("\0"))
          throw Error(`${file.name}: file is empty or contains binary data.`);
        additions.push({
          id: `file-${crypto.randomUUID()}`,
          name: file.name,
          kind: "file",
          content,
          tool: "",
        });
      }
      if (input.sources.length + additions.length > 30)
        throw Error("Use up to 30 sources per mapping run.");
      if (
        new TextEncoder().encode(
          JSON.stringify([...input.sources, ...additions]),
        ).length > 600000
      )
        throw Error(
          "Selected files exceed 600 KB. Use a compiled agent2kb knowledge base for larger collections.",
        );
      setInput((current) => ({
        ...current,
        sources: [...current.sources, ...additions],
      }));
    });
  }
  const prompt = `Map ${companyName} only for the explicitly started Business Mapper run. Call get_business_mapper with company ${JSON.stringify(companyId)} on this station's MCP connection. Follow its mapping skill, use only the selected evidence and read operations, and submit the ontology using submit_business_mapper_draft with the returned revision and run. Do not publish or execute business actions. Ask about blocking evidence gaps.`;
  const hasDraft = !!session?.draft;
  const blocked = session?.draft?.questions.some((q) => q.blocking);
  return (
    <section className="mapper-page" aria-busy={busy}>
      <header className="mapper-header">
        <div>
          <h1>Business Mapper</h1>
          <p>
            Work out how {companyName} operates. Turn the agreed model into your
            Business Map.
          </p>
        </div>
        <a href="#/business-map/map">Back to map</a>
      </header>
      <nav aria-label="Mapping progress">
        <ol className="mapper-steps">
          {steps.map((label, i) => (
            <li key={label}>
              <button
                type="button"
                aria-current={step === i ? "step" : undefined}
                disabled={
                  busy ||
                  !session ||
                  (i === 2 && (!session.run || !!dirty)) ||
                  (i === 3 && (!hasDraft || !!dirty))
                }
                onClick={() => go(i)}
              >
                <span>{i + 1}</span>
                {label}
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <div className="mapper-messages" aria-live="polite">
        {busy && <p role="status">Working…</p>}
        {notice && <p role="status">{notice}</p>}
        {error && (
          <div role="alert">
            <p>{error}</p>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                void work(async () => {
                  applySession(await api<MapperSession>());
                  setNotice("Loaded the latest session.");
                })
              }
            >
              Reload saved session
            </Button>
            <p className="mapper-muted">
              Reload replaces unsaved edits. Copy your text first if you want to
              keep it.
            </p>
          </div>
        )}
      </div>
      {!session && !error && <Loader label="Loading your mapping session" />}
      {session && (
        <div className="mapper-layout">
          <main className="mapper-main">
            <h2 ref={title} tabIndex={-1}>
              {steps[step]}
            </h2>
            {step === 0 && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void work(async () => {
                    await save();
                    go(1);
                  });
                }}
              >
                <p>
                  Start with the business and the decisions people need to make.
                </p>
                <label className="mapper-field">
                  What does the business do?
                  <textarea
                    required
                    maxLength={6000}
                    rows={4}
                    value={input.business}
                    onChange={(e) =>
                      setInput({ ...input, business: e.target.value })
                    }
                    placeholder="Who do you serve, what do you provide, and how does work move from demand to delivery?"
                  />
                </label>
                <label className="mapper-field">
                  What should this map help you understand?
                  <textarea
                    required
                    maxLength={4000}
                    rows={2}
                    value={input.purpose}
                    onChange={(e) =>
                      setInput({ ...input, purpose: e.target.value })
                    }
                    placeholder="Describe the scope and the decisions you want to improve."
                  />
                </label>
                <label className="mapper-field">
                  Business questions{" "}
                  <span>One question per line, up to 10.</span>
                  <textarea
                    required
                    rows={4}
                    value={questions}
                    onChange={(e) => setQuestions(e.target.value)}
                    placeholder="What must happen before we can fulfil a customer order?"
                  />
                </label>
                {dirty && session.run && (
                  <p className="mapper-muted">
                    Saving a changed brief starts a new discovery scope and
                    clears the previous draft.
                  </p>
                )}
                <div className="mapper-actions">
                  <Button type="submit" disabled={busy}>
                    Save & choose sources
                    <ArrowRight size={16} />
                  </Button>
                </div>
              </form>
            )}
            {step === 1 && (
              <>
                <p>
                  Choose the information the mapping agent may use. Adding a
                  source does not start analysis.
                </p>
                <h3>Business files</h3>
                <label className="mapper-upload">
                  <Upload size={22} aria-hidden="true" />
                  <strong>Add files</strong>
                  <span>
                    Markdown, text, CSV or JSON · UTF-8 · 150 KB per file
                  </span>
                  <input
                    type="file"
                    multiple
                    accept=".md,.txt,.csv,.json"
                    disabled={busy}
                    onChange={(e) => {
                      void addFiles(e.target.files);
                      e.target.value = "";
                    }}
                  />
                </label>
                <p className="mapper-muted">
                  For PDFs, office documents, audio or video, ingest and compile
                  them in your company’s agent2kb knowledge base, then connect
                  its MCP read tools below.
                </p>
                <h3>Connected apps & agent2kb</h3>
                {hosted ? (
                  <>
                    <p>
                      Select only the read tools relevant to this business.
                      Agent2kb needs its own deployed MCP endpoint; agent2kb.com
                      is its website.
                    </p>
                    {connectionError && <p role="alert">{connectionError}</p>}
                    {connectors.length === 0 && (
                      <p className="mapper-muted">
                        No connected company tools are available yet.
                      </p>
                    )}
                    {connectors.map((c) => (
                      <label className="mapper-check" key={c.id}>
                        <input
                          type="checkbox"
                          checked={input.sources.some((s) => s.tool === c.id)}
                          onChange={(e) =>
                            setInput({
                              ...input,
                              sources: e.target.checked
                                ? [
                                    ...input.sources,
                                    {
                                      id: `mcp-${crypto.randomUUID()}`,
                                      name: c.upstream,
                                      tool: c.id,
                                      kind: /kb_info|read_page|list_recent/.test(
                                        c.upstream,
                                      )
                                        ? "agent2kb"
                                        : "mcp",
                                      content: "",
                                    },
                                  ]
                                : input.sources.filter((s) => s.tool !== c.id),
                            })
                          }
                        />
                        {c.upstream}
                      </label>
                    ))}
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        void work(async () => {
                          await save();
                          window.location.hash = "/tools/connections/company";
                        })
                      }
                    >
                      Manage company connections
                    </Button>
                  </>
                ) : (
                  <p className="mapper-muted">
                    App connections are available in hosted stations. Locally,
                    upload exported evidence here, or use your configured
                    agent2kb client to export the relevant Markdown pages first.
                  </p>
                )}
                <h3>
                  Selected sources{" "}
                  <span className="mapper-muted">({input.sources.length})</span>
                </h3>
                {input.sources.length === 0 ? (
                  <p className="mapper-muted">
                    Your business brief is available as evidence. Add documents
                    or apps for a more complete picture.
                  </p>
                ) : (
                  <ul className="mapper-source-list">
                    {input.sources.map((s) => (
                      <li key={s.id}>
                        <FileText size={17} aria-hidden="true" />
                        <div>
                          <strong>{s.name}</strong>
                          <small>
                            {s.kind === "file"
                              ? `${new TextEncoder().encode(s.content).length.toLocaleString()} bytes · included in the agent brief`
                              : "Selected MCP source · read by your agent"}
                          </small>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove ${s.name}`}
                          onClick={() =>
                            setInput({
                              ...input,
                              sources: input.sources.filter(
                                (x) => x.id !== s.id,
                              ),
                            })
                          }
                        >
                          <X size={16} />
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="mapper-actions">
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => go(0)}
                  >
                    Back
                  </Button>
                  <Button
                    disabled={busy}
                    onClick={() =>
                      void work(async () => {
                        const saved = await save();
                        const next = await api<MapperSession>("start", {
                          revision: saved.revision,
                        });
                        applySession(next);
                        go(2);
                      })
                    }
                  >
                    Prepare mapping run
                    <ArrowRight size={16} />
                  </Button>
                </div>
              </>
            )}
            {step === 2 && (
              <>
                <p>
                  Your run is ready. Start the agent when you choose by sending
                  this instruction in your AI client. Control Station does not
                  run analysis in the background.
                </p>
                <label className="mapper-field">
                  Instruction for your connected agent
                  <textarea readOnly rows={6} value={prompt} />
                </label>
                <div className="mapper-actions">
                  <Button
                    disabled={busy}
                    onClick={() =>
                      void work(async () => {
                        await navigator.clipboard.writeText(prompt);
                        setNotice(
                          "Instruction copied. Send it to your connected AI client when you are ready.",
                        );
                      })
                    }
                  >
                    Copy agent instruction
                  </Button>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void work(async () => {
                        download(
                          `${companyId}-mapping-packet.json`,
                          JSON.stringify(await api("packet"), null, 2),
                        );
                        setNotice(
                          "Agent packet downloaded, including selected file contents, the skill and output schema.",
                        );
                      })
                    }
                  >
                    <Download size={16} />
                    Download agent packet
                  </Button>
                </div>
                <p className="mapper-muted">
                  The hosted MCP connection exposes get_business_mapper and
                  submit_business_mapper_draft. For a local run, give your agent
                  the downloaded packet and import its JSON result below.
                </p>
                <h3>Receive the ontology draft</h3>
                <p>
                  The agent proposes the model first. No company Markdown is
                  created until you review and publish.
                </p>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    void work(async () => {
                      const next = await api<MapperSession>();
                      applySession(next);
                      if (next.draft) go(3);
                      else
                        setNotice(
                          "No draft submitted yet. Continue the mapping run in your AI client or import its result.",
                        );
                    })
                  }
                >
                  <RefreshCw size={16} />
                  Check for agent draft
                </Button>
                <label className="mapper-field">
                  Import the agent’s JSON draft
                  <input
                    type="file"
                    accept=".json"
                    disabled={busy}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file)
                        void work(async () => {
                          if (file.size > 1200000)
                            throw Error("Draft exceeds 1.2 MB.");
                          const content = await file.text();
                          setDraftText(content);
                          const next = await api<MapperSession>("draft", {
                            revision: session.revision,
                            run: session.run,
                            draft: JSON.parse(content),
                          });
                          applySession(next);
                          go(3);
                        });
                    }}
                  />
                </label>
                <label className="mapper-field">
                  Or paste the draft
                  <textarea
                    rows={8}
                    value={draftText}
                    onChange={(e) => setDraftText(e.target.value)}
                    spellCheck={false}
                  />
                </label>
                <div className="mapper-actions">
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => go(1)}
                  >
                    Back
                  </Button>
                  <Button
                    disabled={busy || !draftText.trim()}
                    onClick={() =>
                      void work(async () => {
                        applySession(
                          await api<MapperSession>("draft", {
                            revision: session.revision,
                            run: session.run,
                            draft: JSON.parse(draftText),
                          }),
                        );
                        go(3);
                      })
                    }
                  >
                    Validate & review draft
                  </Button>
                </div>
              </>
            )}
            {step === 3 && session.draft && (
              <>
                {session.published ? (
                  <div className="mapper-published">
                    <Check size={22} aria-hidden="true" />
                    <h3>Markdown published</h3>
                    <p>
                      Your Business Map now reads the accepted definitions.
                      Actions remain definitions, ready for implementation
                      later.
                    </p>
                    <Button
                      onClick={() => {
                        window.location.hash = "/business-map/map";
                        window.location.reload();
                      }}
                    >
                      Open Business Map
                    </Button>
                    {hosted && (
                      <Button
                        variant="outline"
                        onClick={() =>
                          void work(async () => {
                            const result = await api<{
                              files: Record<string, string>;
                            }>("files");
                            if (!Object.keys(result.files).length)
                              throw Error(
                                "These files have already been merged through Markdown sync. Read them through the station’s document API.",
                              );
                            const bytes = zipSync(
                              Object.fromEntries(
                                Object.entries(result.files).map(
                                  ([path, raw]) => [path, strToU8(raw)],
                                ),
                              ),
                            );
                            download(
                              `${companyId}-business-map.zip`,
                              new Uint8Array(bytes).buffer,
                              "application/zip",
                            );
                          })
                        }
                      >
                        <Download size={16} />
                        Download Markdown files
                      </Button>
                    )}
                  </div>
                ) : (
                  <p>
                    Review the business meaning and evidence. Then inspect the
                    exact Markdown files before creating or updating them.
                  </p>
                )}
                <DraftReview draft={session.draft} />
                {!session.published && (
                  <>
                    <details>
                      <summary>Revise the draft</summary>
                      <p>
                        Edit the ontology JSON or replace it with an updated
                        agent result. Validation runs again before it can be
                        published.
                      </p>
                      <label className="mapper-field">
                        Ontology JSON
                        <textarea
                          rows={14}
                          value={draftText}
                          onChange={(e) => {
                            setDraftText(e.target.value);
                            setReviewed(false);
                          }}
                          spellCheck={false}
                        />
                      </label>
                      <Button
                        disabled={busy}
                        onClick={() =>
                          void work(async () => {
                            applySession(
                              await api<MapperSession>("draft", {
                                revision: session.revision,
                                run: session.run,
                                draft: JSON.parse(draftText),
                              }),
                            );
                            setNotice(
                              "Updated draft validated. Review it again before publishing.",
                            );
                          })
                        }
                      >
                        Validate revised draft
                      </Button>
                    </details>
                    <h3>Markdown publication</h3>
                    <p>
                      Creates objects, property definitions, link types and
                      actions in the company’s business-map folders, plus a
                      mapping report, evidence ledger and view settings.
                      Existing definitions with matching IDs appear as updates.
                    </p>
                    {!preview && (
                      <Button
                        variant="outline"
                        disabled={
                          busy ||
                          blocked ||
                          draftText !== JSON.stringify(session.draft, null, 2)
                        }
                        onClick={() =>
                          void work(async () => {
                            setPreview(await api<Preview>("preview"));
                          })
                        }
                      >
                        Validate & preview Markdown files
                      </Button>
                    )}
                    {blocked && (
                      <p role="status">
                        Resolve the blocking questions before publication.
                      </p>
                    )}
                    {preview && (
                      <>
                        <details open>
                          <summary>
                            Files to create or update
                            <span>
                              {Object.keys(preview.files).length} files
                            </span>
                          </summary>
                          <ul className="mapper-file-list">
                            {Object.keys(preview.files).map((path) => (
                              <li key={path}>
                                <details>
                                  <summary>
                                    <span>
                                      {preview.changes.find(
                                        (c) => c.path === path,
                                      )?.operation ??
                                        (path.endsWith(".json")
                                          ? "view settings"
                                          : "create")}
                                    </span>
                                    {path}
                                  </summary>
                                  <pre>{preview.files[path]}</pre>
                                </details>
                              </li>
                            ))}
                          </ul>
                        </details>
                        <Button
                          variant="outline"
                          disabled={busy}
                          onClick={() => {
                            const bytes = zipSync(
                              Object.fromEntries(
                                Object.entries(preview.files).map(
                                  ([path, raw]) => [path, strToU8(raw)],
                                ),
                              ),
                            );
                            download(
                              `${companyId}-business-map.zip`,
                              new Uint8Array(bytes).buffer,
                              "application/zip",
                            );
                          }}
                        >
                          <Download size={16} />
                          Download proposed Markdown
                        </Button>
                        <label className="mapper-check mapper-confirm">
                          <input
                            type="checkbox"
                            checked={reviewed}
                            onChange={(e) => setReviewed(e.target.checked)}
                          />
                          I have reviewed this ontology, its evidence, and the
                          files it will create or update.
                        </label>
                        <div className="mapper-actions">
                          <Button
                            disabled={
                              busy ||
                              !reviewed ||
                              draftText !==
                                JSON.stringify(session.draft, null, 2)
                            }
                            onClick={() =>
                              void work(async () => {
                                applySession(
                                  await api<MapperSession>("publish", {
                                    revision: session.revision,
                                    reviewed: true,
                                  }),
                                );
                                setNotice(
                                  "Published the accepted Markdown definitions.",
                                );
                              })
                            }
                          >
                            Publish Markdown & Business Map
                          </Button>
                        </div>
                      </>
                    )}
                  </>
                )}
              </>
            )}
          </main>
          <aside className="mapper-aside">
            <h3>A small map. A complete model.</h3>
            <p>
              Keep the high-level view focused on the primary concepts that make
              this business work.
            </p>
            <ol>
              <li>Objects describe real business concepts.</li>
              <li>Properties capture the facts that matter.</li>
              <li>Links explain how the concepts relate.</li>
              <li>Actions describe decisions and changes.</li>
            </ol>
            <p>
              Agree the ontology first. Then create the Markdown files, the
              Control Station way.
            </p>
            <p className="mapper-muted">
              {hosted
                ? "Saved privately to this company station. Published files can be downloaded for your local workspace."
                : "Saved in the selected local company workspace. Uploaded files stay in the draft until publication."}
            </p>
          </aside>
        </div>
      )}
    </section>
  );
}
