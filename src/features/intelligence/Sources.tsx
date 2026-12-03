import {
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Popover } from "@base-ui/react/popover";
import { Check, ChevronDown, ChevronRight, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import brain, {
  companyId,
  hosted,
  refreshCompanySnapshot,
} from "@/lib/brain";
import {
  accept,
  departmentRows,
  dismiss,
  sourceFields,
  toolColor,
  toolName,
  withAlso,
  withoutAlso,
  withPrimary,
  type ObjectSources,
  type SourceEntry,
} from "./sources-model";
import "./sources.css";

type ToolOption = { id: string; title: string };

// Connected tools come from Resources → Tools. Tools already named in source
// files stay selectable even when the tools service isn't running.
function useToolOptions(sources: ObjectSources[]) {
  const [connected, setConnected] = useState<ToolOption[]>([]);
  useEffect(() => {
    let active = true;
    fetch("/api/company-tools?company=" + encodeURIComponent(companyId))
      .then((r) =>
        r.ok && r.headers.get("content-type")?.includes("application/json")
          ? r.json()
          : { tools: [] },
      )
      .then((data: { tools?: { id: string; title: string; kind?: string; resourceType?: string }[] }) => {
        if (!active) return;
        setConnected(
          (data.tools ?? [])
            .filter(
              (t) =>
                (t.resourceType ?? "tool") === "tool" && t.kind !== "record",
            )
            .map((t) => ({ id: t.id, title: t.title })),
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  return useMemo(() => {
    const titles = Object.fromEntries(connected.map((t) => [t.id, t.title]));
    const ids = new Set(connected.map((t) => t.id));
    for (const s of sources)
      for (const e of [s.primary, ...s.also, ...s.suggested])
        if (e) ids.add(e.tool);
    const options = [...ids]
      .map((id) => ({ id, title: toolName(id, titles) }))
      .sort((a, b) => a.title.localeCompare(b.title));
    return { options, titles };
  }, [connected, sources]);
}

function ToolBadge({ tool, size = 24, muted = false }: { tool: string; size?: number; muted?: boolean }) {
  return (
    <span
      className="source-badge"
      data-muted={muted || undefined}
      style={
        {
          "--tool-color": toolColor(tool),
          width: size,
          height: size,
          fontSize: Math.round(size / 2),
        } as CSSProperties
      }
      aria-hidden="true"
    >
      {tool.replace(/[^a-z0-9]/gi, "").charAt(0).toUpperCase()}
    </span>
  );
}

function EntryEditor({
  heading,
  description,
  entry,
  options,
  titles,
  exclude,
  onSave,
  onRemove,
  close,
}: {
  heading: string;
  description: string;
  entry: SourceEntry | null;
  options: ToolOption[];
  titles: Record<string, string>;
  exclude: string[];
  onSave: (entry: SourceEntry) => Promise<void>;
  onRemove?: () => Promise<void>;
  close: () => void;
}) {
  const [tool, setTool] = useState(entry?.tool ?? "");
  const [reads, setReads] = useState(entry?.reads ?? "");
  const [other, setOther] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const chosen = tool || other.trim();
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await action();
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
      setBusy(false);
    }
  };
  return (
    <form
      className="source-editor"
      onSubmit={(e) => {
        e.preventDefault();
        if (!chosen || !reads.trim()) return;
        void run(() => onSave({ tool: chosen, reads: reads.trim() }));
      }}
    >
      <header>
        <Popover.Title className="source-editor-title">{heading}</Popover.Title>
        <Popover.Description className="source-editor-description">
          {description}
        </Popover.Description>
      </header>
      <div className="source-editor-tools" role="radiogroup" aria-label="Tool">
        {options
          .filter((o) => !exclude.includes(o.id) || o.id === entry?.tool)
          .map((o) => (
            <button
              type="button"
              role="radio"
              aria-checked={tool === o.id}
              key={o.id}
              onClick={() => {
                setTool(o.id);
                setOther("");
              }}
            >
              <ToolBadge tool={o.id} size={20} />
              <span>{o.title}</span>
              {tool === o.id && <Check aria-hidden="true" />}
            </button>
          ))}
        <label className="source-editor-other">
          <span>Other tool ID</span>
          <Input
            value={other}
            placeholder="e.g. stripe"
            pattern="[A-Za-z0-9_.\-]{1,150}"
            onChange={(e) => {
              setOther(e.target.value);
              if (e.target.value) setTool("");
            }}
          />
        </label>
      </div>
      <label className="source-editor-reads">
        <span>
          What AI reads
          {chosen ? ` in ${toolName(chosen, titles)}` : ""}
        </span>
        <Input
          required
          maxLength={120}
          value={reads}
          placeholder="e.g. Orders"
          onChange={(e) => setReads(e.target.value)}
        />
      </label>
      {error && <p className="source-error" role="alert">{error}</p>}
      <footer>
        {onRemove ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => void run(onRemove)}
          >
            Remove
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit" size="sm" disabled={busy || !chosen || !reads.trim()}>
          {busy ? "Saving…" : "Save"}
        </Button>
      </footer>
    </form>
  );
}

function EditPopover({
  trigger,
  label,
  className,
  ...editor
}: Omit<Parameters<typeof EntryEditor>[0], "close"> & {
  trigger: ReactNode;
  label: string;
  className: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger className={className} aria-label={label}>
        {trigger}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={6}>
          <Popover.Popup className="source-popover">
            {open && <EntryEditor {...editor} close={() => setOpen(false)} />}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function Sources() {
  const [sources, setSources] = useState<ObjectSources[]>(
    brain.intelligence?.sources ?? [],
  );
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [detail, setDetail] = useState<string | null>(null);
  const [error, setError] = useState("");
  const { options, titles } = useToolOptions(sources);
  const departments = departmentRows(brain.groups, brain.objects, sources);
  const objectName = (id: string) =>
    brain.objects.find((o) => o.id === id)?.name ?? id;
  const covered = brain.objects.filter((o) =>
    sources.some((s) => s.object === o.id && s.primary),
  ).length;
  const editable = !hosted;

  async function save(next: ObjectSources) {
    setError("");
    const exists = brain.intelligence?.sources?.some((s) => s.id === next.id);
    const response = await fetch("/api/brain/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        company: companyId,
        revision: brain.revision,
        kind: "source",
        mode: exists ? "edit" : "create",
        id: next.id,
        fields: sourceFields(next, objectName(next.object)),
      }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "Could not save sources.");
    const fresh = await refreshCompanySnapshot();
    setSources(fresh.intelligence?.sources ?? []);
  }
  const saveOrShow = async (next: ObjectSources) => {
    try {
      await save(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save sources.");
    }
  };
  const detailRow = departments
    .flatMap((d) => d.rows)
    .find((r) => r.object.id === detail);

  return (
    <section className="sources-page">
      <header className="sources-heading">
        <div>
          <h1>Sources</h1>
          <p>
            Where AI looks for each part of your business.
            {editable ? " Click a source to change it." : ""}
          </p>
        </div>
        <p className="sources-coverage">
          <strong>
            {covered} of {brain.objects.length}
          </strong>{" "}
          objects have a source
        </p>
      </header>
      {!editable && (
        <p className="sources-note">
          Sources are read-only here. Edit them in your local workspace's{" "}
          <code>intelligence/sources</code> Markdown.
        </p>
      )}
      {error && (
        <p className="source-error" role="alert">
          {error}
        </p>
      )}
      {!departments.length && (
        <p className="sources-note">
          Add objects to your Business Map, then choose where AI finds them.
        </p>
      )}
      <div className="sources-departments">
        {departments.map(({ group, rows, missing, suggestions }) => {
          const isOpen = !collapsed.includes(group.id);
          return (
            <section className="sources-department" key={group.id}>
              <header>
                <button
                  type="button"
                  className="sources-department-toggle"
                  aria-expanded={isOpen}
                  onClick={() =>
                    setCollapsed((c) =>
                      isOpen ? [...c, group.id] : c.filter((id) => id !== group.id),
                    )
                  }
                >
                  <ChevronDown aria-hidden="true" data-open={isOpen} />
                  <span>
                    <strong>{group.name}</strong>
                    <small>
                      {rows.length} {rows.length === 1 ? "object" : "objects"} ·{" "}
                      {missing ? (
                        <em data-tone="warn">
                          {missing} {missing === 1 ? "needs" : "need"} a source
                        </em>
                      ) : suggestions ? (
                        <em data-tone="warn">
                          {suggestions} {suggestions === 1 ? "suggestion" : "suggestions"}
                        </em>
                      ) : (
                        <em data-tone="ok">All sourced</em>
                      )}
                    </small>
                  </span>
                </button>
                {isOpen && (
                  <>
                    <span className="sources-label sources-col-primary">Primary source</span>
                    <span className="sources-label sources-col-also">Also in</span>
                    <span className="sources-col-end" />
                  </>
                )}
              </header>
              {isOpen && (
                <ul>
                  {rows.map(({ object, sources: s }) => {
                    const primarySuggestion = s.suggested.findIndex(
                      (x) => x.role === "primary",
                    );
                    const used = [s.primary?.tool, ...s.also.map((a) => a.tool)].filter(
                      Boolean,
                    ) as string[];
                    return (
                      <li key={object.id} className="sources-row">
                        <a
                          className="sources-object"
                          href={`#/business-map/objects/${object.id}`}
                        >
                          {object.name}
                        </a>
                        <div className="sources-col-primary">
                          {s.primary ? (
                            editable ? (
                              <EditPopover
                                className="source-module"
                                label={`Change where AI finds ${object.name}`}
                                heading={`Where AI finds ${object.name.toLowerCase()}`}
                                description="Pick the tool that holds the real record."
                                entry={s.primary}
                                options={options}
                                titles={titles}
                                exclude={[]}
                                onSave={(entry) => save(withPrimary(s, entry))}
                                onRemove={() => save(withPrimary(s, null))}
                                trigger={<PrimaryContent entry={s.primary} titles={titles} />}
                              />
                            ) : (
                              <span className="source-module">
                                <PrimaryContent entry={s.primary} titles={titles} />
                              </span>
                            )
                          ) : primarySuggestion !== -1 ? (
                            <div className="source-module" data-state="suggested">
                              <ToolBadge tool={s.suggested[primarySuggestion].tool} muted />
                              <span className="source-module-text">
                                <strong>
                                  {toolName(s.suggested[primarySuggestion].tool, titles)}
                                </strong>
                                <small>Suggested · {s.suggested[primarySuggestion].reads}</small>
                              </span>
                              {editable && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => void saveOrShow(accept(s, primarySuggestion))}
                                >
                                  Accept
                                </Button>
                              )}
                            </div>
                          ) : editable ? (
                            <EditPopover
                              className="source-module"
                              label={`Add a source for ${object.name}`}
                              heading={`Where AI finds ${object.name.toLowerCase()}`}
                              description="Pick the tool that holds the real record."
                              entry={null}
                              options={options}
                              titles={titles}
                              exclude={used}
                              onSave={(entry) => save(withPrimary(s, entry))}
                              trigger={
                                <>
                                  <span className="source-add">
                                    <Plus aria-hidden="true" /> Add source
                                  </span>
                                  <small data-tone="warn">AI can't answer this yet</small>
                                </>
                              }
                            />
                          ) : (
                            <span className="source-module" data-state="empty">
                              <small data-tone="warn">No source yet</small>
                            </span>
                          )}
                        </div>
                        <div className="sources-col-also">
                          {s.also.map((entry) =>
                            editable ? (
                              <EditPopover
                                key={entry.tool}
                                className="source-chip"
                                label={`Change ${toolName(entry.tool, titles)} for ${object.name}`}
                                heading={`${object.name} is also in`}
                                description="Another tool that holds part of this record."
                                entry={entry}
                                options={options}
                                titles={titles}
                                exclude={used}
                                onSave={(next) => save(withAlso(s, next, entry.tool))}
                                onRemove={() => save(withoutAlso(s, entry.tool))}
                                trigger={<ChipContent tool={entry.tool} titles={titles} />}
                              />
                            ) : (
                              <span key={entry.tool} className="source-chip">
                                <ChipContent tool={entry.tool} titles={titles} />
                              </span>
                            ),
                          )}
                          {s.suggested.map((x, i) =>
                            x.role === "also" ? (
                              <span key={"s" + x.tool} className="source-chip" data-state="suggested">
                                <ToolBadge tool={x.tool} size={16} />
                                {toolName(x.tool, titles)} · suggested
                                {editable && (
                                  <>
                                    <button
                                      type="button"
                                      aria-label={`Accept ${toolName(x.tool, titles)}`}
                                      onClick={() => void saveOrShow(accept(s, i))}
                                    >
                                      <Check aria-hidden="true" />
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`Dismiss ${toolName(x.tool, titles)}`}
                                      onClick={() => void saveOrShow(dismiss(s, i))}
                                    >
                                      <X aria-hidden="true" />
                                    </button>
                                  </>
                                )}
                              </span>
                            ) : null,
                          )}
                          {editable && (
                            <EditPopover
                              className="source-chip"
                              label={`Add another tool for ${object.name}`}
                              heading={`${object.name} is also in`}
                              description="Another tool that holds part of this record."
                              entry={null}
                              options={options}
                              titles={titles}
                              exclude={used}
                              onSave={(next) => save(withAlso(s, next))}
                              trigger={
                                <span className="source-add">
                                  <Plus aria-hidden="true" />
                                  {s.also.length ? "" : "Add"}
                                </span>
                              }
                            />
                          )}
                        </div>
                        <button
                          type="button"
                          className="sources-col-end sources-details"
                          aria-label={`${object.name} source details`}
                          onClick={() => setDetail(object.id)}
                        >
                          <ChevronRight aria-hidden="true" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>
      <Sheet open={!!detailRow} onOpenChange={(open) => !open && setDetail(null)}>
        <SheetContent className="sources-sheet">
          {detailRow && (
            <SourceDetails
              key={detailRow.object.id}
              name={detailRow.object.name}
              objectId={detailRow.object.id}
              sources={detailRow.sources}
              titles={titles}
              editable={editable}
              onSave={save}
            />
          )}
        </SheetContent>
      </Sheet>
    </section>
  );
}

function PrimaryContent({
  entry,
  titles,
}: {
  entry: SourceEntry;
  titles: Record<string, string>;
}) {
  return (
    <>
      <ToolBadge tool={entry.tool} />
      <span className="source-module-text">
        <strong>{toolName(entry.tool, titles)}</strong>
        <small>{entry.reads}</small>
      </span>
      <ChevronDown className="source-caret" aria-hidden="true" />
    </>
  );
}

function ChipContent({ tool, titles }: { tool: string; titles: Record<string, string> }) {
  return (
    <>
      <ToolBadge tool={tool} size={16} />
      {toolName(tool, titles)}
    </>
  );
}

function SourceDetails({
  name,
  objectId,
  sources,
  titles,
  editable,
  onSave,
}: {
  name: string;
  objectId: string;
  sources: ObjectSources;
  titles: Record<string, string>;
  editable: boolean;
  onSave: (next: ObjectSources) => Promise<void>;
}) {
  const [notes, setNotes] = useState(sources.notes);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  return (
    <>
      <SheetHeader>
        <SheetTitle>{name}</SheetTitle>
        <SheetDescription>
          Where AI finds {name.toLowerCase()} records. Saved in{" "}
          <code>{sources.source}</code>.
        </SheetDescription>
      </SheetHeader>
      <div className="sources-sheet-body">
        <dl>
          <dt>Primary source</dt>
          <dd>
            {sources.primary
              ? `${toolName(sources.primary.tool, titles)} · ${sources.primary.reads}`
              : "None yet. AI will say it can't answer."}
          </dd>
          <dt>Also in</dt>
          <dd>
            {sources.also.length
              ? sources.also
                  .map((e) => `${toolName(e.tool, titles)} · ${e.reads}`)
                  .join(", ")
              : "None"}
          </dd>
          {sources.suggested.length > 0 && (
            <>
              <dt>Suggested by AI</dt>
              {sources.suggested.map((s) => (
                <dd key={s.tool + s.role}>
                  {toolName(s.tool, titles)} · {s.reads} ({s.role})
                  {s.reason && <small>{s.reason}</small>}
                </dd>
              ))}
            </>
          )}
        </dl>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setStatus("");
            try {
              await onSave({ ...sources, notes });
              setStatus("Saved.");
            } catch (error) {
              setStatus(error instanceof Error ? error.message : "Could not save.");
            }
            setBusy(false);
          }}
        >
          <label>
            <span>Notes for AI</span>
            <small>Filters, matching rules, or what to leave out.</small>
            <textarea
              value={notes}
              readOnly={!editable}
              maxLength={4000}
              rows={6}
              placeholder="e.g. Exclude test and cancelled orders."
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>
          <footer>
            <a href={`#/business-map/objects/${objectId}`}>Open {name}</a>
            {editable && (
              <Button type="submit" size="sm" disabled={busy || notes === sources.notes}>
                {busy ? "Saving…" : "Save notes"}
              </Button>
            )}
          </footer>
          {status && <p role="status">{status}</p>}
        </form>
      </div>
    </>
  );
}
