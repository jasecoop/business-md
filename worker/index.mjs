import { handlePlans } from "./plans.mjs";
import { companyTools } from "./company-tools.mjs";
import { businessMapper } from "./business-mapper.mjs";
import { searchRegistry } from "./registry.mjs";
import { emptyStation } from "./empty-station.mjs";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { connectedTools } from "./connectors.mjs";
import { teamTools } from "./team-tools.mjs";
import { serveMcp } from "./mcp.mjs";
import {
  adminOf,
  members,
  PENDING_PREFIX,
  provisionStatements,
} from "./accounts.mjs";

const keys = new Map();
const json = (body, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });
export async function identity(request, env, makeKeys = createRemoteJWKSet) {
  const issuer = env.ACCESS_ISSUER,
    audience = env.ACCESS_AUD;
  if (
    !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer) ||
    !audience
  )
    throw new Error("Access configuration missing");
  if (!keys.has(issuer))
    keys.set(issuer, makeKeys(new URL(issuer + "/cdn-cgi/access/certs")));
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  const { payload } = await jwtVerify(token, keys.get(issuer), {
    issuer,
    audience,
    algorithms: ["RS256"],
    requiredClaims: ["exp", "sub", "email"],
  });
  if (
    typeof payload.sub !== "string" ||
    typeof payload.email !== "string" ||
    payload.sub.startsWith(PENDING_PREFIX)
  )
    throw new Error("Invalid identity");
  return payload;
}
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
// Local `wrangler dev` only: sign in as DEV_ACCOUNT_EMAIL without Access.
export function devIdentity(request, env) {
  const host = new URL(request.url).hostname;
  if (!env.DEV_ACCOUNT_EMAIL || !["localhost", "127.0.0.1"].includes(host))
    return null;
  return { sub: "dev:" + env.DEV_ACCOUNT_EMAIL, email: env.DEV_ACCOUNT_EMAIL };
}
// Companies the subject administers: its own and those granting it admin.
export function accountStore(db, owner) {
  return {
    async list() {
      return (
        await db
          .prepare(
            `SELECT c.id,c.name,c.revision,'admin' AS role,c.owner=? AS owned FROM companies c WHERE ${adminOf()} ORDER BY c.name,c.id`,
          )
          .bind(owner, owner, owner)
          .all()
      ).results;
    },
    async get(id) {
      const row = await db
        .prepare(
          `SELECT c.name,c.snapshot FROM companies c WHERE c.id=? AND ${adminOf()}`,
        )
        .bind(id, owner, owner)
        .first();
      if (!row) throw new HttpError(404, "Company not found");
      if (!row.snapshot) return emptyStation(id, row.name);
      const bytes = new Uint8Array(row.snapshot);
      const stream = new Blob([bytes])
        .stream()
        .pipeThrough(new DecompressionStream("gzip"));
      return { ...(await new Response(stream).json()), company: id };
    },
  };
}
export async function route(request, env, user, fetcher = fetch) {
  const url = new URL(request.url),
    path = url.pathname,
    db = env.DB;
  if (
    !["HEAD", "GET"].includes(request.method) &&
    request.headers.has("origin") &&
    request.headers.get("origin") !== url.origin
  )
    return json({ error: "Invalid origin" }, 403);
  const store = accountStore(db, user.sub);
  const mapper = businessMapper(env, user.sub, store);
  if (path === "/api/business-mapper") return mapper.manage(request);
  const provision = () => provisionStatements(db, user)[0];
  const signIn = () => db.batch(provisionStatements(db, user));
  if (path === "/api/members") return members(db, user).manage(request);
  if (path === "/api/plan" || path === "/api/decisions")
    return handlePlans(request, env, user);
  if (path === "/api/company-tools" || path === "/api/company-tools/callback")
    return companyTools(env, user, url.origin, fetcher).manage(request);
  if (path === "/api/tool-registry") return searchRegistry(request);
  if (path === "/api/team-tools" || path === "/api/team-tools/callback")
    return teamTools(env, user, url.origin).manage(request);
  if (path.startsWith("/mcp/stations/")) {
    const station = path.slice("/mcp/stations/".length);
    const team = teamTools(env, user, url.origin);
    const access = await team.access(station);
    if (!access) return json({ error: "Station unavailable." }, 404);
    const scopedStore =
      access.admin && !user.toolsOnly
        ? {
            list: async () => [{ id: station, name: access.name }],
            get: (id) => {
              if (id !== station) throw new HttpError(404, "Company not found");
              return store.get(id);
            },
          }
        : null;
    return serveMcp(
      request,
      scopedStore,
      {
        definitions: async () => [
          ...(await team.scopedTools(station).definitions()),
          ...(await companyTools(env, user, url.origin, fetcher)
            .scopedTools(station)
            .definitions()),
        ],
        call: (name, args) =>
          name.startsWith("ext_ct_")
            ? companyTools(env, user, url.origin, fetcher)
                .scopedTools(station)
                .call(name, args)
            : team.scopedTools(station).call(name, args),
      },
      station,
      access.admin && !user.toolsOnly ? mapper : null,
    );
  }
  if (path === "/mcp")
    return serveMcp(
      request,
      store,
      connectedTools(env, user.sub, provision),
      undefined,
      mapper,
    );
  if (path === "/api/connectors" || path.startsWith("/api/connectors/"))
    return connectedTools(env, user.sub, provision).manage(request);
  if (path === "/api/account" && request.method === "GET") {
    await signIn();
    return json(
      await db
        .prepare(
          "SELECT email,display_name AS displayName FROM accounts WHERE subject=?",
        )
        .bind(user.sub)
        .first(),
    );
  }
  if (path === "/api/account" && request.method === "PUT") {
    if (
      request.headers.get("content-type")?.split(";")[0].trim() !==
      "application/json"
    )
      return json({ error: "Expected JSON" }, 415);
    const displayName = (await request.json())?.displayName;
    if (typeof displayName !== "string" || displayName.trim().length > 100)
      return json(
        { error: "Enter a display name of up to 100 characters" },
        400,
      );
    await db.batch([
      provision(),
      db
        .prepare("UPDATE accounts SET display_name=? WHERE subject=?")
        .bind(displayName.trim(), user.sub),
    ]);
    return json({ email: user.email, displayName: displayName.trim() });
  }
  if (path === "/api/companies" && request.method === "GET") {
    await signIn();
    const owned = (await store.list()).map((c) => ({
      ...c,
      owned: Boolean(c.owned),
    }));
    const shared = (
      await db
        .prepare(
          `SELECT c.id,c.name,c.revision FROM companies c JOIN tool_members m ON m.station=c.id WHERE m.person=? AND NOT ${adminOf()} ORDER BY c.name`,
        )
        .bind(user.sub, user.sub, user.sub)
        .all()
    ).results;
    return json([
      ...owned,
      ...shared.map((c) => ({ ...c, role: "member", access: "tools" })),
    ]);
  }
  if (path === "/api/companies" && request.method === "POST") {
    if (!request.headers.get("content-type")?.startsWith("application/json"))
      return json({ error: "Expected JSON" }, 415);
    const { name } = await request.json();
    if (typeof name !== "string" || !name.trim() || name.trim().length > 120)
      return json(
        { error: "Enter a company name of up to 120 characters" },
        400,
      );
    const id = crypto.randomUUID();
    await db.batch([
      provision(),
      db
        .prepare("INSERT INTO companies(id,owner,name) VALUES (?,?,?)")
        .bind(id, user.sub, name.trim()),
      db
        .prepare(
          "INSERT INTO tool_members(station,person,role) VALUES (?,?,'admin')",
        )
        .bind(id, user.sub),
    ]);
    return json({ id, name: name.trim() }, 201);
  }
  if (path === "/api/documents" && request.method === "GET") {
    const station = await store.get(url.searchParams.get("company") ?? "");
    const documents = station.documents.concat(station.extraMarkdown ?? []);
    if (!url.searchParams.has("path"))
      return json(documents.map((doc) => doc.source).sort());
    const document = documents.find(
      (doc) => doc.source === url.searchParams.get("path"),
    );
    if (!document) throw new HttpError(404, "Document not found");
    return json({ path: document.source, markdown: document.raw });
  }
  if (path === "/api/brain/snapshot" && request.method === "GET") {
    const id = url.searchParams.get("company") ?? "";
    const a = await teamTools(env, user, url.origin).access(id);
    if (!a) return json({ error: "Company not found" }, 404);
    if (!a.admin)
      return json({ ...emptyStation(id, a.name), agents: [], access: "tools" });
    const station = await store.get(id);
    delete station.extraMarkdown;
    return json(station);
  }
  if (path === "/api/sync" && request.method === "PUT") {
    const id = url.searchParams.get("company"),
      prior = request.headers.get("if-match");
    if (!prior) return json({ error: "Supply current revision" }, 428);
    const text = await request.text();
    if (new TextEncoder().encode(text).length > 8000000)
      return json({ error: "Company snapshot exceeds 8 MB" }, 413);
    const snapshot = JSON.parse(text);
    if (
      !Array.isArray(snapshot?.documents) ||
      !snapshot.documents.every(
        (d) => typeof d?.source === "string" && typeof d.raw === "string",
      ) ||
      (snapshot.extraMarkdown !== undefined &&
        (!Array.isArray(snapshot.extraMarkdown) ||
          !snapshot.extraMarkdown.every(
            (d) => typeof d?.source === "string" && typeof d.raw === "string",
          ))) ||
      !Array.isArray(snapshot.objects) ||
      !snapshot.agent
    )
      return json({ error: "Expected a compiled company snapshot" }, 400);
    if (typeof snapshot.agent.company !== "string" || !snapshot.agent.company)
      return json({ error: "Missing local company identity" }, 400);
    const authored = (
      await db
        .prepare(
          `SELECT f.path,f.raw FROM mapper_files f JOIN companies c ON c.id=f.station WHERE f.station=? AND ${adminOf()}`,
        )
        .bind(id, user.sub, user.sub)
        .all()
    ).results;
    const incoming = new Map(
      snapshot.documents
        .concat(snapshot.extraMarkdown ?? [])
        .map((d) => [d.source, d.raw]),
    );
    if (
      authored.some(
        (f) => f.path.endsWith(".md") && incoming.get(f.path) !== f.raw,
      )
    )
      return json(
        {
          error:
            "This station has published Business Mapper files. Download and merge them into the local workspace, then sync that exact Markdown before making further local edits.",
        },
        409,
      );
    const revision = Array.from(
      new Uint8Array(
        await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)),
      ),
      (b) => b.toString(16).padStart(2, "0"),
    ).join("");
    const packed = await new Response(
      new Blob([text]).stream().pipeThrough(new CompressionStream("gzip")),
    ).arrayBuffer();
    if (packed.byteLength > 1800000)
      return json({ error: "Compressed snapshot exceeds 1.8 MB" }, 413);
    const updateStatement = db
      .prepare(
        `UPDATE companies AS c SET snapshot=?,revision=?,source=? WHERE c.id=? AND ${adminOf()} AND c.revision=? AND (c.source IS NULL OR c.source=?)`,
      )
      .bind(
        packed,
        revision,
        snapshot.agent.company,
        id,
        user.sub,
        user.sub,
        prior,
        snapshot.agent.company,
      );
    const [update] = await db.batch([
      updateStatement,
      db
        .prepare(
          `DELETE FROM mapper_files WHERE station=? AND EXISTS(SELECT 1 FROM companies c WHERE c.id=? AND ${adminOf()} AND c.revision=?)`,
        )
        .bind(id, id, user.sub, user.sub, revision),
    ]);
    if (!update.meta.changes)
      return json({ error: "Company unavailable or revision changed" }, 409);
    return json({ revision });
  }
  if (path.startsWith("/api/"))
    return json({ error: "Unsupported hosted operation" }, 404);
  if (path === "/" && !url.searchParams.has("company"))
    return Response.redirect(new URL("/stations.html", url), 302);
  return env.ASSETS.fetch(request);
}
export default {
  async fetch(request, env, ctx) {
    const path = new URL(request.url).pathname;
    if (
      path === "/mcp/tools" ||
      path.startsWith("/oauth/") ||
      path.startsWith("/.well-known/oauth-")
    ) {
      if (!env.OAUTH_KV)
        return json(
          { error: "Remote MCP client sign-in is not configured." },
          503,
        );
      const { mcpOAuth } = await import("./mcp-oauth.mjs");
      return mcpOAuth(new URL(request.url).origin).fetch(request, env, ctx);
    }
    let user = devIdentity(request, env);
    try {
      user ??= await identity(request, env);
    } catch {
      return json({ error: "Cloudflare Access sign-in required" }, 401);
    }
    try {
      return await route(request, env, user);
    } catch (e) {
      return json(
        {
          error:
            e instanceof HttpError || e.expose
              ? e.message
              : e instanceof SyntaxError
                ? "Invalid JSON"
                : "Request failed",
        },
        e.status ?? (e instanceof SyntaxError ? 400 : 500),
      );
    }
  },
};
