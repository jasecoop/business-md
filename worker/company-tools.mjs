import { adminOf } from "./accounts.mjs";
import { authorize, refreshMcpSession, mcpExpiry } from "./team-tools.mjs";
import { composio, digest, fail, providerUser } from "./composio.mjs";
import { plans } from "./plans.mjs";
import {
  discover,
  endpointFor,
  open,
  seal,
  withClient,
} from "./connectors.mjs";
import { accountStore } from "./index.mjs";
const json = (body, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });
const unavailable = () => ({
  isError: true,
  content: [
    {
      type: "text",
      text: "Tool unavailable. Check your company access and reconnect in Control Station.",
    },
  ],
});
const allowed = (tool, access) =>
  !!access &&
  tool.enabled &&
  (tool.audience === "all" ||
    tool.departments.some((d) => access.departments.includes(d)));
const parse = (row) =>
  row
    ? {
        resourceType: "tool",
        ...JSON.parse(row.config),
        generation: row.generation,
      }
    : null;
const safeWebsite = (value) => {
  if (!value) return "";
  try {
    const u = new URL(value);
    if (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.search &&
      !u.hash
    )
      return u.href;
  } catch {
    /* invalid */
  }
  fail("Use an HTTPS website without credentials or query parameters.");
};
export function companyTools(env, user, origin, fetcher = fetch) {
  const db = env.DB,
    provider = composio(env, fetcher);
  const statement = (sql, ...values) => db.prepare(sql).bind(...values);
  async function access(station) {
    const row = await statement(
      `SELECT c.name,c.owner,${adminOf()} AS admin FROM companies c WHERE c.id=? AND (c.owner=? OR EXISTS(SELECT 1 FROM tool_members m WHERE m.station=c.id AND m.person=?))`,
      user.sub,
      user.sub,
      station,
      user.sub,
      user.sub,
    ).first();
    if (!row) return null;
    const dept = await statement(
      "SELECT departments FROM company_tool_departments WHERE station=? AND person=?",
      station,
      user.sub,
    ).first();
    const validDepartments = new Set(
      ((await accountStore(db, row.owner).get(station)).groups ?? []).map(
        (d) => d.id,
      ),
    );
    return {
      name: row.name,
      admin: Boolean(row.admin),
      owner: row.owner,
      departments: JSON.parse(dept?.departments ?? "[]").filter((id) =>
        validDepartments.has(id),
      ),
    };
  }
  const audit = (station, tool, action, outcome = "ok") =>
    statement(
      "INSERT INTO company_tool_audit(station,person,tool,action,outcome,created) VALUES (?,?,?,?,?,?)",
      station,
      user.sub,
      tool,
      action,
      outcome,
      Date.now(),
    );
  const getTool = async (station, id) =>
    parse(
      await statement(
        "SELECT config,generation FROM company_tools WHERE station=? AND id=?",
        station,
        id,
      ).first(),
    );
  async function authorized(station, id) {
    const a = await access(station),
      tool = a && (await getTool(station, id));
    if (!tool || !allowed(tool, a)) fail("Tool unavailable.", 404);
    return tool;
  }
  async function snapshot(station, a) {
    return accountStore(db, a.owner).get(station);
  }
  async function importRecords(station, brain) {
    const inserts = (brain.tools ?? []).slice(0, 500).map((t) =>
      statement(
        "INSERT OR IGNORE INTO company_tools(station,id,config,generation) VALUES (?,?,?,?)",
        station,
        t.id,
        JSON.stringify({
          id: t.id,
          title: t.title,
          summary: t.summary || t.title,
          url: (() => {
            try {
              return safeWebsite(t.url);
            } catch {
              return "";
            }
          })(),
          source: t.source,
          kind: "record",
          resourceType: t.resourceType ?? "tool",
          endpoint: "",
          audience: "all",
          departments: [],
          enabled: false,
        }),
        crypto.randomUUID(),
      ),
    );
    for (let i = 0; i < inserts.length; i += 50)
      await db.batch(inserts.slice(i, i + 50));
    // Markdown owns classification for source records. Update only this field;
    // preserve edited names, grants, enabled state and any actual connections.
    const classifications = (brain.tools ?? [])
      .slice(0, 500)
      .map((t) =>
        statement(
          "UPDATE company_tools SET config=json_set(config,'$.resourceType',?,'$.revision',?) WHERE station=? AND id=? AND json_extract(config,'$.source')=? AND json_extract(config,'$.kind')='record' AND coalesce(json_extract(config,'$.resourceType'),'tool')!=?",
          t.resourceType ?? "tool",
          crypto.randomUUID(),
          station,
          t.id,
          t.source,
          t.resourceType ?? "tool",
        ),
      );
    for (let i = 0; i < classifications.length; i += 50)
      await db.batch(classifications.slice(i, i + 50));
  }
  const scope = (station, tool) =>
    JSON.stringify(["company-tools", station, user.sub, tool]);
  async function definitionsFor(station, tool, definitions) {
    if (JSON.stringify(definitions).length > 750000)
      fail("The tool catalogue is too large to store.", 502);
    return Promise.all(
      definitions.map(async (d) => ({
        ...d,
        upstream: d.name,
        name:
          "ext_ct_" +
          (await digest(JSON.stringify([station, tool.id, d.name]))).slice(
            0,
            48,
          ),
      })),
    );
  }
  async function active(station) {
    const a = await access(station);
    if (!a) return [];
    const rows = (
      await statement(
        "SELECT t.config,t.generation,c.generation AS connected_generation,c.definitions,c.account,c.session,c.credential,c.expires,c.refreshing FROM company_tools t JOIN company_tool_connections c ON c.station=t.station AND c.tool=t.id WHERE t.station=? AND c.person=? AND c.definitions IS NOT NULL",
        station,
        user.sub,
      ).all()
    ).results;
    return rows
      .map((r) => ({ ...r, tool: parse(r) }))
      .filter(
        (r) =>
          r.generation === r.connected_generation &&
          r.tool.kind !== "record" &&
          allowed(r.tool, a),
      );
  }
  async function stillActive(station, row) {
    return (await active(station)).some(
      (r) =>
        r.tool.id === row.tool.id &&
        r.generation === row.generation &&
        r.definitions === row.definitions &&
        r.account === row.account &&
        r.session === row.session &&
        r.credential === row.credential,
    );
  }
  const scopedTools = (station) => ({
    async definitions() {
      return (await active(station)).flatMap((r) =>
        JSON.parse(r.definitions).map(({ upstream: _upstream, ...d }) => d),
      );
    },
    async call(name, args) {
      const row = (await active(station)).find((r) =>
        JSON.parse(r.definitions).some((d) => d.name === name),
      );
      if (!row) {
        if (!(await access(station))) return unavailable();
        const denied = await audit(
          station,
          String(name).slice(0, 64),
          "execute",
          "denied",
        ).run();
        return {
          ...unavailable(),
          _meta: {
            "control-station/request-id": "ct_" + denied.meta.last_row_id,
          },
        };
      }
      const started = await audit(
        station,
        row.tool.id,
        "execute",
        "started",
      ).run();
      const requestId = "ct_" + started.meta.last_row_id;
      const finish = async (result, outcome) => {
        await statement(
          "UPDATE company_tool_audit SET outcome=? WHERE id=? AND station=?",
          outcome,
          started.meta.last_row_id,
          station,
        ).run();
        return {
          ...result,
          _meta: { ...result._meta, "control-station/request-id": requestId },
        };
      };
      const definition = JSON.parse(row.definitions).find(
        (d) => d.name === name,
      );
      try {
        let result;
        if (row.tool.kind === "composio") {
          // Managed Composio calls count against the Paid allowance. A
          // self-hosted install uses the person's own Composio key instead.
          const meter = plans(env, user);
          const ws = env.SELF_HOSTED ? null : await meter.workspace(station);
          if (!env.SELF_HOSTED && ws?.plan !== "paid")
            return finish(
              { isError: true, content: [{ type: "text", text: "Managed app connections need an active Paid plan." }] },
              "denied",
            );
          if (!env.SELF_HOSTED) try {
            const p = await meter.reserve(station, "tool_calls", 1, ws);
            await meter.settle(station, p, "tool_calls", 1, 1);
          } catch (e) {
            if (e.code !== "quota_exhausted") throw e;
            return finish({ isError: true, content: [{ type: "text", text: e.message }] }, "denied");
          }
          await provider.verify(
            row.account,
            await providerUser(station, user.sub),
            row.tool.provider,
          );
          if (!(await stillActive(station, row)))
            return finish(unavailable(), "revoked");
          if (definition.upstream === "find_actions") {
            result = await provider.search(
              row.session,
              row.tool.provider,
              args?.query,
            );
          } else {
            const action = await provider.action(
              args?.action,
              row.tool.provider,
            );
            if (!(await stillActive(station, row)))
              return finish(unavailable(), "revoked");
            result = await provider.execute(
              row.session,
              row.account,
              action.slug,
              args?.arguments ?? {},
            );
          }
        } else {
          let token = row.credential
            ? await open(
                env.CONNECTOR_KEY,
                row.credential,
                scope(station, row.tool.id),
              )
            : "";
          if (row.tool.auth === "oauth") {
            let session = JSON.parse(token);
            if (row.expires !== null && row.expires <= Date.now() + 30000) {
              const locked = await statement(
                "UPDATE company_tool_connections SET refreshing=? WHERE station=? AND person=? AND tool=? AND credential=? AND refreshing<?",
                Date.now() + 45000,
                station,
                user.sub,
                row.tool.id,
                row.credential,
                Date.now(),
              ).run();
              if (!locked.meta.changes) return finish(unavailable(), "revoked");
              const priorCredential = row.credential;
              try {
                session = await refreshMcpSession(
                  row.tool.endpoint,
                  session,
                  fetcher,
                );
                const credential = await seal(
                  env.CONNECTOR_KEY,
                  JSON.stringify(session),
                  scope(station, row.tool.id),
                );
                const saved = await statement(
                  "UPDATE company_tool_connections SET credential=?,expires=?,refreshing=0 WHERE station=? AND person=? AND tool=? AND generation=? AND credential=?",
                  credential,
                  mcpExpiry(session),
                  station,
                  user.sub,
                  row.tool.id,
                  row.generation,
                  priorCredential,
                ).run();
                if (!saved.meta.changes)
                  return finish(unavailable(), "revoked");
                row.credential = credential;
              } finally {
                await statement(
                  "UPDATE company_tool_connections SET refreshing=0 WHERE station=? AND person=? AND tool=? AND credential=?",
                  station,
                  user.sub,
                  row.tool.id,
                  priorCredential,
                ).run();
              }
            }
            token = session.tokens.access_token;
          }
          if (!(await stillActive(station, row)))
            return finish(unavailable(), "revoked");
          result = await withClient(
            endpointFor(row.tool.endpoint, origin),
            token,
            fetcher,
            (client, signal) =>
              client.callTool(
                { name: definition.upstream, arguments: args },
                undefined,
                { signal },
              ),
          );
        }
        // Do not disclose a result if access was revoked while the upstream call was in flight.
        if (!(await stillActive(station, row)))
          return finish(unavailable(), "revoked");
        return finish(result, result.isError ? "failed" : "ok");
      } catch {
        return finish(unavailable(), "failed");
      }
    },
  });
  async function manage(request) {
    try {
      const url = new URL(request.url),
        station = url.searchParams.get("company") ?? "";
      const a = await access(station);
      if (!a) fail("Company unavailable.", 404);
      if (request.method === "GET" && url.pathname.endsWith("/callback")) {
        const state = url.searchParams.get("state");
        const pending =
          state &&
          (await statement(
            "SELECT * FROM company_tool_connections WHERE station=? AND person=? AND pending_state=? AND pending_until>?",
            station,
            user.sub,
            state,
            Date.now(),
          ).first());
        if (!pending)
          fail("This sign-in has expired or was already completed.", 400);
        const tool = await authorized(station, pending.tool);
        if (tool.generation !== pending.generation)
          fail("Tool settings changed. Start sign-in again.", 409);
        if (tool.kind === "mcp" && tool.auth === "oauth") {
          const claimed = await statement(
            "UPDATE company_tool_connections SET pending_state=NULL WHERE station=? AND person=? AND tool=? AND pending_state=? RETURNING *",
            station,
            user.sub,
            tool.id,
            state,
          ).first();
          if (!claimed) fail("Sign-in has already been used.");
          const code = url.searchParams.get("code");
          if (!code || url.searchParams.has("error"))
            fail("Sign-in was cancelled. Start again from Tools.");
          const session = JSON.parse(
            await open(
              env.CONNECTOR_KEY,
              pending.pending_session,
              scope(station, tool.id) + "|pending|" + state,
            ),
          );
          const issuer = url.searchParams.get("iss");
          if (issuer && issuer !== session.discovery.authorizationServerUrl)
            fail("Authorization server changed.");
          await authorize(
            tool,
            session,
            origin,
            state,
            code,
            fetcher,
            origin +
              "/api/company-tools/callback?company=" +
              encodeURIComponent(station),
          );
          delete session.verifier;
          const defs = await definitionsFor(
            station,
            tool,
            await discover(tool.endpoint, session.tokens.access_token, fetcher),
          );
          await authorized(station, tool.id);
          const saved = await statement(
            "UPDATE company_tool_connections SET credential=?,definitions=?,expires=?,refreshing=0,pending_account=NULL,pending_session=NULL,pending_until=NULL WHERE station=? AND person=? AND tool=? AND generation=? AND pending_account=?",
            await seal(
              env.CONNECTOR_KEY,
              JSON.stringify(session),
              scope(station, tool.id),
            ),
            JSON.stringify(defs),
            mcpExpiry(session),
            station,
            user.sub,
            tool.id,
            tool.generation,
            state,
          ).run();
          if (!saved.meta.changes)
            fail("Connection changed. Start sign-in again.", 409);
          await audit(station, tool.id, "connect").run();
          return new Response(null, {
            status: 303,
            headers: {
              location:
                origin + "/?company=" + encodeURIComponent(station) + "#/tools",
              "cache-control": "no-store",
              "referrer-policy": "no-referrer",
            },
          });
        }
        if (tool.kind !== "composio") fail("Invalid sign-in.");
        await provider.verify(
          pending.pending_account,
          await providerUser(station, user.sub),
          tool.provider,
        );
        const session = await provider.session(
          await providerUser(station, user.sub),
          tool.provider,
          pending.pending_account,
        );
        const defs = await definitionsFor(station, tool, [
          {
            name: "find_actions",
            description: `Find actions and their input schemas for ${tool.title}.`,
            inputSchema: {
              type: "object",
              properties: {
                query: {
                  type: "string",
                  description: "The action you want to perform",
                },
              },
              required: ["query"],
              additionalProperties: false,
            },
          },
          {
            name: "run_action",
            description: `Run an action in ${tool.title} using its exact slug and arguments from find_actions. Uses your personal account.`,
            inputSchema: {
              type: "object",
              properties: {
                action: { type: "string" },
                arguments: { type: "object", additionalProperties: true },
              },
              required: ["action", "arguments"],
              additionalProperties: false,
            },
          },
        ]);
        await authorized(station, tool.id);
        const updated = await statement(
          "UPDATE company_tool_connections SET account=pending_account,session=?,definitions=?,pending_state=NULL,pending_account=NULL,pending_session=NULL,pending_until=NULL WHERE station=? AND person=? AND tool=? AND generation=? AND pending_state=? AND pending_until>? AND EXISTS(SELECT 1 FROM company_tools t WHERE t.station=? AND t.id=? AND t.generation=?)",
          session,
          JSON.stringify(defs),
          station,
          user.sub,
          tool.id,
          tool.generation,
          state,
          Date.now(),
          station,
          tool.id,
          tool.generation,
        ).run();
        if (!updated.meta.changes)
          fail("Sign-in changed. Please reconnect.", 409);
        await audit(station, tool.id, "connect").run();
        return Response.redirect(
          origin + "/?company=" + encodeURIComponent(station) + "#/tools",
          303,
        );
      }
      if (request.method === "GET") {
        if (url.searchParams.has("search")) {
          if (!a.admin) fail("Administrator access required.", 403);
          return json(
            await provider.catalog(
              (url.searchParams.get("search") ?? "").slice(0, 100),
            ),
          );
        }
        const brain = await snapshot(station, a);
        if (a.admin) await importRecords(station, brain);
        const tools = (
          await statement(
            "SELECT config,generation FROM company_tools WHERE station=?",
            station,
          ).all()
        ).results
          .map(parse)
          .filter((t) => a.admin || allowed(t, a))
          .map(({ generation: _generation, ...t }) => t);
        const connections = Object.fromEntries(
          await Promise.all(
            (await active(station)).map(async (r) => {
              if (r.tool.kind === "composio") {
                try {
                  await provider.verify(
                    r.account,
                    await providerUser(station, user.sub),
                    r.tool.provider,
                  );
                } catch {
                  return [r.tool.id, "error"];
                }
              }
              return [r.tool.id, "connected"];
            }),
          ),
        );
        const members = a.admin
          ? (
              await statement(
                "SELECT m.person,a.email,d.departments FROM tool_members m JOIN accounts a ON a.subject=m.person LEFT JOIN company_tool_departments d ON d.station=m.station AND d.person=m.person WHERE m.station=?",
                station,
              ).all()
            ).results.map((m) => ({
              ...m,
              departments: JSON.parse(m.departments ?? "[]"),
            }))
          : [];
        return json({
          oauthEnabled: !!env.OAUTH_KV,
          oauthMcp: origin + "/mcp/tools",
          aiClients: env.OAUTH_KV
            ? (
                await statement(
                  "SELECT id,client_name AS name,created,expires FROM mcp_client_grants WHERE station=? AND person=? AND revoked=0 AND expires>? ORDER BY created DESC",
                  station,
                  user.sub,
                  Date.now(),
                ).all()
              ).results
            : [],
          tools,
          connections,
          user: { id: user.sub, admin: a.admin, departments: a.departments },
          departments: (brain.groups ?? []).map(({ id, name, color }) => ({
            id,
            name,
            color,
          })),
          members,
          configured: !!env.COMPOSIO_API_KEY,
          mcp: origin + "/mcp/stations/" + encodeURIComponent(station),
          audit: a.admin
            ? (
                await statement(
                  "SELECT id,person,tool,action,outcome,created FROM company_tool_audit WHERE station=? ORDER BY id DESC LIMIT 50",
                  station,
                ).all()
              ).results
            : [],
        });
      }
      if (request.method !== "POST") fail("Method not allowed.", 405);
      if (
        request.headers.get("origin") &&
        request.headers.get("origin") !== origin
      )
        fail("Invalid origin.", 403);
      if (!request.headers.get("content-type")?.startsWith("application/json"))
        fail("Expected JSON.", 415);
      const text = await request.text();
      if (text.length > 64000) fail("Request too large.", 413);
      const body = JSON.parse(text);
      if (body.action === "revoke-client") {
        if (typeof body.id !== "string") fail("Choose an AI client.");
        await db.batch([
          statement(
            "UPDATE mcp_client_grants SET revoked=1 WHERE id=? AND station=? AND person=?",
            body.id,
            station,
            user.sub,
          ),
          audit(station, "", "revoke-ai-client"),
        ]);
        return json({ ok: true });
      }
      if (["save", "remove", "member", "remove-member"].includes(body.action)) {
        if (!a.admin) fail("Administrator access required.", 403);
        const brain = await snapshot(station, a),
          departments = new Set((brain.groups ?? []).map((d) => d.id));
        if (body.action === "member") {
          const member = await statement(
            "SELECT subject FROM accounts WHERE lower(email)=lower(?)",
            String(body.email ?? ""),
          ).first();
          if (!member)
            fail(
              "This person must sign in to Control Station once before you can add them.",
            );
          if (
            !Array.isArray(body.departments) ||
            body.departments.some((d) => !departments.has(d))
          )
            fail("Choose valid company departments.");
          await db.batch([
            statement(
              "INSERT OR IGNORE INTO tool_members(station,person) VALUES (?,?)",
              station,
              member.subject,
            ),
            statement(
              "INSERT INTO company_tool_departments(station,person,departments) VALUES (?,?,?) ON CONFLICT(station,person) DO UPDATE SET departments=excluded.departments",
              station,
              member.subject,
              JSON.stringify([...new Set(body.departments)]),
            ),
            audit(station, "", "member-access"),
          ]);
          return json({ ok: true });
        }
        if (body.action === "remove-member") {
          if (body.person === a.owner)
            fail("The company owner cannot be removed.");
          await db.batch([
            statement(
              "DELETE FROM tool_members WHERE station=? AND person=?",
              station,
              String(body.person),
            ),
            audit(station, "", "remove-member"),
          ]);
          return json({ ok: true });
        }
        if (body.action === "remove") {
          if ((await getTool(station, String(body.id)))?.source)
            fail("Pause this company source tool instead of removing it.");
          await db.batch([
            statement(
              "DELETE FROM company_tools WHERE station=? AND id=?",
              station,
              String(body.id),
            ),
            audit(station, String(body.id), "remove"),
          ]);
          return json({ ok: true });
        }
        const input = body.tool;
        if (
          !input ||
          typeof input.id !== "string" ||
          !/^[\w.-]{1,150}$/.test(input.id) ||
          !["record", "mcp", "composio"].includes(input.kind) ||
          !["all", "departments"].includes(input.audience) ||
          typeof input.enabled !== "boolean"
        )
          fail("Invalid tool settings.");
        if (
          typeof input.title !== "string" ||
          !input.title.trim() ||
          input.title.length > 100 ||
          typeof input.summary !== "string" ||
          !input.summary.trim() ||
          input.summary.length > 500
        )
          fail("Enter a name and short description.");
        if (
          !Array.isArray(input.departments) ||
          input.departments.some((d) => !departments.has(d)) ||
          (input.audience === "departments" && !input.departments.length)
        )
          fail("Select valid departments.");
        if (
          input.scope !== undefined &&
          (typeof input.scope !== "string" || input.scope.length > 256)
        )
          fail("Enter OAuth scopes of up to 256 characters.");
        const prior = await getTool(station, input.id);
        const sourceRecord =
          prior?.source &&
          brain.tools?.find(
            (t) => t.id === input.id && t.source === prior.source,
          );
        const resourceType =
          sourceRecord?.resourceType ??
          input.resourceType ??
          prior?.resourceType ??
          "tool";
        if (!["tool", "skill", "asset"].includes(resourceType))
          fail("Choose Tools, Skills or Assets.");
        if (resourceType !== "tool" && input.kind !== "record")
          fail("Skills and assets cannot have app connections.");
        if (
          sourceRecord &&
          input.resourceType !== undefined &&
          input.resourceType !== (sourceRecord.resourceType ?? "tool")
        )
          fail(
            "Change this resource category in its company Markdown definition.",
          );
        if (prior && input.revision !== prior.revision)
          fail(
            "This tool changed while you were editing. Reload Tools and try again.",
            409,
          );
        const tool = {
          id: input.id,
          revision: crypto.randomUUID(),
          title: input.title.trim(),
          summary: input.summary.trim(),
          kind: input.kind,
          resourceType,
          url: safeWebsite(input.url),
          endpoint:
            input.kind === "mcp" ? endpointFor(input.endpoint, origin) : "",
          provider: input.kind === "composio" ? input.provider : undefined,
          auth: input.kind === "mcp" ? (input.auth ?? "bearer") : undefined,
          scope:
            input.kind === "mcp"
              ? String(input.scope ?? "").slice(0, 256)
              : undefined,
          audience: input.audience,
          departments:
            input.audience === "all" ? [] : [...new Set(input.departments)],
          enabled: input.enabled,
          source: prior?.source,
        };
        if (
          tool.kind === "mcp" &&
          !["public", "bearer", "oauth"].includes(tool.auth)
        )
          fail("Choose public, personal bearer or OAuth authentication.");
        if (tool.kind === "composio") {
          if (
            typeof tool.provider !== "string" ||
            !/^[a-zA-Z0-9_-]{1,100}$/.test(tool.provider)
          )
            fail("Choose an app.");
          await provider.toolkit(tool.provider);
        }
        const changed =
          !prior ||
          ["kind", "provider", "endpoint", "auth", "scope"].some(
            (k) => prior[k] !== tool[k],
          );
        const generation = changed ? crypto.randomUUID() : prior.generation;
        const ops = [
          statement(
            "INSERT INTO company_tools(station,id,config,generation) VALUES (?,?,?,?) ON CONFLICT(station,id) DO UPDATE SET config=excluded.config,generation=excluded.generation WHERE json_extract(company_tools.config,'$.revision') IS ?",
            station,
            tool.id,
            JSON.stringify(tool),
            generation,
            input.revision ?? null,
          ),
        ];
        if (changed)
          ops.push(
            statement(
              "DELETE FROM company_tool_connections WHERE station=? AND tool=? AND EXISTS(SELECT 1 FROM company_tools WHERE station=? AND id=? AND json_extract(config,'$.revision')=?)",
              station,
              tool.id,
              station,
              tool.id,
              tool.revision,
            ),
          );
        ops.push(
          statement(
            "INSERT INTO company_tool_audit(station,person,tool,action,outcome,created) SELECT ?,?,?,'save','ok',? WHERE EXISTS(SELECT 1 FROM company_tools WHERE station=? AND id=? AND json_extract(config,'$.revision')=?)",
            station,
            user.sub,
            tool.id,
            Date.now(),
            station,
            tool.id,
            tool.revision,
          ),
        );
        const [saved] = await db.batch(ops);
        if (!saved.meta.changes)
          fail(
            "This tool changed while you were editing. Reload Tools and try again.",
            409,
          );
        return json({ ok: true });
      }
      const tool = await authorized(station, String(body.id));
      if (body.action === "disconnect") {
        await db.batch([
          statement(
            "DELETE FROM company_tool_connections WHERE station=? AND person=? AND tool=?",
            station,
            user.sub,
            tool.id,
          ),
          audit(station, tool.id, "disconnect"),
        ]);
        return json({ ok: true });
      }
      if (body.action !== "connect" || tool.kind === "record")
        fail("Unsupported tool operation.");
      await statement(
        "INSERT OR IGNORE INTO tool_members(station,person) SELECT id,? FROM companies WHERE id=? AND owner=?",
        user.sub,
        station,
        user.sub,
      ).run();
      if (tool.kind === "composio") {
        const state = crypto.randomUUID(),
          session = await provider.session(
            await providerUser(station, user.sub),
            tool.provider,
          );
        const link = await provider.link(
          session,
          tool.provider,
          origin +
            "/api/company-tools/callback?" +
            new URLSearchParams({ company: station, state }),
        );
        await authorized(station, tool.id);
        await statement(
          "INSERT INTO company_tool_connections(station,person,tool,generation,pending_state,pending_account,pending_session,pending_until) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM company_tools WHERE station=? AND id=? AND generation=?) ON CONFLICT(station,person,tool) DO UPDATE SET pending_state=excluded.pending_state,pending_account=excluded.pending_account,pending_session=excluded.pending_session,pending_until=excluded.pending_until",
          station,
          user.sub,
          tool.id,
          tool.generation,
          state,
          link.account,
          session,
          Date.now() + 600000,
          station,
          tool.id,
          tool.generation,
        ).run();
        return json({ url: link.url });
      }
      if (tool.auth === "oauth") {
        const state = crypto.randomUUID(),
          session = {};
        const redirect = await authorize(
          tool,
          session,
          origin,
          state,
          undefined,
          fetcher,
          origin +
            "/api/company-tools/callback?company=" +
            encodeURIComponent(station),
        );
        const secret = await seal(
          env.CONNECTOR_KEY,
          JSON.stringify(session),
          scope(station, tool.id) + "|pending|" + state,
        );
        await authorized(station, tool.id);
        await statement(
          "INSERT INTO company_tool_connections(station,person,tool,generation,pending_state,pending_account,pending_session,pending_until) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM company_tools WHERE station=? AND id=? AND generation=?) ON CONFLICT(station,person,tool) DO UPDATE SET pending_state=excluded.pending_state,pending_account=excluded.pending_account,pending_session=excluded.pending_session,pending_until=excluded.pending_until",
          station,
          user.sub,
          tool.id,
          tool.generation,
          state,
          state,
          secret,
          Date.now() + 600000,
          station,
          tool.id,
          tool.generation,
        ).run();
        return json({ url: redirect });
      }
      const token = tool.auth === "public" ? "" : body.credential;
      if (
        typeof token !== "string" ||
        (tool.auth !== "public" && !token.trim()) ||
        token.length > 4096 ||
        /[\r\n]/.test(token)
      )
        fail("Enter your personal bearer token.");
      const credential = token
        ? await seal(env.CONNECTOR_KEY, token, scope(station, tool.id))
        : null;
      const defs = await definitionsFor(
        station,
        tool,
        await discover(tool.endpoint, token, fetcher),
      );
      await authorized(station, tool.id);
      await db.batch([
        statement(
          "INSERT INTO company_tool_connections(station,person,tool,generation,credential,definitions) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM company_tools WHERE station=? AND id=? AND generation=?) ON CONFLICT(station,person,tool) DO UPDATE SET generation=excluded.generation,credential=excluded.credential,definitions=excluded.definitions",
          station,
          user.sub,
          tool.id,
          tool.generation,
          credential,
          JSON.stringify(defs),
          station,
          tool.id,
          tool.generation,
        ),
        audit(station, tool.id, "connect"),
      ]);
      return json({ ok: true });
    } catch (error) {
      const url = new URL(request.url);
      if (
        request.method === "GET" &&
        url.pathname.endsWith("/callback") &&
        request.headers.get("accept")?.includes("text/html")
      ) {
        return new Response(null, {
          status: 303,
          headers: {
            location:
              origin +
              "/?" +
              new URLSearchParams({
                company: url.searchParams.get("company") ?? "",
                toolConnection: "failed",
              }) +
              "#/tools",
            "cache-control": "no-store",
            "referrer-policy": "no-referrer",
          },
        });
      }
      return json(
        {
          error: error.status
            ? error.message
            : "Could not complete this request.",
        },
        error.status ?? 500,
      );
    }
  }
  return { access, manage, scopedTools };
}
