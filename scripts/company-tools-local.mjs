// Local adapter only. Production continues to verify signed Cloudflare identities.
import {
  readFileSync,
  existsSync,
  appendFileSync,
  readdirSync,
  mkdirSync,
  writeFileSync,
  lstatSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { Miniflare } from "miniflare";
import { companyRoot, listCompanies } from "./companies.mjs";
import { readBrain } from "./compile-brain.mjs";
import { localPlan } from "./local-plan.mjs";
const app = resolve(import.meta.dirname, "..");
let runtime;
export function validLocalToolsRequest(req) {
  const host = req.headers.host ?? "";
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) return false;
  if (req.headers.origin && req.headers.origin !== `http://${host}`)
    return false;
  if (req.headers["sec-fetch-site"] === "cross-site") {
    // OAuth returns are cross-site top-level GET navigations. Only the callback
    // may pass: its handler validates the expiring, user-bound pending state and
    // verifies the saved provider account before activating the connection.
    const callbackNavigation =
      req.method === "GET" &&
      new URL(req.url ?? "/", `http://${host}`).pathname ===
        "/api/company-tools/callback" &&
      req.headers["sec-fetch-mode"] === "navigate" &&
      req.headers["sec-fetch-dest"] === "document";
    if (!callbackNavigation) return false;
  }
  return true;
}
export function localToolsToken(root = app) {
  const dir = join(root, ".local-tools"),
    file = join(dir, "mcp-token");
  for (const p of [dir, file])
    if (existsSync(p) && lstatSync(p).isSymbolicLink())
      throw Error("Local tools paths must not be symlinks.");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!existsSync(file))
    writeFileSync(file, randomBytes(32).toString("hex"), {
      mode: 0o600,
      flag: "wx",
    });
  return readFileSync(file, "utf8").trim();
}
export async function createLocalToolsRuntime({
  root = app,
  persist = join(root, ".wrangler/company-tools-review"),
  fetcher = fetch,
  companies = { list: listCompanies, root: companyRoot },
  composioKey = () => localPlan.key("composio"),
} = {}) {
  if (existsSync(join(root, ".dev.vars")))
    process.loadEnvFile(join(root, ".dev.vars"));
  if (!process.env.CONNECTOR_KEY) {
    const key = randomBytes(32).toString("base64");
    appendFileSync(join(root, ".dev.vars"), "\nCONNECTOR_KEY=" + key + "\n", {
      mode: 0o600,
    });
    process.env.CONNECTOR_KEY = key;
  }
  const token = localToolsToken(root);
  const workerUrl = new URL("../worker/index.mjs", import.meta.url).href;
  const { route } = await import(workerUrl);
  const mf = new Miniflare({
    modules: true,
    script: "export default {fetch(){return new Response()}}",
    d1Databases: ["DB"],
    d1Persist: persist,
    compatibilityDate: "2025-10-01",
  });
  try {
    const DB = await mf.getD1Database("DB");
    await DB.exec(
      "CREATE TABLE IF NOT EXISTS review_migrations (name TEXT PRIMARY KEY)",
    );
    for (const name of readdirSync(join(app, "migrations"))
      .filter((n) => n.endsWith(".sql"))
      .sort()) {
      if (
        await DB.prepare("SELECT name FROM review_migrations WHERE name=?")
          .bind(name)
          .first()
      )
        continue;
      await DB.exec(
        readFileSync(join(app, "migrations", name), "utf8")
          .replace(/--[^\n]*/g, "")
          .replaceAll("\n", " "),
      );
      await DB.prepare("INSERT INTO review_migrations(name) VALUES (?)")
        .bind(name)
        .run();
    }
    let account = await DB.prepare(
      "SELECT subject,email FROM accounts WHERE display_name='Local tools review'",
    ).first();
    if (!account) {
      account = {
        subject: "local_" + randomUUID(),
        email: "local-admin@control-station.invalid",
      };
      await DB.prepare(
        "INSERT INTO accounts(subject,email,display_name) VALUES (?,?,'Local tools review')",
      )
        .bind(account.subject, account.email)
        .run();
    }
    const env = {
      DB,
      SELF_HOSTED: true,
      // Free plan: the user's own Composio key from Settings → Plan & keys,
      // falling back to a developer key in .dev.vars.
      get COMPOSIO_API_KEY() {
        return composioKey() ?? process.env.COMPOSIO_API_KEY;
      },
      CONNECTOR_KEY: process.env.CONNECTOR_KEY,
      ASSETS: { fetch: () => new Response("Not found", { status: 404 }) },
    };
    const revisions = new Map(),
      syncing = new Map();
    async function sync(company) {
      const selected = companies.list().find((c) => c.id === company);
      if (!selected)
        throw Object.assign(Error("Choose a registered company."), {
          status: 400,
        });
      if (syncing.has(company)) return syncing.get(company);
      const pending = (async () => {
        const snapshot = readBrain(companies.root(company));
        if (revisions.get(company) === snapshot.revision) return;
        snapshot.company = company;
        const packed = await new Response(
          new Blob([JSON.stringify(snapshot)])
            .stream()
            .pipeThrough(new CompressionStream("gzip")),
        ).arrayBuffer();
        await DB.prepare(
          "INSERT INTO companies(id,name,owner,snapshot,revision) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,snapshot=excluded.snapshot,revision=excluded.revision",
        )
          .bind(
            company,
            selected.name,
            account.subject,
            packed,
            snapshot.revision,
          )
          .run();
        await DB.prepare(
          "INSERT OR IGNORE INTO tool_members(station,person) VALUES (?,?)",
        )
          .bind(company, account.subject)
          .run();
        await DB.prepare(
          "INSERT OR IGNORE INTO company_tool_departments(station,person,departments) VALUES (?,?,?)",
        )
          .bind(
            company,
            account.subject,
            JSON.stringify(snapshot.groups.map((g) => g.id)),
          )
          .run();
        revisions.set(company, snapshot.revision);
      })();
      syncing.set(company, pending);
      try {
        await pending;
      } finally {
        syncing.delete(company);
      }
    }
    return {
      dispose: () => mf.dispose(),
      async fetch(request) {
        const url = new URL(request.url),
          mcp = url.pathname.startsWith("/mcp/stations/"),
          company = mcp
            ? decodeURIComponent(url.pathname.slice("/mcp/stations/".length))
            : url.searchParams.get("company");
        if (mcp) {
          const supplied = request.headers.get("authorization") ?? "",
            expected = "Bearer " + token;
          if (
            Buffer.byteLength(supplied) !== Buffer.byteLength(expected) ||
            !timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))
          )
            return Response.json(
              { error: "Local MCP authorization required." },
              { status: 401 },
            );
        }
        await sync(company);
        let response = await route(
          request,
          env,
          {
            sub: account.subject,
            email: account.email,
            ...(mcp ? { toolsOnly: true } : {}),
          },
          fetcher,
        );
        if (
          !mcp &&
          request.method === "GET" &&
          url.pathname === "/api/company-tools" &&
          !url.searchParams.has("search") &&
          response.ok
        ) {
          response = Response.json(
            {
              ...(await response.json()),
              development: true,
              localMcpConfig: {
                mcpServers: {
                  ["control-station-tools-" + company]: {
                    command: process.execPath,
                    args: [
                      join(app, "scripts/company-tools-stdio.mjs"),
                      url.origin,
                      company,
                    ],
                  },
                },
              },
            },
            { headers: { "cache-control": "no-store" } },
          );
        }
        return response;
      },
    };
  } catch (e) {
    await mf.dispose();
    throw e;
  }
}
export async function disposeLocalTools() {
  if (runtime) {
    const current = runtime;
    runtime = undefined;
    await (await current).dispose();
  }
}
export async function companyToolsMiddleware(req, res, next) {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (
    !["/api/company-tools", "/api/company-tools/callback"].includes(
      url.pathname,
    ) &&
    !url.pathname.startsWith("/mcp/stations/")
  )
    return next();
  const send = (status, data) => {
    res.writeHead(status, {
      "content-type": "application/json",
      "cache-control": "no-store",
    });
    res.end(JSON.stringify(data));
  };
  if (!validLocalToolsRequest(req))
    return send(403, { error: "Local same-origin tools access only." });
  const mcp = url.pathname.startsWith("/mcp/stations/");
  if (
    !mcp &&
    req.method !== "GET" &&
    (req.headers.origin !== "http://" + req.headers.host ||
      !req.headers["content-type"]?.startsWith("application/json"))
  )
    return send(403, { error: "Same-origin JSON required." });
  try {
    const chunks = [];
    let bytes = 0;
    for await (const chunk of req) {
      bytes += chunk.length;
      if (bytes > 1_000_000) return send(413, { error: "Request too large." });
      chunks.push(chunk);
    }
    const request = new Request("http://" + req.headers.host + req.url, {
      method: req.method,
      headers: req.headers,
      body: ["GET", "HEAD"].includes(req.method)
        ? undefined
        : Buffer.concat(chunks),
    });
    if (!runtime)
      runtime = createLocalToolsRuntime().catch((e) => {
        runtime = undefined;
        throw e;
      });
    const response = await (await runtime).fetch(request);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (e) {
    send(e.status ?? 503, {
      error: e.status
        ? e.message
        : "Local Tools service could not start or complete the request. Retry after checking the server.",
    });
  }
}
