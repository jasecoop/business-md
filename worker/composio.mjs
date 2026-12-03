// Composio Platform REST v3.1. Only this server-side adapter sees the project key.
import { fetchWithoutRedirects } from "./upstream-fetch.mjs";
export const fail = (message, status = 400) => {
  throw Object.assign(new Error(message), { status });
};
export async function digest(value) {
  return Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
    ),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
}
export const providerUser = async (station, person) =>
  "cs_" + (await digest(JSON.stringify([station, person])));
const segment = (value) => encodeURIComponent(value);
export function composio(env, fetcher = fetch) {
  async function api(path, body) {
    if (!env.COMPOSIO_API_KEY)
      fail(
        "App connections are not configured yet. Ask your administrator.",
        503,
      );
    const response = await fetchWithoutRedirects(
      fetcher,
      "https://backend.composio.dev/api/v3.1" + path,
      {
        method: body === undefined ? "GET" : "POST",
        headers: {
          "x-api-key": env.COMPOSIO_API_KEY,
          "content-type": "application/json",
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(20000),
      },
    );
    if (!response.ok)
      fail(
        "The app connection service could not complete this request. Please retry or contact your administrator.",
        502,
      );
    // Bound responses, including account objects which may contain upstream secrets. Never return those objects to clients.
    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 4 * 1024 * 1024) {
        await reader.cancel();
        fail("App response is too large.", 502);
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const c of chunks) {
      bytes.set(c, offset);
      offset += c.length;
    }
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  return {
    async catalog(query) {
      const data = await api(
        "/toolkits?" +
          new URLSearchParams({ search: query, type: "native", limit: "50" }),
      );
      return (data.items ?? [])
        .filter((t) => t.composio_managed_auth_schemes?.length)
        .map((t) => ({
          id: t.slug,
          title: t.name,
          summary: (t.meta?.description ?? "").slice(0, 500),
          category: t.meta?.categories?.map((c) => c.name).join(", ") ?? "App",
          url: t.meta?.app_url ?? "",
        }));
    },
    async toolkit(slug) {
      const t = await api("/toolkits/" + segment(slug));
      if (t.slug !== slug || !t.composio_managed_auth_schemes?.length)
        fail(
          "This app does not support managed sign-in. Add it with its own MCP settings instead.",
        );
      return t;
    },
    async session(user, toolkit, account) {
      const s = await api("/tool_router/session", {
        user_id: user,
        toolkits: { enable: [toolkit] },
        instant: false,
        manage_connections: { enable: false },
        workbench: { enable: false },
        proxy_execute: { enable: false },
        search: { enable: true },
        execute: { enable_multi_execute: false },
        ...(account ? { connected_accounts: { [toolkit]: [account] } } : {}),
      });
      if (typeof s.session_id !== "string")
        fail("Invalid app session response.", 502);
      return s.session_id;
    },
    async link(session, toolkit, callback) {
      const link = await api(
        "/tool_router/session/" + segment(session) + "/link",
        { toolkit, callback_url: callback },
      );
      const url = new URL(link.redirect_url);
      if (
        url.protocol !== "https:" ||
        !["app.composio.dev", "connect.composio.dev"].includes(url.hostname) ||
        url.username ||
        url.password ||
        typeof link.connected_account_id !== "string"
      )
        fail("Invalid app sign-in response.", 502);
      return { url: url.href, account: link.connected_account_id };
    },
    async verify(account, user, toolkit) {
      const a = await api("/connected_accounts/" + segment(account));
      if (
        a.id !== account ||
        a.user_id !== user ||
        a.toolkit?.slug?.toLowerCase() !== toolkit.toLowerCase() ||
        a.status !== "ACTIVE" ||
        a.is_disabled ||
        a.auth_config?.is_disabled
      )
        fail(
          "The account is not connected. Complete sign-in and try again.",
          409,
        );
    },
    async search(session, toolkit, query) {
      if (typeof query !== "string" || !query.trim() || query.length > 500)
        fail("Describe the action you need in up to 500 characters.");
      const result = await api(
        "/tool_router/session/" + segment(session) + "/search",
        { queries: [{ use_case: query }], search_strategy: "tool_search" },
      );
      const candidates = Object.values(result.tool_schemas ?? {})
        .filter((t) => t.toolkit?.toLowerCase() === toolkit.toLowerCase())
        .slice(0, 8);
      const tools = [];
      for (const candidate of candidates)
        tools.push(await this.action(candidate.tool_slug, toolkit));
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              tools,
              guidance:
                "Run a returned action using its exact slug and input schema. Source-app permissions apply.",
            }),
          },
        ],
      };
    },
    async action(slug, toolkit) {
      if (
        typeof slug !== "string" ||
        !/^[A-Z0-9_]{1,200}$/.test(slug) ||
        slug.startsWith("COMPOSIO_")
      )
        fail("Choose an app action from search results.", 403);
      const tool = await api("/tools/" + segment(slug));
      if (
        tool.slug !== slug ||
        tool.toolkit?.slug?.toLowerCase() !== toolkit.toLowerCase()
      )
        fail("This action does not belong to this app.", 403);
      return {
        slug: tool.slug,
        description: tool.description,
        inputSchema: tool.input_parameters,
      };
    },
    async execute(session, account, slug, args) {
      const result = await api(
        "/tool_router/session/" + segment(session) + "/execute",
        { tool_slug: slug, arguments: args, account },
      );
      return {
        isError: result.result_type !== "completed",
        content: [
          {
            type: "text",
            text: JSON.stringify(
              result.result_type === "completed"
                ? { data: result.data, log_id: result.log_id }
                : {
                    error: "The app did not complete the tool call.",
                    log_id: result.log_id,
                  },
            ),
          },
        ],
      };
    },
  };
}
