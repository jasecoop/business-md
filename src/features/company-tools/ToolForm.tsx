import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Cable,
  FileText,
  BookOpen,
  PanelsTopLeft,
  Search,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  appChoices,
  kindLabels,
  validateTool,
  type CompanyTool,
  type ResourceType,
} from "./tool-model";

export type CatalogueApp = {
  id: string;
  title: string;
  summary: string;
  category: string;
  url: string;
};
export type Department = { id: string; name: string; color: string };
export function ToolMark({
  tool,
}: {
  tool: Pick<CompanyTool, "provider" | "kind" | "title" | "resourceType">;
}) {
  const app = appChoices.find((item) => item.id === tool.provider);
  return (
    <span
      className="ct-mark"
      style={
        app ? { color: app.color, background: `${app.color}10` } : undefined
      }
      aria-hidden="true"
    >
      {tool.resourceType === "skill" ? (
        <BookOpen size={19} />
      ) : tool.resourceType === "asset" ? (
        <PanelsTopLeft size={19} />
      ) : app ? (
        app.mark
      ) : tool.kind === "mcp" ? (
        <Cable size={21} />
      ) : (
        <FileText size={20} />
      )}
    </span>
  );
}

export function ToolForm({
  existing,
  resourceType = "tool",
  tools,
  departments,
  save,
  close,
  searchCatalogue,
  details,
}: {
  details?: () => void;
  existing?: CompanyTool;
  resourceType?: ResourceType;
  tools: CompanyTool[];
  departments: Department[];
  save: (tool: CompanyTool) => void | Promise<void>;
  searchCatalogue?: (query: string) => Promise<CatalogueApp[]>;
  close: () => void;
}) {
  const category = existing?.resourceType ?? resourceType;
  const isTool = category === "tool";
  const singular = category[0].toUpperCase() + category.slice(1);
  const [step, setStep] = useState<"choose" | "details">(
    existing || !isTool ? "details" : "choose",
  );
  const [query, setQuery] = useState("");
  const [fields, setFields] = useState<CompanyTool>(
    existing ?? {
      id: `${category}.${crypto.randomUUID()}`,
      resourceType: category,
      title: "",
      summary: "",
      kind: isTool ? "composio" : "record",
      url: "",
      endpoint: "",
      audience: "all",
      departments: [],
      enabled: true,
    },
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [catalogue, setCatalogue] = useState<readonly CatalogueApp[]>(
    searchCatalogue ? [] : appChoices,
  );
  const [searching, setSearching] = useState(!!searchCatalogue);
  const [searchError, setSearchError] = useState("");
  useEffect(() => {
    if (!searchCatalogue) return;
    let active = true;
    const timer = setTimeout(() => {
      setSearching(true);
      setSearchError("");
      setCatalogue([]);
      searchCatalogue(query)
        .then((items) => {
          if (active) setCatalogue(items);
        })
        .catch((e) => {
          if (active) setSearchError(e.message);
        })
        .finally(() => {
          if (active) setSearching(false);
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, searchCatalogue]);
  const update = (patch: Partial<CompanyTool>) => {
    setFields({ ...fields, ...patch });
    setError("");
  };
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    const tool = {
      ...fields,
      title: fields.title.trim(),
      summary: fields.summary.trim(),
      url: fields.url.trim(),
      endpoint: fields.endpoint.trim(),
      departments:
        fields.audience === "all"
          ? []
          : fields.departments.filter((id) =>
              departments.some((d) => d.id === id),
            ),
    };
    const invalid = validateTool(
      tool,
      departments.map((d) => d.id),
    );
    if (invalid) {
      setError(invalid);
      return;
    }
    if (
      tools.some(
        (item) =>
          item.id !== tool.id &&
          (item.title.toLowerCase() === tool.title.toLowerCase() ||
            (tool.kind === "composio" && item.provider === tool.provider)),
      )
    ) {
      setError(
        "This tool is already in the company catalogue. Edit its existing entry instead.",
      );
      return;
    }
    setSaving(true);
    try {
      await save(tool);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save this tool.");
    } finally {
      setSaving(false);
    }
  }
  const choices = catalogue.filter((app) =>
    `${app.title} ${app.category}`
      .toLowerCase()
      .includes(query.toLowerCase().trim()),
  );
  return (
    <>
      <SheetHeader>
        <p className="ct-eyebrow">Company catalogue</p>
        <SheetTitle>
          {existing
            ? `Edit ${existing.title}`
            : `Add ${category === "asset" ? "an" : "a"} ${category}`}
        </SheetTitle>
        <SheetDescription>
          {step === "choose"
            ? "Bring the tools your team uses into one place."
            : isTool
              ? "Choose who this tool is available to. Each person connects their own account."
              : `Describe this ${category} and choose who can use it.`}
        </SheetDescription>
      </SheetHeader>
      {step === "choose" ? (
        <div className="ct-sheet-body">
          <div className="ct-search">
            <Search size={16} />
            <Input
              aria-label="Search tool catalogue"
              placeholder="Search for a tool…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <p className="ct-subtle">Find a tool to add to your company.</p>
          {searching && <p role="status">Searching…</p>}
          {searchError && (
            <p className="ct-error" role="alert">
              {searchError}
            </p>
          )}
          <div className="ct-app-list">
            {choices.map((app) => {
              const added = tools.some(
                (tool) =>
                  tool.id !== fields.id &&
                  (tool.provider === app.id ||
                    tool.title.toLowerCase() === app.title.toLowerCase()),
              );
              return (
                <button
                  type="button"
                  key={app.id}
                  disabled={added}
                  onClick={() => {
                    update({
                      kind: "composio",
                      provider: app.id,
                      title: app.title,
                      summary: app.summary,
                      url: app.url,
                      endpoint: "",
                    });
                    setStep("details");
                  }}
                >
                  <ToolMark
                    tool={{
                      kind: "composio",
                      provider: app.id,
                      title: app.title,
                    }}
                  />
                  <span>
                    <strong>{app.title}</strong>
                    <small>{app.category}</small>
                  </span>
                  {added ? (
                    <span className="ct-added">Added</span>
                  ) : (
                    <ArrowRight size={16} />
                  )}
                </button>
              );
            })}
            {!choices.length && !searching && !searchError && (
              <div className="ct-empty">
                <Search size={24} />
                <h3>No tools found</h3>
                <p>Try another name, or add your tool below.</p>
                <Button variant="outline" onClick={() => setQuery("")}>
                  Search again
                </Button>
              </div>
            )}
          </div>
          <div className="ct-type-explainer mt-5">
            <h3>Can't find your tool?</h3>
            <p>
              Add any company tool. You can include its MCP settings if it has
              an AI connection.
            </p>
            <Button
              onClick={() => {
                update({
                  kind: "record",
                  provider: undefined,
                  title: existing?.title ?? query.trim(),
                  summary: existing?.summary ?? "",
                  url: existing?.url ?? "",
                  endpoint: "",
                });
                setStep("details");
              }}
            >
              Add a new tool <ArrowRight size={15} />
            </Button>
          </div>
        </div>
      ) : (
        <form className="ct-form" onSubmit={submit} noValidate>
          <div className="ct-sheet-body">
            {!existing && isTool && (
              <button
                type="button"
                className="ct-back"
                onClick={() => setStep("choose")}
              >
                <ArrowLeft size={14} /> Choose another tool
              </button>
            )}
            <div className="ct-selected-app">
              <ToolMark tool={fields} />
              <div>
                <strong>{fields.title || `Company ${category}`}</strong>
                <span>{isTool ? kindLabels[fields.kind] : singular}</span>
              </div>
            </div>
            {isTool &&
              existing?.kind === "record" &&
              fields.kind === "record" && (
                <Button
                  type="button"
                  variant="outline"
                  className="mb-5"
                  onClick={() => {
                    setStep("choose");
                  }}
                >
                  <Cable size={15} /> Add an AI connection
                </Button>
              )}
            {existing && details && (
              <Button
                type="button"
                variant="outline"
                className="mb-5"
                onClick={details}
              >
                View {category} details
              </Button>
            )}
            <label className="ct-field">
              {singular} name
              <Input
                value={fields.title}
                maxLength={100}
                onChange={(e) => update({ title: e.target.value })}
                placeholder={
                  category === "skill"
                    ? "e.g. Strategy Planner"
                    : category === "asset"
                      ? "e.g. Brand guidelines"
                      : fields.kind === "record"
                        ? "e.g. Production planner"
                        : "e.g. Internal knowledge search"
                }
                required
              />
            </label>
            <label className="ct-field">
              Description
              <textarea
                rows={3}
                maxLength={500}
                value={fields.summary}
                onChange={(e) => update({ summary: e.target.value })}
                placeholder={`What does your team use this ${category} for?`}
                required
              />
            </label>
            {isTool && fields.kind !== "composio" && (
              <label className="ct-radio mb-4">
                <input
                  type="checkbox"
                  checked={fields.kind === "mcp"}
                  onChange={(e) =>
                    update({
                      kind: e.target.checked ? "mcp" : "record",
                      endpoint: e.target.checked ? fields.endpoint : "",
                    })
                  }
                />
                <span>
                  <strong>Add MCP settings</strong>
                  <small>
                    Optional. Enable this if the tool has an MCP server.
                  </small>
                </span>
              </label>
            )}
            {fields.kind === "mcp" && (
              <label className="ct-field">
                MCP endpoint
                <Input
                  type="url"
                  value={fields.endpoint}
                  onChange={(e) => update({ endpoint: e.target.value })}
                  placeholder="https://tools.your-company.com/mcp"
                  required
                />
                <small>
                  Use a public HTTPS endpoint. Don't include tokens or
                  passwords.
                </small>
              </label>
            )}
            {fields.kind === "mcp" && (
              <label className="ct-field">
                Authentication
                <select
                  value={fields.auth ?? "bearer"}
                  onChange={(e) =>
                    update({
                      auth: e.target.value as "public" | "bearer" | "oauth",
                    })
                  }
                >
                  <option value="oauth">Sign in with OAuth</option>
                  <option value="bearer">
                    Each user supplies a personal bearer token
                  </option>
                  <option value="public">Public server (no credentials)</option>
                </select>
              </label>
            )}
            {fields.kind === "mcp" && fields.auth === "oauth" && (
              <label className="ct-field">
                OAuth scopes <span className="ct-optional">Optional</span>
                <Input
                  value={fields.scope ?? ""}
                  maxLength={256}
                  placeholder="e.g. read"
                  onChange={(e) => update({ scope: e.target.value })}
                />
                <small>
                  Use the scopes documented by your MCP server. It must support
                  dynamic registration and PKCE on the same origin.
                </small>
              </label>
            )}
            <label className="ct-field">
              Website <span className="ct-optional">Optional</span>
              <Input
                type="url"
                value={fields.url}
                onChange={(e) => update({ url: e.target.value })}
                placeholder="https://…"
              />
            </label>
            <fieldset className="ct-access">
              <legend>
                <Users size={16} /> Available to
              </legend>
              <label className="ct-radio">
                <input
                  type="radio"
                  name="audience"
                  checked={fields.audience === "all"}
                  onChange={() => update({ audience: "all" })}
                />
                <span>
                  <strong>Everyone in the company</strong>
                  <small>
                    Includes people who join later, in any department.
                  </small>
                </span>
              </label>
              <label className="ct-radio">
                <input
                  type="radio"
                  name="audience"
                  checked={fields.audience === "departments"}
                  onChange={() => update({ audience: "departments" })}
                />
                <span>
                  <strong>Selected departments</strong>
                  <small>Only people in the departments you choose.</small>
                </span>
              </label>
              {fields.audience === "departments" && (
                <div className="ct-department-options">
                  {departments.map((department) => (
                    <label key={department.id}>
                      <input
                        type="checkbox"
                        checked={fields.departments.includes(department.id)}
                        onChange={() =>
                          update({
                            departments: fields.departments.includes(
                              department.id,
                            )
                              ? fields.departments.filter(
                                  (id) => id !== department.id,
                                )
                              : [...fields.departments, department.id],
                          })
                        }
                      />
                      <span
                        className="ct-dept-dot"
                        style={{ background: department.color }}
                      />
                      {department.name}
                    </label>
                  ))}
                  {!departments.length && (
                    <p>
                      No departments have been defined. Choose everyone for now,
                      or add departments before assigning this resource.
                    </p>
                  )}
                </div>
              )}
            </fieldset>
            {existing && (
              <label className="ct-radio ct-enabled">
                <input
                  type="checkbox"
                  checked={fields.enabled}
                  onChange={(e) => update({ enabled: e.target.checked })}
                />
                <span>
                  <strong>Available to members</strong>
                  <small>
                    Turn off to restrict access without removing this resource.
                  </small>
                </span>
              </label>
            )}
            <p className="ct-note">
              {fields.kind === "record"
                ? `This is a company ${category} record. It does not grant an app connection or run automatically.`
                : "Company access doesn't grant additional rights in the app. Each person's app account determines what information they can access."}
            </p>
            {error && (
              <p className="ct-error" role="alert">
                {error}
              </p>
            )}
          </div>
          <footer className="ct-sheet-footer">
            <Button type="button" variant="outline" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving
                ? "Saving…"
                : existing
                  ? "Save changes"
                  : `Add ${category}`}
            </Button>
          </footer>
        </form>
      )}
    </>
  );
}
