import { ReferenceText } from "../references/ReferenceText";
import { ReferenceInput } from "../references/ReferenceInput";
import { referenceText } from "../../lib/entity-references.mjs";
import { startLabel } from "./process-starts";
import { ProcessLifecycle } from "./ProcessLifecycle";
import { companyName, companyId, scopedKey } from "../../lib/brain.ts";
import { useRef, useState } from "react";
import { ArrowRight, Search, UserRound, Workflow, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import brain from "../../lib/brain.ts";
import {
  processes,
  processGroupIds,
  automationRoute,
  kindLabel,
  type Process,
  type Step,
  type SipocKind,
  type SipocCard,
} from "./process-data";
import { tools } from "../directory/directory-data";
import "../directory/directory.css";
import { AutomationDetail } from "./AutomationDetail";
import "../catalogue/catalogue.css";
import "./processes.css";
const objectName = (id: string) =>
  brain.objects.find((o) => o.id === id)?.name ?? id;
const route = (id: string) => `#/processes/${id}`;
const reporters = (process: Process) =>
  (process.people ?? [])
    .map((id) => brain.people.find((p) => p.id === id)?.title ?? id)
    .join(", ");
const outcome = (value: string) => value.replaceAll("-", " ");
export function Processes() {
  const [query, setQuery] = useState("");
  const visible = processes
    .filter((p) => p.process_role !== "company-root")
    .filter((p) =>
      `${p.title} ${p.summary} ${p.owner || reporters(p)} ${processGroupIds(p)
        .map((id) => brain.groups.find((g) => g.id === id)?.name)
        .join(" ")}`
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
    )
    .sort(
      (a, b) =>
        Number(!!b.example) - Number(!!a.example) ||
        referenceText(a.title).localeCompare(referenceText(b.title)),
    );
  // Grouped by responsible department, in the company's department order.
  const sections = [
    ...brain.groups.map((g) => ({
      id: g.id,
      name: g.name,
      processes: visible.filter((p) => p.group === g.id),
    })),
    {
      id: "unassigned",
      name: "No department",
      processes: visible.filter(
        (p) => !p.group || !brain.groups.some((g) => g.id === p.group),
      ),
    },
  ].filter((section) => section.processes.length > 0);
  return (
    <section className="process-page">
      <div className="process-heading">
        <div>
          <h1>Workflows</h1>
          <p>
            Every workflow, grouped by its responsible department. Open one to
            see its process map.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="catalogue-badge">{companyName}</span>
          <EditorButton kind="process" label="New process" />
        </div>
      </div>
      <div className="process-search">
        <Search size={15} />
        <Input
          type="search"
          aria-label="Search workflows"
          placeholder="Search workflows, owners or departments…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className="process-library">
        {sections.map((group) => (
          <section
            className="process-group"
            aria-labelledby={`process-group-${group.id}`}
            key={group.id}
          >
            <h2
              id={`process-group-${group.id}`}
              className="process-group-heading"
            >
              {group.name}
              <span className="process-group-count">
                {group.processes.length}
              </span>
            </h2>
            <ul className="process-group-list">
              {group.processes.map((p) => (
                <li key={p.id}>
                  <a href={route(p.id)} className="process-library-row">
                    <Workflow
                      size={18}
                      className="process-row-icon"
                      aria-hidden="true"
                    />
                    <div className="process-row-description">
                      <h3>
                        <ReferenceText text={p.title} links={false} />
                      </h3>
                      <p>
                        <ReferenceText text={p.summary} links={false} />
                      </p>
                      {p.group && (
                        <small className="process-responsible-group">
                          {brain.groups.find((g) => g.id === p.group)?.name}
                        </small>
                      )}
                    </div>
                    <div className="process-row-person">
                      <span>
                        <UserRound size={13} aria-hidden="true" />
                        <ReferenceText
                          text={
                            p.owner || reporters(p) || "Owner not yet assigned"
                          }
                          links={false}
                        />
                      </span>
                      {p.cadence && <small>{p.cadence}</small>}
                    </div>
                    <div className="process-row-state">
                      <span className="catalogue-badge">
                        {p.example
                          ? "Mock flow"
                          : p.definition_stage === "discovery"
                            ? "Discovery draft"
                            : p.lifecycle?.containers.length
                              ? "Process defined"
                              : "Needs definition"}
                      </span>
                      <small>
                        {p.lifecycle?.containers.length
                          ? `${p.lifecycle.containers.reduce((n, c) => n + c.states.length, 0)} states · ${p.lifecycle.containers.reduce((n, c) => n + c.transitions.length, 0)} transitions`
                          : "Source notes available"}
                      </small>
                    </div>
                    <ArrowRight
                      size={16}
                      className="process-row-arrow"
                      aria-hidden="true"
                    />
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {!visible.length && (
        <p className="catalogue-empty">No matching workflows.</p>
      )}
    </section>
  );
}

export function ProcessWorkspace({
  id,
  view,
  automationId,
  create = false,
  processOverride,
}: {
  id: string;
  view?: string;
  automationId?: string;
  create?: boolean;
  processOverride?: Process;
}) {
  const process = processOverride ?? processes.find((p) => p.id === id);
  const [selected, setSelected] = useState<string | null>(null);
  const [details, setDetails] = useState(false);
  const [card, setCard] = useState<{ kind: SipocKind; card: SipocCard } | null>(
    null,
  );
  const headingRef = useRef<HTMLHeadingElement>(null);
  if (!process)
    return (
      <section className="process-page">
        <h1>Process not found</h1>
        <a href="#/processes/workflows">Workflows</a>
      </section>
    );
  if (view === "automation")
    return <AutomationDetail process={process} stepId={automationId} />;
  const step = process.steps.find((s) => s.id === selected);
  function openStep(stepId: string) {
    setDetails(false);
    if (process!.steps.find((s) => s.id === stepId)?.automation)
      window.location.assign(automationRoute(id, stepId));
    else setSelected(stepId);
  }
  return (
    <section className="process-page process-workspace">
      <div className="process-heading">
        <div>
          <div className="process-title">
            <Workflow size={24} />
            <h1>
              {create ? (
                "New workflow"
              ) : (
                <ReferenceText text={process.title} links={false} />
              )}
            </h1>
            <span className="catalogue-badge">{companyName}</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {!create && (
            <Button variant="outline" onClick={() => setDetails(true)}>
              Process details
            </Button>
          )}
        </div>
      </div>
      <ProcessLifecycle
        process={process}
        onOpenStep={openStep}
        create={create}
      />
      <Sheet open={details} onOpenChange={setDetails}>
        <SheetContent className="definition-sheet">
          <SheetHeader>
            <SheetTitle>Process details</SheetTitle>
            <SheetDescription>
              Context and instructions supporting{" "}
              {referenceText(process.title).toLowerCase()}.
            </SheetDescription>
          </SheetHeader>
          <div className="definition-details">
            <EditorButton kind="process" id={process.id} label="Edit details" />
            <dl className="definition-facts mt-5">
              {[
                [
                  "Responsible department",
                  brain.groups.find((g) => g.id === process.group)?.name ??
                    "Not assigned",
                ],
                ["Purpose", process.purpose],
                [
                  "Starts when",
                  process.lifecycle?.containers
                    .filter((c) => !c.parent)
                    .flatMap((c) => c.starts ?? [])
                    .map((s) =>
                      startLabel(
                        s,
                        (id) =>
                          brain.objects.find((o) => o.id === id)?.name ??
                          brain.processes.find((p) => p.id === id)?.title ??
                          id,
                      ),
                    )
                    .join("; ") || process.trigger.description,
                ],
                [
                  "Owner",
                  process.owner || reporters(process) || "Not assigned",
                ],
                ["Timing", process.cadence],
                ["Preparation", process.prerequisites],
                ["Exceptions", process.exceptions],
                ["Controls", process.controls],
              ]
                .filter(([, value]) => value)
                .map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>
                      <ReferenceText text={value ?? ""} />
                    </dd>
                  </div>
                ))}
            </dl>
            {process.clarification && (
              <details className="process-clarification">
                <summary>Open questions</summary>
                <p>
                  <ReferenceText text={process.clarification} />
                </p>
              </details>
            )}
            {(
              Object.entries({
                suppliers: "Who supplies the inputs",
                inputs: "Inputs",
                outputs: "Outputs",
                customers: "Who receives the outputs",
              }) as [SipocKind, string][]
            ).map(
              ([kind, label]) =>
                process.sipoc[kind].length > 0 && (
                  <section key={kind}>
                    <h3>{label}</h3>
                    {process.sipoc[kind].map((item) => (
                      <button
                        key={item.id}
                        className="step-next-button"
                        onClick={() => {
                          setDetails(false);
                          setCard({ kind, card: item });
                        }}
                      >
                        <ReferenceText text={item.title} links={false} />
                        {item.object && (
                          <small>{objectName(item.object)}</small>
                        )}
                        <ArrowRight size={12} />
                      </button>
                    ))}
                  </section>
                ),
            )}
            {process.steps.length > 0 && (
              <section>
                <h3>Supporting instructions</h3>
                <p>Work and guidance associated with this process.</p>
                {process.steps.map((item) => (
                  <button
                    key={item.id}
                    className="step-next-button"
                    onClick={() => openStep(item.id)}
                  >
                    <ReferenceText text={item.title} links={false} />
                    <ArrowRight size={12} />
                  </button>
                ))}
              </section>
            )}
            {process.tools.length > 0 && (
              <section>
                <h3>Tools</h3>
                {process.tools.map((tool) => (
                  <p key={tool}>
                    <a href={`#/tools/${tool}`}>
                      {tools.find((t) => t.id === tool)?.title ?? tool}
                    </a>
                  </p>
                ))}
              </section>
            )}
            <details className="mt-5">
              <summary>Source notes</summary>
              <DefinitionText body={process.body} />
              <Source path={process.source} />
            </details>
          </div>
        </SheetContent>
      </Sheet>
      <Sheet
        open={!!step}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <SheetContent className="definition-sheet" initialFocus={headingRef}>
          <SheetHeader>
            <p className="definition-eyebrow">
              {step &&
                (step.approval_required
                  ? "Human approval required"
                  : kindLabel(step.step_type))}
            </p>
            <SheetTitle ref={headingRef} tabIndex={-1}>
              <ReferenceText text={step?.title ?? ""} />
            </SheetTitle>
            <SheetDescription>
              <ReferenceText text={step?.summary ?? ""} />
            </SheetDescription>
          </SheetHeader>
          {step && (
            <div className="definition-details">
              <EditorButton
                kind="process-step"
                id={step.id}
                label="Edit instructions"
                small
              />
              <p className="process-owner mt-5">
                <UserRound size={13} />
                <ReferenceText text={step.responsible} />
              </p>
              <DefinitionText body={step.body} />
              <StepRequirements step={step} process={process} />
              <h3>Related instructions</h3>
              {process.transitions
                .filter((e) => e.from === step.id)
                .map((edge) => (
                  <button
                    className="step-next-button"
                    key={edge.outcome}
                    onClick={() => openStep(edge.to)}
                  >
                    <span>{outcome(edge.outcome)}</span>
                    {process.steps.find((s) => s.id === edge.to)?.title}
                    <ArrowRight size={14} />
                  </button>
                ))}
              <Source path={step.source} />
            </div>
          )}
        </SheetContent>
      </Sheet>
      {card && (
        <SipocEditor
          key={card.kind + card.card.id}
          process={process}
          kind={card.kind}
          card={card.card}
          onClose={() => setCard(null)}
        />
      )}
    </section>
  );
}
function StepRequirements({ step, process }: { step: Step; process: Process }) {
  const action = brain.actions.find((a) => a.id === step.action);
  const stateChanges = (process.lifecycle?.containers ?? []).flatMap((c) =>
    c.transitions
      .filter((t) => t.step === step.id)
      .map((t) => ({ ...t, container: c.title })),
  );
  return (
    <div className="step-requirements">
      {stateChanges.length > 0 && (
        <div>
          <h3>Linked lifecycle transitions</h3>
          {stateChanges.map((t) => (
            <p key={`${t.container}/${t.id}`}>
              <a href={`#/processes/${process.id}/lifecycle`}>
                <ReferenceText text={t.title} links={false} />: {t.from} →{" "}
                {t.to}
              </a>
            </p>
          ))}
        </div>
      )}
      {step.approval_required && (
        <p className="process-approval-note">
          A person must review and approve this version before the approved
          route can continue. Changes return to preparation.
        </p>
      )}
      {!!step.tools?.length && (
        <div>
          <h3>Tools used at this step</h3>
          <div className="process-step-tools">
            {step.tools.map((id) => (
              <a key={id} href={`#/tools/${id}`}>
                {tools.find((t) => t.id === id)?.title ?? id}
                <ArrowRight size={12} />
              </a>
            ))}
          </div>
        </div>
      )}
      {step.inputs.length > 0 && (
        <div>
          <h3>Inputs</h3>
          <ul>
            {step.inputs.map((id) => (
              <li key={id}>
                {process.sipoc.inputs.find((c) => c.id === id)?.title}
              </li>
            ))}
          </ul>
        </div>
      )}
      {step.outputs.length > 0 && (
        <div>
          <h3>Produces</h3>
          <ul>
            {step.outputs.map((id) => (
              <li key={id}>
                {process.sipoc.outputs.find((c) => c.id === id)?.title}
              </li>
            ))}
          </ul>
        </div>
      )}
      {step.evidence.length > 0 && (
        <div>
          <h3>Completion evidence</h3>
          <ul>
            {step.evidence.map((item) => (
              <li key={item.id}>
                <ReferenceText text={item.title} links={false} />
                {item.required ? " · Required" : ""}
              </li>
            ))}
          </ul>
        </div>
      )}
      {action && (
        <div className="step-linked-action">
          <h3>
            <Zap size={13} />
            {action.name}
          </h3>
          <p>{action.description}</p>
          {action.preconditions.map((c) => (
            <p key={c.property}>
              Requires {c.property}: <strong>{String(c.equals)}</strong>
            </p>
          ))}
          {action.effects.map((c) => (
            <p key={c.property}>
              Sets {c.property}: <strong>{String(c.set)}</strong>
            </p>
          ))}
          <a href="#/business-map/actions">
            Action definitions <ArrowRight size={12} />
          </a>
        </div>
      )}
    </div>
  );
}
function SipocEditor({
  process,
  kind,
  card,
  onClose,
}: {
  process: Process;
  kind: SipocKind;
  card: SipocCard;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(card.title),
    [object, setObject] = useState(card.object ?? ""),
    [refs, setRefs] = useState(card.supplied_by ?? card.received_by ?? []),
    [error, setError] = useState(""),
    [saving, setSaving] = useState(false);
  const revision = useRef(brain.revision);
  const related =
    kind === "inputs"
      ? process.sipoc.suppliers
      : kind === "outputs"
        ? process.sipoc.customers
        : [];
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const sipoc = {
        ...process.sipoc,
        [kind]: process.sipoc[kind].map((c) =>
          c.id === card.id
            ? {
                ...c,
                title,
                object: object || null,
                ...(kind === "inputs"
                  ? { supplied_by: refs }
                  : kind === "outputs"
                    ? { received_by: refs }
                    : {}),
              }
            : c,
        ),
      };
      const response = await fetch("/api/brain/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company: companyId,
          revision: revision.current,
          mode: "edit",
          kind: "process",
          id: process.id,
          fields: { sipoc },
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      sessionStorage.setItem(scopedKey("control-station.saved"), "Saved");
      window.location.reload();
    } catch (e) {
      setError(String(e));
      setSaving(false);
    }
  }
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
    >
      <SheetContent className="definition-editor">
        <SheetHeader>
          <SheetTitle>
            Edit {kind === "customers" ? "recipient" : kind.slice(0, -1)}
          </SheetTitle>
          <SheetDescription>
            Update the supporting input/output notes for this process.
          </SheetDescription>
        </SheetHeader>
        <form className="editor-form" onSubmit={save}>
          <div className="editor-fields">
            <label className="editor-field">
              <span>Description</span>
              <ReferenceInput
                label="Description"
                source={process.source}
                multiline
                required
                value={title}
                onChange={setTitle}
              />
            </label>
            <label className="editor-field">
              <span>Linked business object</span>
              <select
                value={object}
                onChange={(e) => setObject(e.target.value)}
              >
                <option value="">No business object link</option>
                {brain.objects.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </label>
            {related.length > 0 && (
              <fieldset className="editor-row">
                <legend>
                  {kind === "inputs" ? "Supplied by" : "Received by"}
                </legend>
                {related.map((c) => (
                  <label className="editor-check" key={c.id}>
                    <input
                      type="checkbox"
                      checked={refs.includes(c.id)}
                      onChange={(e) =>
                        setRefs(
                          e.target.checked
                            ? [...refs, c.id]
                            : refs.filter((id) => id !== c.id),
                        )
                      }
                    />
                    {c.title}
                  </label>
                ))}
              </fieldset>
            )}
            <p className="editor-info">
              ID: {card.id}. Step references keep using this ID.
            </p>
            {error && (
              <p className="editor-error" role="alert">
                {error}
              </p>
            )}
          </div>
          <footer className="editor-footer">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </footer>
        </form>
      </SheetContent>
    </Sheet>
  );
}
