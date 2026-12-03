import { adminOf } from "./accounts.mjs";
import { fetchWithoutRedirects } from "./upstream-fetch.mjs";
import {
  auth,
  refreshAuthorization,
} from "@modelcontextprotocol/sdk/client/auth.js";
import {
  googleCredential,
  discover,
  endpointFor,
  open,
  seal,
  withClient,
} from "./connectors.mjs";

const json = (data, status = 200) =>
  Response.json(data, { status, headers: { "cache-control": "no-store" } });
const now = () => Math.floor(Date.now() / 1000);
const callback = "/api/team-tools/callback";
const grantScope = (row) =>
  JSON.stringify([
    "team-tools",
    row.station,
    row.person,
    row.tool,
    row.generation,
  ]);
const err = (text) => ({ isError: true, content: [{ type: "text", text }] });
function oauthFetch(endpoint, fetcher) {
  return (url, init) => {
    if (new URL(url).origin !== new URL(endpoint).origin)
      throw Error("Unsupported authorization server");
    return fetchWithoutRedirects(fetcher, url, {
      ...init,
      signal: AbortSignal.timeout(10000),
    });
  };
}
export async function authorize(
  rec,
  session,
  origin,
  state,
  code,
  fetcher,
  redirectUrl = origin + callback,
) {
  let redirect;
  const provider = {
    redirectUrl,
    clientMetadata: {
      client_name: "Control Station",
      redirect_uris: [redirectUrl],
      response_types: ["code"],
      grant_types: ["authorization_code", "refresh_token"],
      token_endpoint_auth_method: "none",
    },
    state: () => state,
    clientInformation: () => session.client,
    saveClientInformation: (info) => {
      session.client = info;
    },
    discoveryState: () => session.discovery,
    saveDiscoveryState: (value) => {
      session.discovery = value;
    },
    tokens: () => undefined,
    saveTokens: (value) => {
      session.tokens = value;
    },
    saveCodeVerifier: (value) => {
      session.verifier = value;
    },
    codeVerifier: () => session.verifier,
    redirectToAuthorization: (url) => {
      if (
        url.origin !== new URL(rec.endpoint).origin ||
        url.searchParams.get("code_challenge_method") !== "S256"
      )
        throw Error("Unsupported authorization endpoint");
      redirect = url.href;
    },
  };
  const outcome = await auth(provider, {
    serverUrl: rec.endpoint,
    scope: rec.scope || undefined,
    authorizationCode: code,
    fetchFn: oauthFetch(rec.endpoint, fetcher),
  });
  if ((code && outcome !== "AUTHORIZED") || (!code && outcome !== "REDIRECT"))
    throw Error("Unexpected OAuth response");
  return redirect;
}

