import { Loader } from "@/components/ui/loader";
import { useEffect, useState, type FormEvent } from "react";
import {
  Cable,
  Check,
  ChevronRight,
  KeyRound,
  Library,
  Link2,
  Plus,
  Users,
  Wrench,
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
import { ToolPicker, type Choice } from "./ToolPicker";
import catalog from "../../../shared/tool-catalog.json";
import "./connections.css";

type Tab = "company" | "personal" | "directory";
type Tool = {
  id: string;
  upstream: string;
  endpoint: string;
  connected: boolean;
  auth_mode?: string;
  scope?: string;
};
type Personal = { name: string; upstream: string; endpoint: string };
type Member = { subject: string; email: string };
type Catalogue = { admin: boolean; tools: Tool[]; members: Member[] };
type Body = Record<string, string>;
async function api<T>(url: string, method = "GET", body?: Body): Promise<T> {
  const r = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.headers.get("content-type")?.includes("application/json"))
    throw Error("Sign in again to manage tools.");
  const data = await r.json();
  if (!r.ok) throw Error(data.error || "Could not load tools.");
  return data;
}
export function ToolNav({ tab }: { tab: Tab }) {
  return (
    <nav className="tool-nav" aria-label="Tool sections">
      {(
        [
          ["directory", "Tool directory", Library, "#/tools"],
          ["company", "Company tools", Wrench, "#/tools/connections/company"],
          [
            "personal",
            "Personal connectors",
            Cable,
            "#/tools/connections/personal",
          ],
        ] as const
      ).map(([key, label, Icon, href]) => (
        <a
          key={key}
          href={href}
          aria-current={key === tab ? "page" : undefined}
        >
          <Icon size={16} />
          {label}
        </a>
      ))}
    </nav>
  );
}
function FormField({
  name,
  label,
  type = "text",
  initial = "",
  required = true,
}: {
  name: string;
  label: string;
  type?: string;
  initial?: string;
  required?: boolean;
}) {
  return (
    <label className="connection-field">
      {label}
      <Input
        type={type}
        name={name}
        defaultValue={initial}
        required={required}
        autoComplete={type === "password" ? "off" : undefined}
      />
    </label>
  );
}
function values(e: FormEvent<HTMLFormElement>): Body {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget)) as Body;
}
const messages: Record<string, string> = {
  connected: "Account connected. Refresh tool discovery in your AI client.",
  cancelled: "Sign-in cancelled or expired.",
  failed: "Connection failed. Check the provider permissions and tool name.",
};
export function Connections({
  station,
  tab,
  inside = true,
}: {
  station: string;
  tab: "company" | "personal";
  inside?: boolean;
}) {
  const company = tab === "company",
    url = "/api/team-tools?station=" + encodeURIComponent(station);
  const [catalogue, setCatalogue] = useState<Catalogue>(),
    [personal, setPersonal] = useState<Personal[]>([]),
    [loaded, setLoaded] = useState(false);
  const [panel, setPanel] = useState<
      "recommend" | "members" | "setup" | "discover" | "credential" | null
    >(null),
    [status, setStatus] = useState(
      messages[new URLSearchParams(location.search).get("result") || ""] || "",
    ),
    [failure, setFailure] = useState(""),
    [busy, setBusy] = useState(false),
    [revision, setRevision] = useState(0);
  const [chosen, setChosen] = useState<Choice>(),
    [found, setFound] = useState<{ name: string; description?: string }[]>([]),
    [source, setSource] = useState<Body>({});
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        if (company) {
          const data = await api<Catalogue>(url);
          if (!active) return;
          setCatalogue(data);
        } else {
          const items = await api<Personal[]>("/api/connectors");
          if (active) setPersonal(items);
        }
        if (active) setLoaded(true);
      } catch (e) {
        if (active) setFailure((e as Error).message);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [company, url, revision]);
  async function act(fn: () => Promise<void>, message = "", close = false) {
    setBusy(true);
    setFailure("");
    try {
      await fn();
      if (close) changePanel(null);
      setStatus(message);
      setRevision((n) => n + 1);
    } catch (e) {
      setFailure((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const teamAction = (body: Body, message: string, close = false) =>
    act(
      async () => {
        const r = await api<{ redirect?: string }>(url, "POST", body);
        if (r.redirect) location.assign(r.redirect);
      },
      message,
      close,
    );
  function changePanel(next: typeof panel) {
    setPanel(next);
    setStatus("");
    setFailure("");
    setSource({});
    setFound([]);
  }
  const tools: Tool[] = company
    ? catalogue?.tools || []
    : personal.map((t) => ({ ...t, id: t.name, connected: true, scope: "" }));
  const identify = (t: { endpoint: string; upstream: string }) =>
    catalog.find((x) => x.endpoint === t.endpoint && x.upstream === t.upstream);
  function connect(t: Tool) {
    const known = identify(t);
    const auth = known?.auth === "google-key" ? "google-key" : t.auth_mode;
    if (auth === "google-key" || auth === "bearer") {
      setChosen({
        ...t,
        label: known?.label ?? t.upstream,
        scope: t.scope ?? "",
        auth,
      });
      changePanel("credential");
    } else
      void teamAction({ action: "connect", tool: t.id }, "Tool connected.");
  }
  function pick(item: Choice) {
    if (item.provider && !item.upstream) {
      setChosen(item);
      changePanel("discover");
      return;
    }
    if (company) {
      void teamAction(
        {
          action: "recommend",
          endpoint: item.endpoint,
          upstream: item.upstream,
          scope: item.scope,
          authMode: item.auth,
        },
        "Tool recommended.",
        true,
      );
    } else {
      setChosen(item);
      changePanel("credential");
    }
  }
  const panelTitle =
    panel === "credential"
      ? "Connect " + (chosen?.label ?? "tool")
      : panel === "members"
        ? "Tool access"
        : panel === "setup"
          ? "Connect an AI client"
          : panel === "recommend"
            ? "Recommend a tool"
            : "Add a connector";
  return (
    <section className="connections-page">
      <header className="connections-header">
        <div>
          <h1>
            {inside
              ? "Tools"
              : company
                ? "Company tools"
                : "Personal connectors"}
          </h1>
          <p>
            {company
              ? "Connect your own account to the tools your company recommends."
              : "Choose the external tools available through your personal MCP connection."}
          </p>
        </div>
        {((company && catalogue?.admin) || !company) && (
          <Button
            onClick={() => {
              setChosen(undefined);
              changePanel(company ? "recommend" : "discover");
            }}
          >
            <Plus />
            {company ? "Recommend a tool" : "Add a connector"}
          </Button>
        )}
      </header>
      {inside && <ToolNav tab={tab} />}
      <div className="connection-layout">
        <section className="connection-library">
          <h2>{company ? "Recommended tools" : "Your connectors"}</h2>
          {!loaded && !failure && <Loader label="Loading tools" />}
          {loaded && !tools.length && (
            <div className="connection-empty">
              <div className="connection-icon">
                <Cable />
              </div>
              <h3>
                {company
                  ? "No recommendations yet"
                  : "No personal connectors yet"}
              </h3>
              <p>
                {company
                  ? catalogue?.admin
                    ? "Recommend the first tool for your team."
                    : "Your company’s recommendations will appear here."
                  : "Add an MCP endpoint to discover its tools."}
              </p>
            </div>
          )}
          {tools.map((t) => (
            <article key={t.id} className="connection-card">
              <div className="connection-icon">
                <Wrench size={19} />
              </div>
              <div className="connection-info">
                <h3>{identify(t)?.label ?? t.upstream}</h3>
                <small>{new URL(t.endpoint).hostname}</small>
                {t.connected && (
                  <span className="connection-state">
                    <Check size={13} />
                    Connected
                  </span>
                )}
              </div>
              <div className="connection-actions">
                {company && (
                  <Button
                    disabled={busy}
                    variant={t.connected ? "outline" : "default"}
                    onClick={() => connect(t)}
                  >
                    {t.connected
                      ? "Reconnect"
                      : t.auth_mode === "public"
                        ? "Enable tool"
                        : t.auth_mode === "bearer"
                          ? "Connect with token"
                          : t.auth_mode === "google-key" ||
                              identify(t)?.auth === "google-key"
                            ? "Connect with API key"
                            : "Add and sign in"}
                  </Button>
                )}
                {t.connected && (
                  <Button
                    disabled={busy}
                    variant="ghost"
                    onClick={() =>
                      company
                        ? teamAction(
                            { action: "disconnect", tool: t.id },
                            "Disconnected.",
                          )
                        : act(async () => {
                            await api(
                              "/api/connectors/" + encodeURIComponent(t.id),
                              "DELETE",
                            );
                          }, "Connector removed.")
                    }
                  >
                    {company ? "Disconnect" : "Remove"}
                  </Button>
                )}
                {company && catalogue?.admin && (
                  <Button
                    disabled={busy}
                    variant="ghost"
                    onClick={() =>
                      teamAction(
                        { action: "withdraw", tool: t.id },
                        "Recommendation withdrawn.",
                      )
                    }
                  >
                    Withdraw
                  </Button>
                )}
              </div>
            </article>
          ))}
        </section>
        <aside className="connection-settings">
          <h2>Connection settings</h2>
          <button onClick={() => changePanel("setup")}>
            <Link2 />
            Connect an AI client
            <ChevronRight />
          </button>
          {company && catalogue?.admin && (
            <button onClick={() => changePanel("members")}>
              <Users />
              Manage tool access
              <ChevronRight />
            </button>
          )}
        </aside>
      </div>
      <p role="status">{status}</p>
      {failure && !panel && (
        <p role="alert">
          {failure}{" "}
          <button
            onClick={() => {
              setFailure("");
              setRevision((n) => n + 1);
            }}
          >
            Retry
          </button>
        </p>
      )}
      <Sheet
        open={panel !== null}
        onOpenChange={(v) => {
          if (!v && !busy) changePanel(null);
        }}
      >
        <SheetContent className="connection-sheet">
          <SheetHeader>
            <SheetTitle>{panelTitle}</SheetTitle>
            <SheetDescription>
              {panel === "members"
                ? "Manage who can use this company’s recommendations."
                : panel === "recommend"
                  ? "Each teammate authorizes their own provider account."
                  : panel === "setup"
                    ? "Use your Control Station session in your MCP client."
                    : "Discover the tools offered by a public HTTPS MCP endpoint."}
            </SheetDescription>
          </SheetHeader>
          <div className="connection-panel">
            {(panel === "recommend" ||
              (panel === "discover" && !chosen?.provider)) && (
              <ToolPicker disabled={busy} onPick={pick} />
            )}
            {panel === "credential" && chosen && (
              <form
                onSubmit={(e) => {
                  const key = values(e).key;
                  const credential: Body =
                    chosen.auth === "google-key"
                      ? { apiKey: key }
                      : { token: key };
                  if (company && chosen.id)
                    void teamAction(
                      { action: "connect", tool: chosen.id, ...credential },
                      "Tool connected.",
                      true,
                    );
                  else
                    void act(
                      async () => {
                        await api("/api/connectors", "POST", {
                          endpoint: chosen.endpoint,
                          tool: chosen.upstream,
                          ...credential,
                        });
                      },
                      "Tool enabled.",
                      true,
                    );
                }}
              >
                <p>
                  {chosen.auth === "google-key"
                    ? "Use your own Google Cloud key with the Developer Knowledge API enabled."
                    : "Use a bearer token from your account on the provider."}
                </p>
                <FormField
                  name="key"
                  type="password"
                  label={
                    chosen.auth === "google-key"
                      ? "Google API key"
                      : "Provider bearer token"
                  }
                />
                <Button disabled={busy} type="submit">
                  Connect tool
                </Button>
              </form>
            )}
            {panel === "recommend" && (
              <details>
                <summary>Enter a custom MCP tool</summary>
                <form
                  onSubmit={(e) => {
                    void teamAction(
                      { ...values(e), action: "recommend" },
                      "Tool recommended.",
                      true,
                    );
                  }}
                >
                  <FormField name="endpoint" type="url" label="MCP endpoint" />
                  <FormField name="upstream" label="Upstream tool name" />
                  <FormField
                    name="scope"
                    required={false}
                    label="OAuth scopes"
                  />
                  <Button disabled={busy} type="submit">
                    Recommend tool
                  </Button>
                </form>
              </details>
            )}
            {panel === "members" && (
              <>
                <form
                  onSubmit={(e) => {
                    const body = values(e);
                    void teamAction(
                      { ...body, action: "add-member" },
                      "Teammate added.",
                    );
                  }}
                >
                  <FormField
                    name="email"
                    type="email"
                    label="Teammate’s Control Station email"
                  />
                  <Button type="submit" disabled={busy}>
                    Add teammate
                  </Button>
                </form>
                {catalogue?.members.map((m) => (
                  <div className="connection-member" key={m.subject}>
                    {m.email}
                    <Button
                      disabled={busy}
                      variant="ghost"
                      onClick={() =>
                        teamAction(
                          { action: "remove-member", person: m.subject },
                          "Access removed.",
                        )
                      }
                    >
                      Remove
                    </Button>
                  </div>
                ))}
              </>
            )}
            {panel === "setup" && (
              <>
                <h3>Streamable HTTP endpoint</h3>
                <code>
                  {location.origin}
                  {company
                    ? "/mcp/stations/" + encodeURIComponent(station)
                    : "/mcp"}
                </code>
                <h3>Local stdio adapter arguments</h3>
                <code>
                  {JSON.stringify([
                    "/absolute/path/to/control-station/scripts/mcp-stdio.mjs",
                    location.origin,
                    ...(company ? [station] : []),
                  ])}
                </code>
                <a
                  href={"/connect.html?company=" + encodeURIComponent(station)}
                >
                  Access sign-in instructions
                </a>
              </>
            )}
            {panel === "discover" && (
              <>
                <form
                  onChange={() => {
                    setFound([]);
                    setSource({});
                  }}
                  onSubmit={(e) => {
                    const body = values(e);
                    void act(async () => {
                      setSource(body);
                      const tools = await api<
                        { name: string; description?: string }[]
                      >("/api/connectors/discover", "POST", body);
                      if (!tools.length)
                        throw Error("This server returned no tools.");
                      setFound(tools);
                    }, "Discovery complete.");
                  }}
                >
                  {chosen?.provider ? (
                    <>
                      <strong>Provided by {chosen.provider}</strong>
                      <a href={chosen.source} target="_blank" rel="noreferrer">
                        Official setup guide
                      </a>
                      <code>{chosen.endpoint}</code>
                      <input
                        type="hidden"
                        name="endpoint"
                        value={chosen.endpoint}
                      />
                    </>
                  ) : (
                    <FormField
                      name="endpoint"
                      type="url"
                      label="MCP endpoint"
                    />
                  )}
                  <fieldset disabled={busy}>
                    {catalog.some(
                      (t) =>
                        t.endpoint === chosen?.endpoint &&
                        t.auth === "google-key",
                    ) ? (
                      <FormField
                        name="apiKey"
                        type="password"
                        label="Google API key"
                      />
                    ) : (
                      <FormField
                        name="token"
                        type="password"
                        label="Bearer token (if required for discovery)"
                        required={false}
                      />
                    )}
                    {company && chosen?.provider && (
                      <label>
                        Teammate authentication
                        <select
                          name="authMode"
                          defaultValue={
                            catalog.some(
                              (t) =>
                                t.endpoint === chosen.endpoint &&
                                t.auth === "google-key",
                            )
                              ? "google-key"
                              : "oauth"
                          }
                        >
                          {(catalog.some(
                            (t) =>
                              t.endpoint === chosen.endpoint &&
                              t.auth === "google-key",
                          )
                            ? [["google-key", "Google API key"]]
                            : [
                                ["oauth", "Sign in with OAuth"],
                                ["bearer", "Personal bearer token"],
                                ["public", "Public access"],
                              ]
                          ).map(([value, label]) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </fieldset>
                  <Button type="submit" disabled={busy}>
                    <KeyRound />
                    Discover tools
                  </Button>
                </form>
                {found.map((t) => (
                  <article key={t.name} className="connection-discovery">
                    <h3>{t.name}</h3>
                    <p>{t.description}</p>
                    <Button
                      disabled={busy}
                      variant="outline"
                      onClick={() =>
                        company
                          ? teamAction(
                              {
                                action: "recommend",
                                endpoint: source.endpoint,
                                upstream: t.name,
                                authMode: source.authMode,
                              },
                              "Tool recommended.",
                              true,
                            )
                          : act(async () => {
                              await api("/api/connectors", "POST", {
                                ...source,
                                tool: t.name,
                              });
                              setFound((f) =>
                                f.filter((x) => x.name !== t.name),
                              );
                            }, "Tool enabled.")
                      }
                    >
                      {company ? "Recommend tool" : "Enable"}
                    </Button>
                  </article>
                ))}
              </>
            )}
            {failure && <p role="alert">{failure}</p>}
            {status && <p role="status">{status}</p>}
          </div>
        </SheetContent>
      </Sheet>
    </section>
  );
}
