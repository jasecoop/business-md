import { Loader } from "@/components/ui/loader";
import { useCallback, useEffect, useState, type CSSProperties } from "react";
import {
  Cable,
  ChevronDown,
  ChevronRight,
  History,
  Info,
  Plus,
  Search,
  Users,
  ExternalLink,
  LockKeyhole,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { companyId, hosted } from "@/lib/brain";
import { usePlan } from "@/lib/plan";
import {
  ToolForm,
  ToolMark,
  type CatalogueApp,
  type Department,
} from "./ToolForm";
import {
  availableTo,
  resourceLabels,
  resourceRoutes,
  type ResourceType,
  kindLabels,
  type CompanyTool,
  type PreviewUser,
} from "./tool-model";
import "./company-tools.css";
import "../workspace/resource-list.css";
type Member = { person: string; email: string; departments: string[] };
type Data = {
  tools: CompanyTool[];
  user: PreviewUser;
  departments: Department[];
  members: Member[];
  connections: Record<string, string>;
  configured: boolean;
  development?: boolean;
  localMcpConfig?: Record<string, unknown>;
  mcp: string;
  oauthEnabled: boolean;
  oauthMcp: string;
  aiClients: { id: string; name: string; created: number; expires: number }[];
  audit: {
    id: number;
    person: string;
    tool: string;
    action: string;
    outcome: string;
    created: number;
  }[];
};
type Panel =
  | { kind: "add" | "members" | "harness" | "audit" }
  | { kind: "detail" | "edit" | "connect"; id: string }
  | null;
const endpoint = "/api/company-tools?company=" + encodeURIComponent(companyId);
async function api<T>(body?: unknown, search?: string): Promise<T> {
  const r = await fetch(
    endpoint +
      (search === undefined ? "" : "&search=" + encodeURIComponent(search)),
    body
      ? {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }
      : undefined,
  );
  if (!r.headers.get("content-type")?.includes("application/json"))
    throw new Error(
      "Tools needs the Control Station service. Restart the local app and retry.",
    );
  const value = await r.json();
  if (!r.ok) throw new Error(value.error ?? "Could not load tools.");
  return value;
}
const searchCatalogue = (query: string) =>
  api<CatalogueApp[]>(undefined, query);
export function HostedTools({
  id,
  resourceType = "tool",
}: {
  id?: string;
  resourceType?: ResourceType;
}) {
  const label = resourceLabels[resourceType];
  const isTools = resourceType === "tool";
  const { plan } = usePlan();
  const toolsLocked = !!plan && plan.features.tools.state !== "enabled";
  const [data, setData] = useState<Data | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(
      new URLSearchParams(window.location.search).get("toolConnection") ===
        "failed"
        ? "Sign-in was not completed. Open the tool and try connecting again."
        : "",
    );
  const [panel, setPanel] = useState<Panel>(id ? { kind: "detail", id } : null),
    [query, setQuery] = useState(""),
    [kind, setKind] = useState("all"),
    [department, setDepartment] = useState("all");
  const [removeConfirm, setRemoveConfirm] = useState(false);
  const [busy, setBusy] = useState(false),
    [credential, setCredential] = useState("");
  const [email, setEmail] = useState(""),
    [memberDepartments, setMemberDepartments] = useState<string[]>([]);
  const refresh = useCallback(async () => {
    setData(await api<Data>());
  }, []);
  useEffect(() => {
    let active = true;
    api<Data>()
      .then((v) => {
        if (active) {
          setData(v);
          const requested = id && v.tools.find((t) => t.id === id);
          if (requested && (requested.resourceType ?? "tool") !== resourceType)
            window.location.replace(
              "#" +
                resourceRoutes[requested.resourceType ?? "tool"] +
                "/" +
                requested.id,
            );
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [id, resourceType]);
  // The sheet's key changes only when a new panel opens. Changing it while
  // the sheet closes remounts the closing sheet, which then never finishes
  // and leaves its invisible overlay blocking the page.
  const [sheetKey, setSheetKey] = useState(id ? `detail${id}` : "");
  function show(next: Panel) {
    setPanel(next);
    if (next) setSheetKey(next.kind + ("id" in next ? next.id : ""));
    setRemoveConfirm(false);
    setError("");
    setCredential("");
  }
  async function mutate(body: unknown, message: string, close = true) {
    setBusy(true);
    setError("");
    try {
      await api(body);
      await refresh();
      setNotice(message);
      if (close) show(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  }
  async function connect(tool: CompanyTool) {
    setBusy(true);
    setError("");
    try {
      const result = await api<{ url?: string }>({
        action: "connect",
        id: tool.id,
        credential,
      });
      setCredential("");
      if (result.url) {
        window.location.assign(result.url);
        return;
      }
      await refresh();
      show(null);
      setNotice("Account connected.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Connection failed.");
    } finally {
      setBusy(false);
    }
  }
  if (!data)
    return (
      <section className="ct-page">
        <h1>{label}</h1>
        {error ? (
          <>
            <p className="ct-error" role="alert">
              {error}
            </p>
            <Button
              onClick={() => void refresh().catch((e) => setError(e.message))}
            >
              Retry
            </Button>
          </>
        ) : (
          <Loader
            label={`Loading ${label.toLowerCase()}`}
            detail="Reading the company catalogue and your connections."
          />
        )}
      </section>
    );
  const selected =
    panel && "id" in panel
      ? data.tools.find((t) => t.id === panel.id)
      : undefined;
  const resources = data.tools.filter(
    (t) => (t.resourceType ?? "tool") === resourceType,
  );
  const visible = resources.filter(
    (t) =>
      (kind === "all" || t.kind === kind) &&
      (department === "all" ||
        t.audience === "all" ||
        t.departments.includes(department)) &&
      `${t.title} ${t.summary}`.toLowerCase().includes(query.toLowerCase()),
  );
  const audience = (tool: CompanyTool) =>
    tool.audience === "all"
      ? "Everyone"
      : tool.departments
          .map((id) => data.departments.find((d) => d.id === id)?.name ?? id)
          .join(", ");
  const connectable = (t: CompanyTool) => t.kind !== "record" && t.enabled;
  const groups: { title: string; note: string; items: CompanyTool[] }[] =
    isTools
      ? [
          {
            title: "Needs connecting",
            note: "connect with your own account to use them in your AI",
            items: visible.filter(
              (t) => connectable(t) && data.connections[t.id] !== "connected",
            ),
          },
          {
            title: "Connected",
            note: "available in your AI now",
            items: visible.filter(
              (t) => connectable(t) && data.connections[t.id] === "connected",
            ),
          },
          {
            title: "Other company tools",
            note: "records and turned-off tools have no AI connection",
            items: visible.filter((t) => !connectable(t)),
          },
        ]
      : [
          {
            title: "For everyone",
            note: "every person and agent can use these",
            items: visible.filter((t) => t.audience === "all"),
          },
          {
            title: "Specific departments",
            note: "only people and agents in these departments can use them",
            items: visible.filter((t) => t.audience !== "all"),
          },
        ];
  const open = (tool: CompanyTool) =>
    show({ kind: data.user.admin ? "edit" : "detail", id: tool.id });
  return (
    <section className="ct-page rl-page">
      <header className="rl-header">
        <div>
          <h1>
            {label}
            {data.development && (
              <span
                className="rl-chip"
                title={
                  isTools
                    ? "Local operator. Connect each app with your own account."
                    : "Local operator. Shared company resources."
                }
              >
                Local workspace
              </span>
            )}
          </h1>
          <p>
            {isTools
              ? "The software your team uses, connected to your AI in one place."
              : resourceType === "skill"
                ? "Reusable instructions for how your team gets work done."
                : "Design systems, templates and materials your team reuses."}
          </p>
        </div>
        <div className="rl-actions">
          {data.user.admin && (
            <>
              <Button variant="ghost" onClick={() => show({ kind: "members" })}>
                <Users data-icon="inline-start" /> People & access
              </Button>
              <Button variant="ghost" onClick={() => show({ kind: "audit" })}>
                <History data-icon="inline-start" /> Access history
              </Button>
            </>
          )}
          {isTools && (
            <Button variant="outline" onClick={() => show({ kind: "harness" })}>
              <Cable data-icon="inline-start" /> Connect your AI
            </Button>
          )}
          {data.user.admin && (
            <Button onClick={() => show({ kind: "add" })}>
              <Plus data-icon="inline-start" /> Add {resourceType}
            </Button>
          )}
        </div>
      </header>
      {isTools && !hosted && toolsLocked && (
        <div className="rl-notice">
          <Info size={16} aria-hidden="true" />
          <span>
            <strong>App connections are off.</strong> Add a Composio key on
            Free, or upgrade to Paid. Company tools and custom MCP servers still
            work.
          </span>
          <a href="#/settings/plan">Add a key or upgrade</a>
        </div>
      )}
      {isTools && hosted && data.user.admin && !data.configured && (
        <div className="rl-notice">
          <Info size={16} aria-hidden="true" />
          <span>
            <strong>App sign-in is awaiting server configuration.</strong> You
            can add company tools and custom MCP servers now.
          </span>
        </div>
      )}
      {error && !panel && (
        <p className="rl-status error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rl-status">
          {notice}
        </p>
      )}
      <div className="rl-toolbar">
        <div className="rl-search">
          <Search size={16} aria-hidden="true" />
          <Input
            aria-label={`Search company ${label.toLowerCase()}`}
            placeholder={`Search ${label.toLowerCase()}`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {isTools && (
          <div className="rl-select">
            <select
              aria-label="Filter tool type"
              value={kind}
              onChange={(e) => setKind(e.target.value)}
            >
              <option value="all">All tool types</option>
              <option value="composio">Connected apps</option>
              <option value="mcp">Custom MCP</option>
              <option value="record">Tool records</option>
            </select>
            <ChevronDown size={16} aria-hidden="true" />
          </div>
        )}
        {data.user.admin && (
          <div className="rl-select">
            <select
              aria-label="Filter department"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
            >
              <option value="all">All departments</option>
              {data.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <ChevronDown size={16} aria-hidden="true" />
          </div>
        )}
      </div>
      {groups
        .filter((group) => group.items.length)
        .map((group) => (
          <section
            className="rl-section"
            key={group.title}
            aria-label={group.title}
          >
            <div className="rl-section-heading">
              <h2>{group.title}</h2>
              <p>
                {group.items.length} · {group.note}
              </p>
            </div>
            {group.items.map((tool) => {
              const status = data.connections[tool.id];
              const off = !tool.enabled && tool.kind !== "record";
              const state =
                isTools && tool.kind === "record"
                  ? { tone: "off", text: "Reference only" }
                  : off
                    ? { tone: "off", text: "Turned off" }
                    : !isTools
                      ? { tone: "", text: "Available" }
                      : status === "connected"
                        ? { tone: "", text: "Connected" }
                        : status === "error" || status === "expired"
                          ? { tone: "error", text: "Reconnect needed" }
                          : { tone: "off", text: "Not connected" };
              return (
                <article
                  className={`rl-row${off ? " off" : ""}`}
                  key={tool.id}
                  style={
                    {
                      "--rl-lanes": isTools
                        ? "120px 160px 150px"
                        : "200px 120px 16px",
                    } as CSSProperties
                  }
                >
                  <button className="rl-main" onClick={() => open(tool)}>
                    <ToolMark tool={tool} />
                    <span className="rl-name">
                      <strong>{tool.title}</strong>
                      <small>{tool.summary}</small>
                    </span>
                    {isTools && (
                      <span className="rl-lane">{kindLabels[tool.kind]}</span>
                    )}
                    <span className="rl-lane">
                      {!isTools && tool.audience === "all"
                        ? ""
                        : audience(tool)}
                    </span>
                    <span className={`rl-state ${state.tone}`}>
                      {state.text}
                    </span>
                    {!isTools && (
                      <ChevronRight
                        size={16}
                        className="rl-chevron"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                  {isTools && (
                    <div className="rl-action">
                      {connectable(tool) && status === "connected" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          aria-label={`Manage ${tool.title} connection`}
                          onClick={() => show({ kind: "detail", id: tool.id })}
                        >
                          Manage
                        </Button>
                      ) : connectable(tool) && availableTo(tool, data.user) ? (
                        <Button
                          size="sm"
                          onClick={() => show({ kind: "connect", id: tool.id })}
                        >
                          {status === "error" || status === "expired"
                            ? "Reconnect"
                            : "Connect"}
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => open(tool)}
                        >
                          Details
                        </Button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </section>
        ))}
      {!visible.length && (
        <div className="rl-empty">
          <h2>
            {resources.length
              ? `No matching ${label.toLowerCase()}`
              : `No ${label.toLowerCase()} available`}
          </h2>
          <p>
            {resources.length
              ? "Try another search or filter."
              : data.user.admin
                ? isTools
                  ? "Search for an app, or add a company tool."
                  : `Add your first ${resourceType} to the company catalogue.`
                : `Your company admin can assign ${label.toLowerCase()} to your department.`}
          </p>
        </div>
      )}
      <p className="rl-footnote">
        <LockKeyhole size={13} aria-hidden="true" />
        {isTools
          ? "Departments control who can use each tool. Your own app permissions still apply."
          : `Departments control who can use each ${resourceType}. Turned-off ${label.toLowerCase()} stay in the catalogue, visible only to admins.`}
      </p>
      <Sheet
        open={!!panel}
        onOpenChange={(open) => {
          if (!open && !busy) show(null);
        }}
      >
        <SheetContent className="ct-sheet" key={sheetKey}>
          {(panel?.kind === "add" || panel?.kind === "edit") && (
            <ToolForm
              existing={panel.kind === "edit" ? selected : undefined}
              resourceType={resourceType}
              details={
                selected
                  ? () => show({ kind: "detail", id: selected.id })
                  : undefined
              }
              tools={data.tools}
              departments={data.departments}
              searchCatalogue={isTools ? searchCatalogue : undefined}
              close={() => show(null)}
              save={async (tool) => {
                await api({ action: "save", tool });
                await refresh();
                show(null);
                setNotice(
                  `${resourceType[0].toUpperCase() + resourceType.slice(1)} saved.`,
                );
              }}
            />
          )}
          {panel?.kind === "detail" && selected && (
            <>
              <SheetHeader>
                <p className="ct-eyebrow">
                  {isTools
                    ? kindLabels[selected.kind]
                    : resourceType === "skill"
                      ? "Skill"
                      : "Asset"}
                </p>
                <SheetTitle>{selected.title}</SheetTitle>
                <SheetDescription>{selected.summary}</SheetDescription>
              </SheetHeader>
              <div className="ct-sheet-body">
                <div className="ct-detail-top">
                  <ToolMark tool={selected} />
                  {selected.url && (
                    <a href={selected.url} target="_blank" rel="noreferrer">
                      Open website <ExternalLink size={14} />
                    </a>
                  )}
                  {data.user.admin && (
                    <Button
                      variant="outline"
                      onClick={() => show({ kind: "edit", id: selected.id })}
                    >
                      Edit {resourceType}
                    </Button>
                  )}
                </div>
                <section className="ct-detail-section">
                  <h3>Company access</h3>
                  <p>
                    {audience(selected)}
                    {!selected.enabled ? " · Not shared with members" : ""}
                  </p>
                </section>
                {isTools && (
                  <section className="ct-detail-section">
                    <h3>Your connection</h3>
                    {selected.kind === "record" ? (
                      <p>This company tool does not have an AI connection.</p>
                    ) : availableTo(selected, data.user) ? (
                      <>
                        <p>
                          {data.connections[selected.id] === "connected"
                            ? "Your account is connected. Reconnect to refresh its available actions."
                            : "Connect your personal account to use this tool with your AI."}
                        </p>
                        <div className="ct-detail-buttons">
                          <Button
                            onClick={() =>
                              show({ kind: "connect", id: selected.id })
                            }
                          >
                            {data.connections[selected.id]
                              ? "Reconnect"
                              : "Connect account"}
                          </Button>
                          {data.connections[selected.id] && (
                            <Button
                              variant="outline"
                              disabled={busy}
                              onClick={() =>
                                void mutate(
                                  { action: "disconnect", id: selected.id },
                                  "Disconnected from Control Station. App authorization can also be revoked in the source app.",
                                )
                              }
                            >
                              Disconnect
                            </Button>
                          )}
                        </div>
                      </>
                    ) : (
                      <p>
                        Tool access is paused or not assigned to your
                        department.
                      </p>
                    )}
                  </section>
                )}
                {selected.kind === "mcp" && (
                  <code className="ct-endpoint">{selected.endpoint}</code>
                )}
                {data.user.admin && !selected.source && (
                  <section className="ct-remove-section">
                    {removeConfirm ? (
                      <>
                        <p>
                          Remove this resource from the company? Any app
                          connections will also be disconnected.
                        </p>
                        <Button
                          variant="destructive"
                          disabled={busy}
                          onClick={() =>
                            void mutate(
                              { action: "remove", id: selected.id },
                              "Tool removed.",
                            )
                          }
                        >
                          Confirm removal
                        </Button>
                        <Button
                          variant="ghost"
                          onClick={() => setRemoveConfirm(false)}
                        >
                          Cancel
                        </Button>
                      </>
                    ) : (
                      <Button
                        variant="ghost"
                        onClick={() => setRemoveConfirm(true)}
                      >
                        Remove {resourceType}
                      </Button>
                    )}
                  </section>
                )}
                {selected.source && (
                  <p className="ct-note">
                    Company source: {selected.source}. Access settings are
                    managed here.
                  </p>
                )}
              </div>
            </>
          )}
          {panel?.kind === "connect" && selected && (
            <>
              <SheetHeader>
                <SheetTitle>Connect {selected.title}</SheetTitle>
                <SheetDescription>
                  Connect your own account. Your existing app permissions still
                  apply.
                </SheetDescription>
              </SheetHeader>
              <div className="ct-sheet-body">
                {selected.kind === "composio" || selected.auth === "oauth" ? (
                  <p>
                    Continue to secure sign-in, then return here. Your
                    credentials stay with the connection service.
                  </p>
                ) : selected.auth === "public" ? (
                  <p>This public MCP server does not need credentials.</p>
                ) : (
                  <label className="ct-field">
                    Personal bearer token
                    <Input
                      type="password"
                      autoComplete="off"
                      value={credential}
                      onChange={(e) => setCredential(e.target.value)}
                    />
                    <small>
                      Encrypted on the server. Only used for your connection.
                    </small>
                  </label>
                )}
                <p className="ct-note">
                  Only connect accounts you are authorized to use.
                </p>
                <Button disabled={busy} onClick={() => void connect(selected)}>
                  {busy ? "Connecting…" : "Continue"}
                </Button>
              </div>
            </>
          )}
          {panel?.kind === "members" && (
            <>
              <SheetHeader>
                <SheetTitle>People and departments</SheetTitle>
                <SheetDescription>
                  Add people by their verified sign-in email and choose their
                  departments.
                </SheetDescription>
              </SheetHeader>
              <div className="ct-sheet-body">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void mutate(
                      {
                        action: "member",
                        email,
                        departments: memberDepartments,
                      },
                      "Company access saved.",
                      false,
                    );
                  }}
                >
                  <label className="ct-field">
                    Email
                    <Input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </label>
                  <fieldset className="ct-department-options">
                    <legend>Departments</legend>
                    {data.departments.map((d) => (
                      <label key={d.id}>
                        <input
                          type="checkbox"
                          checked={memberDepartments.includes(d.id)}
                          onChange={() =>
                            setMemberDepartments((prev) =>
                              prev.includes(d.id)
                                ? prev.filter((v) => v !== d.id)
                                : [...prev, d.id],
                            )
                          }
                        />
                        {d.name}
                      </label>
                    ))}
                  </fieldset>
                  <p className="ct-note">
                    People must sign in once before being added. No department
                    selection gives access only to tools available to everyone.
                    Add your own email to assign your departments too.
                  </p>
                  <Button type="submit" disabled={busy}>
                    Save person
                  </Button>
                </form>
                <section className="ct-detail-section">
                  {data.members.map((m) => (
                    <div className="ct-detail-section" key={m.person}>
                      <strong>{m.email}</strong>
                      <p>
                        {m.departments
                          .map(
                            (id) =>
                              data.departments.find((d) => d.id === id)?.name ??
                              id,
                          )
                          .join(", ") || "No departments"}
                      </p>
                      <div className="ct-detail-buttons">
                        <Button
                          variant="outline"
                          onClick={() => {
                            setEmail(m.email);
                            setMemberDepartments(m.departments);
                          }}
                        >
                          Edit departments
                        </Button>
                        {m.person !== data.user.id && (
                          <Button
                            variant="ghost"
                            disabled={busy}
                            onClick={() =>
                              void mutate(
                                { action: "remove-member", person: m.person },
                                "Company access removed.",
                                false,
                              )
                            }
                          >
                            Remove access
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </section>
              </div>
            </>
          )}
          {panel?.kind === "harness" && (
            <>
              <SheetHeader>
                <SheetTitle>Connect your AI</SheetTitle>
                <SheetDescription>
                  Use your permitted tools through Control Station MCP.
                </SheetDescription>
              </SheetHeader>
              <div className="ct-sheet-body">
                {data.localMcpConfig ? (
                  <>
                    <label className="connection-field">
                      Local MCP configuration
                      <textarea
                        readOnly
                        rows={12}
                        value={JSON.stringify(data.localMcpConfig, null, 2)}
                        className="ct-local-config"
                      />
                    </label>
                    <Button
                      variant="outline"
                      onClick={() =>
                        void navigator.clipboard
                          .writeText(
                            JSON.stringify(data.localMcpConfig, null, 2),
                          )
                          .then(() => setNotice("MCP configuration copied."))
                          .catch(() =>
                            setError(
                              "Select and copy the configuration above.",
                            ),
                          )
                      }
                    >
                      Copy configuration
                    </Button>
                    <p className="ct-note">
                      Add this server to your assistant’s local MCP
                      configuration. Keep Control Station running. The bridge
                      uses your local operator identity and never exposes your
                      app credentials.
                    </p>
                  </>
                ) : (
                  <>
                    <code className="ct-endpoint">
                      {data.oauthEnabled ? data.oauthMcp : data.mcp}
                    </code>
                    <Button
                      variant="outline"
                      onClick={() =>
                        void navigator.clipboard
                          .writeText(
                            data.oauthEnabled ? data.oauthMcp : data.mcp,
                          )
                          .then(() => setNotice("MCP address copied."))
                          .catch(() => setError("Copy the address manually."))
                      }
                    >
                      Copy MCP address
                    </Button>
                    <p className="ct-note">
                      {data.oauthEnabled ? (
                        "Add this address as a remote MCP server in your AI client. Sign in to Control Station, choose your company and allow access. Your client must support Streamable HTTP and OAuth sign-in."
                      ) : (
                        <>
                          This endpoint uses Streamable HTTP and your company’s
                          Cloudflare Access sign-in. Your AI client must support
                          that authentication, or use the company-approved local
                          authenticated bridge. Do not paste a shared service
                          credential into a personal AI client.
                        </>
                      )}
                    </p>
                  </>
                )}
                <p>
                  Only your connected, permitted tools are available. Removing
                  company access blocks subsequent tool calls.
                </p>
                {data.oauthEnabled && (
                  <section className="ct-detail-section">
                    <h3>Your AI clients</h3>
                    <p className="ct-note">
                      Each client is authorized for this company for up to 30
                      days. Revoking it blocks further calls immediately.
                    </p>
                    {data.aiClients.length === 0 && (
                      <p>No AI clients connected yet.</p>
                    )}
                    {data.aiClients.map((client) => (
                      <div className="ct-detail-section" key={client.id}>
                        <strong>{client.name}</strong>
                        <p>
                          Expires{" "}
                          {new Date(client.expires).toLocaleDateString()}
                        </p>
                        <Button
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            void mutate(
                              { action: "revoke-client", id: client.id },
                              "AI client access revoked.",
                              false,
                            )
                          }
                        >
                          Revoke access
                        </Button>
                      </div>
                    ))}
                  </section>
                )}
              </div>
            </>
          )}
          {panel?.kind === "audit" && (
            <>
              <SheetHeader>
                <SheetTitle>Access history</SheetTitle>
                <SheetDescription>
                  Recent access changes and tool executions. Arguments and app
                  data are not recorded.
                </SheetDescription>
              </SheetHeader>
              <div className="ct-sheet-body">
                {data.audit.map((entry, i) => (
                  <div className="ct-detail-section" key={i}>
                    <strong>
                      {entry.action} · {entry.outcome}
                    </strong>
                    <p>
                      {data.tools.find((t) => t.id === entry.tool)?.title ??
                        entry.tool}
                    </p>
                    <small>
                      {data.members.find((m) => m.person === entry.person)
                        ?.email ?? entry.person}{" "}
                      · {new Date(entry.created).toLocaleString()} · Ref ct_
                      {entry.id}
                    </small>
                  </div>
                ))}
              </div>
            </>
          )}
          {error && (
            <p className="ct-error px-6" role="alert">
              {error}
            </p>
          )}
        </SheetContent>
      </Sheet>
    </section>
  );
}
