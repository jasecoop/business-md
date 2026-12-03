// Self-hosted Free: the user's own provider keys live in the private local
// store (never company Markdown, exports or the browser bundle). This module
// reports which features those keys unlock and runs Jev decisions locally
// with the user's TypeSafe key.
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { userInfo } from "node:os";
import {
  DecisionError,
  runDecision,
  typesafeProvider,
} from "../shared/decisions.mjs";

export const PROVIDERS = {
  typesafe: {
    label: "TypeSafe (Jev)",
    setupUrl: "https://console.typesafe.ai/home",
    pattern: /^[\x21-\x7e]{16,512}$/,
  },
  composio: {
    label: "Composio",
    setupUrl: "https://platform.composio.dev",
    pattern: /^[\x21-\x7e]{16,512}$/,
  },
};
// Features and the key each one needs on the Free plan. Invitations are a
// Paid-only feature on every deployment.
export const FEATURE_KEYS = {
  activity: "typesafe",
  memory: "typesafe",
  tools: "composio",
};

export function createLocalPlan({
  privateRoot = resolve(import.meta.dirname, "../.local-memory"),
  owner = String(userInfo().uid),
  fetcher = fetch,
  model = process.env.JEV_MODEL || "jev-1.14.0",
} = {}) {
  const file = join(
    privateRoot,
    "users",
    owner.replace(/[^A-Za-z0-9_-]/g, "_"),
    "settings",
    "provider-keys.json",
  );
  function read() {
    if (!existsSync(file)) return {};
    if (lstatSync(file).isSymbolicLink())
      throw new DecisionError("Private settings must not be a symlink.", "invalid_store", 500);
    try {
      const data = JSON.parse(readFileSync(file, "utf8"));
      return data && typeof data === "object" ? data : {};
    } catch {
      return {};
    }
  }
  function write(data) {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    const temp = `${file}.${randomUUID()}.tmp`;
    writeFileSync(temp, JSON.stringify(data), { mode: 0o600, flag: "wx" });
    renameSync(temp, file);
  }
  const key = (provider) => {
    const value = read()[provider]?.key;
    return typeof value === "string" && value ? value : null;
  };
  function capabilities() {
    const stored = read();
    const keys = Object.fromEntries(
      Object.entries(PROVIDERS).map(([id, p]) => [
        id,
        {
          label: p.label,
          setupUrl: p.setupUrl,
          configured: !!stored[id]?.key,
          // Only the last four characters are ever returned to the browser.
          hint: stored[id]?.key ? `…${stored[id].key.slice(-4)}` : null,
          checkedAt: stored[id]?.checkedAt ?? null,
        },
      ]),
    );
    return {
      edition: "self-hosted",
      plan: "free",
      keys,
      features: {
        ...Object.fromEntries(
          Object.entries(FEATURE_KEYS).map(([feature, provider]) => [
            feature,
            keys[provider].configured
              ? { state: "enabled" }
              : { state: "needs_key", provider },
          ]),
        ),
        invites: { state: "upgrade_required" },
      },
    };
  }
  const provider = () => typesafeProvider({ apiKey: key("typesafe"), model, fetcher });
  async function setKey(id, value) {
    const spec = PROVIDERS[id];
    if (!spec) throw new DecisionError("Choose TypeSafe or Composio.", "invalid_input");
    if (typeof value !== "string" || !spec.pattern.test(value.trim()))
      throw new DecisionError(`Paste a valid ${spec.label} API key.`, "invalid_input");
    const trimmed = value.trim();
    if (id === "typesafe")
      // Saved only after a tiny fixed request proves the key works.
      await runDecision("connection.check", {}, typesafeProvider({ apiKey: trimmed, model, fetcher }));
    write({ ...read(), [id]: { key: trimmed, checkedAt: new Date().toISOString() } });
    return capabilities();
  }
  function clearKey(id) {
    if (!PROVIDERS[id]) throw new DecisionError("Choose TypeSafe or Composio.", "invalid_input");
    const next = read();
    delete next[id];
    write(next);
    return capabilities();
  }
  async function decide(name, input) {
    if (name === "connection.check")
      throw new DecisionError("Unknown decision.", "unknown_decision", 404);
    return runDecision(name, input, provider());
  }
  return { capabilities, setKey, clearKey, decide, key };
}

export const localPlan = createLocalPlan();

export function makePlanMiddleware(plan = localPlan) {
  return async (req, res, next) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (!["/api/plan", "/api/settings/keys", "/api/decisions"].includes(url.pathname))
      return next();
    const send = (status, data) => {
      res.statusCode = status;
      res.setHeader("Content-Type", "application/json");
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.end(JSON.stringify(data));
    };
    const host = req.headers.host ?? "";
    if (
      !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) ||
      (req.headers.origin && req.headers.origin !== `http://${host}`) ||
      req.headers["sec-fetch-site"] === "cross-site"
    )
      return send(403, { error: "Local same-origin access only." });
    try {
      if (req.method === "GET" && url.pathname === "/api/plan")
        return send(200, plan.capabilities());
      if (!["POST", "DELETE"].includes(req.method))
        return send(405, { error: "Unsupported request." });
      if (
        req.headers.origin !== `http://${host}` ||
        req.headers["content-type"]?.split(";")[0] !== "application/json" ||
        req.headers["x-control-station"] !== "1"
      )
        return send(403, { error: "Same-origin JSON requests required." });
      const chunks = [];
      let length = 0;
      for await (const chunk of req) {
        length += chunk.length;
        if (length > 200_000) return send(413, { error: "Request too large." });
        chunks.push(chunk);
      }
      let body;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
      } catch {
        return send(400, { error: "Invalid JSON request." });
      }
      if (url.pathname === "/api/settings/keys")
        return send(
          200,
          req.method === "DELETE"
            ? plan.clearKey(body.provider)
            : await plan.setKey(body.provider, body.key),
        );
      if (url.pathname === "/api/decisions" && req.method === "POST")
        return send(200, await plan.decide(body.name, body.input));
      return send(405, { error: "Unsupported request." });
    } catch (e) {
      send(e instanceof DecisionError ? e.status : 500, {
        error: e instanceof DecisionError ? e.message : "The request failed.",
        code: e instanceof DecisionError ? e.code : "internal",
      });
    }
  };
}
export const planMiddleware = makePlanMiddleware();