export function teamTools(env, user, origin, fetcher = fetch) {
  const stmt = (sql, ...args) => env.DB.prepare(sql).bind(...args);
  const access = (station) =>
    stmt(
      `SELECT c.name, ${adminOf()} AS admin FROM companies c WHERE c.id=? AND (c.owner=? OR EXISTS(SELECT 1 FROM tool_members WHERE station=c.id AND person=?))`,
      user.sub,
      user.sub,
      station,
      user.sub,
      user.sub,
    ).first();
  const join =
    " FROM tool_connections g JOIN recommended_tools r ON r.station=g.station AND r.id=g.tool ";
  const scoped = " WHERE g.station=? AND g.person=? AND g.tool=? ";
  async function saveSecret(row, data) {
    return seal(env.CONNECTOR_KEY, JSON.stringify(data), grantScope(row));
  }
  async function loadSecret(row) {
    return JSON.parse(
      await open(env.CONNECTOR_KEY, row.secret, grantScope(row)),
    );
  }
  function scopedTools(station) {
    return {
      async definitions() {
        const rows = await stmt(
          "SELECT tool,definition FROM tool_connections WHERE station=? AND person=? AND definition IS NOT NULL",
          station,
          user.sub,
        ).all();
        return rows.results.map((row) => ({
          ...JSON.parse(row.definition),
          name: row.tool,
        }));
      },
      async call(name, args) {
        const row = await stmt(
          "SELECT g.*,r.endpoint,r.upstream" +
            join +
            scoped +
            " AND g.definition IS NOT NULL",
          station,
          user.sub,
          name,
        ).first();
        if (!row)
          return err(
            "Tool unavailable. Connect your own provider account in Company tools.",
          );
        try {
          const session = await loadSecret(row);
          if (row.expires !== null && row.expires <= now() + 30) {
            if (!session.tokens.refresh_token)
              return err("Reconnect your provider account in Company tools.");
            const locked = await stmt(
              "UPDATE tool_connections SET refreshing=? WHERE station=? AND person=? AND tool=? AND generation=? AND secret=? AND refreshing<?",
              now() + 45,
              station,
              user.sub,
              name,
              row.generation,
              row.secret,
              now(),
            ).run();
            if (!locked.meta.changes)
              return err("Connection changed or is refreshing. Retry shortly.");
            try {
              session.tokens = await refreshAuthorization(
                session.discovery.authorizationServerUrl,
                {
                  metadata: session.discovery.authorizationServerMetadata,
                  clientInformation: session.client,
                  refreshToken: session.tokens.refresh_token,
                  resource: new URL(
                    session.discovery.resourceMetadata?.resource ??
                      row.endpoint,
                  ),
                  fetchFn: oauthFetch(row.endpoint, fetcher),
                },
              );
              const updated = await stmt(
                "UPDATE tool_connections SET secret=?,expires=?,refreshing=0 WHERE station=? AND person=? AND tool=? AND generation=? AND secret=?",
                await saveSecret(row, session),
                expiry(session),
                station,
                user.sub,
                name,
                row.generation,
                row.secret,
              ).run();
              if (!updated.meta.changes)
                return err("Connection removed or replaced.");
            } finally {
              await stmt(
                "UPDATE tool_connections SET refreshing=0 WHERE station=? AND person=? AND tool=? AND generation=? AND secret=?",
                station,
                user.sub,
                name,
                row.generation,
                row.secret,
              ).run();
            }
          }
          return await withClient(
            row.endpoint,
            session.apiKey
              ? googleCredential(row.endpoint, session.apiKey)
              : (session.tokens?.access_token ?? null),
            fetcher,
            (client, signal) =>
              client.callTool(
                { name: row.upstream, arguments: args },
                undefined,
                { signal },
              ),
          );
        } catch {
          return err(
            "Provider call failed. Check the service or reconnect your own account in Company tools.",
          );
        }
      },
    };
  }
  async function manage(request) {
    const url = new URL(request.url);
    if (url.pathname === callback && request.method === "GET") {
      const state = url.searchParams.get("state");
      if (!state) return json({ error: "Missing sign-in state." }, 400);
      const row = await stmt(
        "UPDATE tool_connections SET state=NULL WHERE state=? AND person=? AND deadline>? RETURNING *",
        state,
        user.sub,
        now(),
      ).first();
      if (!row)
        return json(
          {
            error:
              "This sign-in expired or has already been used. Start again from Company tools.",
          },
          400,
        );
      const back = new URL("/team-tools.html", origin);
      back.searchParams.set("station", row.station);
      let result = "cancelled";
      const code = url.searchParams.get("code");
      if (code && !url.searchParams.has("error")) {
        try {
          const rec = await stmt(
            "SELECT * FROM recommended_tools WHERE station=? AND id=?",
            row.station,
            row.tool,
          ).first();
          const pending = {
            ...row,
            generation: row.pending_id,
            secret: row.pending_secret,
          };
          const session = await loadSecret(pending);
          const issuer = url.searchParams.get("iss");
          if (issuer && issuer !== session.discovery.authorizationServerUrl)
            throw Error("Issuer changed");
          await authorize(rec, session, origin, state, code, fetcher);
          delete session.verifier;
          const tools = await discover(
            rec.endpoint,
            session.tokens.access_token,
            fetcher,
          );
          const tool = tools.find((t) => t.name === rec.upstream);
          if (!tool) throw Error("Missing tool");
          const definition = JSON.stringify({
            description: tool.description,
            inputSchema: tool.inputSchema,
            outputSchema: tool.outputSchema,
          });
          if (new TextEncoder().encode(definition).length > 65536)
            throw Error("Schema too large");
          const saved = await stmt(
            "UPDATE tool_connections SET generation=pending_id,pending_id=NULL,pending_secret=NULL,refreshing=0,secret=?,expires=?,definition=? WHERE station=? AND person=? AND tool=? AND pending_id=?",
            await saveSecret(pending, session),
            expiry(session),
            definition,
            row.station,
            user.sub,
            row.tool,
            row.pending_id,
          ).run();
          result = saved.meta.changes ? "connected" : "cancelled";
        } catch {
          result = "failed";
        }
      }
      if (result !== "connected")
        await stmt(
          "UPDATE tool_connections SET pending_id=NULL,pending_secret=NULL WHERE station=? AND person=? AND tool=? AND pending_id=?",
          row.station,
          user.sub,
          row.tool,
          row.pending_id,
        ).run();
      if ((await access(row.station))?.admin) {
        back.pathname = "/";
        back.search = "";
        back.searchParams.set("company", row.station);
        back.hash = "/tools/connections/company";
      }
      back.searchParams.set("result", result);
      return new Response(null, {
        status: 303,
        headers: {
          location: back.href,
          "cache-control": "no-store",
          "referrer-policy": "no-referrer",
        },
      });
    }
    if (url.pathname !== "/api/team-tools")
      return json({ error: "Unknown route" }, 404);
    const station = url.searchParams.get("station");
    if (request.method === "GET" && !station) {
      return json(
        (
          await stmt(
            "SELECT id,name FROM companies WHERE owner=? OR id IN (SELECT station FROM tool_members WHERE person=?) ORDER BY name",
            user.sub,
            user.sub,
          ).all()
        ).results,
      );
    }
    const company = station && (await access(station));
    if (!company) return json({ error: "Station unavailable." }, 404);
    if (request.method === "GET") {
      const tools = (
        await stmt(
          "SELECT r.*,g.definition IS NOT NULL AS connected FROM recommended_tools r LEFT JOIN tool_connections g ON g.station=r.station AND g.tool=r.id AND g.person=? WHERE r.station=? ORDER BY r.upstream",
          user.sub,
          station,
        ).all()
      ).results;
      const members = company.admin
        ? (
            await stmt(
              "SELECT a.email,a.subject FROM tool_members m JOIN accounts a ON m.person=a.subject WHERE m.station=? AND m.person!=?",
              station,
              user.sub,
            ).all()
          ).results
        : [];
      return json({ ...company, tools, members });
    }
    if (
      request.method !== "POST" ||
      request.headers.get("content-type")?.split(";")[0] !== "application/json"
    )
      return json({ error: "Expected a JSON POST." }, 400);
    const {
      action,
      tool,
      endpoint,
      upstream,
      scope = "",
      apiKey,
      token,
      authMode = "oauth",
      email,
      person,
    } = await request.json();
    if (
      ["recommend", "withdraw", "add-member", "remove-member"].includes(action)
    ) {
      if (!company.admin)
        return json({ error: "Station owner required." }, 403);
      if (action === "add-member") {
        const matches = (
          await stmt(
            "SELECT subject FROM accounts WHERE lower(email)=lower(?)",
            String(email).trim(),
          ).all()
        ).results;
        if (matches.length !== 1)
          return json(
            { error: "Ask the teammate to sign in to Control Station first." },
            400,
          );
        await stmt(
          "INSERT OR IGNORE INTO tool_members(station,person) VALUES (?,?)",
          station,
          matches[0].subject,
        ).run();
      } else if (action === "remove-member") {
        if (person === user.sub)
          return json({ error: "Owner access is permanent." }, 400);
        await stmt(
          "DELETE FROM tool_members WHERE station=? AND person=?",
          station,
          person,
        ).run();
      } else if (action === "recommend") {
        if (!["oauth", "public", "bearer", "google-key"].includes(authMode))
          return json({ error: "Unsupported authentication method." }, 400);
        if (
          typeof upstream !== "string" ||
          !upstream.trim() ||
          upstream.length > 128 ||
          typeof scope !== "string" ||
          scope.length > 256
        )
          return json(
            { error: "Enter a valid MCP tool name and OAuth scope." },
            400,
          );
        const name =
          "ext_" +
          upstream.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 30) +
          "_" +
          crypto.randomUUID().slice(0, 8);
        const added = await stmt(
          "INSERT OR IGNORE INTO recommended_tools(station,id,endpoint,upstream,scope,auth_mode) SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM recommended_tools WHERE station=?)<64",
          station,
          name,
          endpointFor(endpoint, origin),
          upstream.trim(),
          scope.trim(),
          authMode,
          station,
        ).run();
        if (!added.meta.changes)
          return json(
            { error: "Already recommended or station limit reached." },
            409,
          );
      } else
        await stmt(
          "DELETE FROM recommended_tools WHERE station=? AND id=?",
          station,
          tool,
        ).run();
      return json({ ok: true });
    }
    if (action === "disconnect") {
      await stmt(
        "DELETE FROM tool_connections WHERE station=? AND person=? AND tool=?",
        station,
        user.sub,
        tool,
      ).run();
      return json({ ok: true });
    }
    if (action !== "connect") return json({ error: "Unknown operation." }, 400);
    const rec = await stmt(
      "SELECT * FROM recommended_tools WHERE station=? AND id=?",
      station,
      tool,
    ).first();
    if (!rec) return json({ error: "Recommendation unavailable." }, 404);
    if (company.admin)
      await stmt(
        "INSERT OR IGNORE INTO tool_members(station,person) VALUES (?,?)",
        station,
        user.sub,
      ).run();
    const state = crypto.randomUUID(),
      row = {
        station,
        tool,
        person: user.sub,
        generation: crypto.randomUUID(),
      },
      session = {};
    if (apiKey !== undefined || rec.auth_mode !== "oauth") {
      if (
        rec.auth_mode === "bearer" &&
        (typeof token !== "string" ||
          !token.trim() ||
          token.length > 4096 ||
          /[\r\n]/.test(token))
      )
        return json({ error: "Enter a valid provider token." }, 400);
      const credential =
        apiKey !== undefined || rec.auth_mode === "google-key"
          ? googleCredential(rec.endpoint, apiKey)
          : rec.auth_mode === "bearer"
            ? token.trim()
            : null;
      const tools = await discover(rec.endpoint, credential, fetcher);
      const selected = tools.find((t) => t.name === rec.upstream);
      if (!selected)
        return json(
          { error: "This key cannot access the recommended tool." },
          400,
        );
      const definition = JSON.stringify({
        description: selected.description,
        inputSchema: selected.inputSchema,
        outputSchema: selected.outputSchema,
      });
      if (new TextEncoder().encode(definition).length > 65536)
        return json({ error: "Tool schema exceeds 64 KiB." }, 400);
      await stmt(
        "INSERT INTO tool_connections(station,person,tool,generation,deadline,secret,definition) VALUES (?,?,?,?,0,?,?) ON CONFLICT(station,person,tool) DO UPDATE SET generation=excluded.generation,state=NULL,pending_id=NULL,pending_secret=NULL,expires=NULL,refreshing=0,secret=excluded.secret,definition=excluded.definition",
        station,
        user.sub,
        tool,
        row.generation,
        await saveSecret(
          row,
          typeof credential === "string"
            ? { tokens: { access_token: credential } }
            : (credential ?? {}),
        ),
        definition,
      ).run();
      return json({ connected: true });
    }
    let redirect;
    try {
      redirect = await authorize(
        rec,
        session,
        origin,
        state,
        undefined,
        fetcher,
      );
    } catch {
      return json(
        {
          error:
            "Could not start provider sign-in. Check support for OAuth discovery, dynamic registration and PKCE.",
        },
        502,
      );
    }
    await stmt(
      "INSERT INTO tool_connections(station,person,tool,generation,pending_id,state,deadline,pending_secret) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(station,person,tool) DO UPDATE SET pending_id=excluded.pending_id,state=excluded.state,deadline=excluded.deadline,pending_secret=excluded.pending_secret",
      station,
      user.sub,
      tool,
      row.generation,
      row.generation,
      state,
      now() + 600,
      await saveSecret(row, session),
    ).run();
    return json({ redirect });
  }
  return { access, scopedTools, manage };
}
function expiry(session) {
  return Number.isFinite(session.tokens.expires_in)
    ? now() + session.tokens.expires_in
    : null;
}

export async function refreshMcpSession(endpoint, session, fetcher = fetch) {
  if (!session.tokens?.refresh_token) throw Error("Reconnect your account.");
  const refreshed = await refreshAuthorization(
    session.discovery.authorizationServerUrl,
    {
      metadata: session.discovery.authorizationServerMetadata,
      clientInformation: session.client,
      refreshToken: session.tokens.refresh_token,
      resource: new URL(
        session.discovery.resourceMetadata?.resource ?? endpoint,
      ),
      fetchFn: oauthFetch(endpoint, fetcher),
    },
  );
  session.tokens = {
    ...refreshed,
    refresh_token: refreshed.refresh_token ?? session.tokens.refresh_token,
  };
  return session;
}
export const mcpExpiry = (session) =>
  Number.isFinite(session.tokens?.expires_in)
    ? Date.now() + session.tokens.expires_in * 1000
    : null;
