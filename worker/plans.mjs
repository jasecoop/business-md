// Paid hosted plan: entitlements and monthly allowances, enforced on the
// server before any managed Jev or Composio call. The browser only displays
// what this module reports.
import { adminOf } from "./accounts.mjs";
import {
  DECISION_VERSION,
  DecisionError,
  prepareDecision,
  runDecision,
  providerError,
  withRetries,
} from "../shared/decisions.mjs";

export const DEFAULT_LIMITS = { jev_tokens: 5_000_000, tool_calls: 2_000 };
export const period = (now = new Date()) => now.toISOString().slice(0, 7);
const limitsFor = (env, row) => ({
  jev_tokens: row?.jev_monthly_tokens ?? (Number(env.JEV_MONTHLY_TOKENS) || DEFAULT_LIMITS.jev_tokens),
  tool_calls: row?.tool_monthly_calls ?? (Number(env.TOOL_MONTHLY_CALLS) || DEFAULT_LIMITS.tool_calls),
});

export function plans(env, user) {
  const db = env.DB;
  const s = (sql, ...v) => db.prepare(sql).bind(...v);
  async function workspace(station) {
    return s(
      `SELECT c.id,c.name,c.plan,c.jev_monthly_tokens,c.tool_monthly_calls,${adminOf()} AS admin FROM companies c WHERE c.id=? AND (c.owner=? OR EXISTS(SELECT 1 FROM tool_members m WHERE m.station=c.id AND m.person=?))`,
      user.sub,
      user.sub,
      String(station ?? ""),
      user.sub,
      user.sub,
    ).first();
  }
  async function usage(station, row) {
    const limits = limitsFor(env, row);
    const rows = (
      await s("SELECT meter,used,reserved FROM usage_meters WHERE station=? AND period=?", station, period()).all()
    ).results;
    return Object.fromEntries(
      Object.entries(limits).map(([meter, limit]) => {
        const r = rows.find((x) => x.meter === meter);
        return [meter, { used: (r?.used ?? 0) + (r?.reserved ?? 0), limit, period: period() }];
      }),
    );
  }
  async function capabilities(station) {
    const row = await workspace(station);
    if (!row) throw new DecisionError("Company not found.", "not_found", 404);
    const meters = await usage(station, row);
    const paid = row.plan === "paid";
    const metered = (meter) =>
      !paid
        ? { state: "upgrade_required", reason: "lapsed" }
        : meters[meter].used + MIN_REMAINING[meter] > meters[meter].limit
          ? { state: "quota_exhausted" }
          : { state: "enabled" };
    return {
      edition: "hosted",
      plan: row.plan,
      features: {
        activity: metered("jev_tokens"),
        memory: metered("jev_tokens"),
        tools: metered("tool_calls"),
        invites: paid
          ? row.admin
            ? { state: "enabled" }
            : { state: "admin_only" }
          : { state: "upgrade_required", reason: "lapsed" },
      },
      usage: meters,
    };
  }
  // Atomically reserves `amount` if it fits in this month's allowance.
  async function reserve(station, meter, amount, row) {
    const limit = limitsFor(env, row)[meter];
    const p = period();
    await s("INSERT INTO usage_meters(station,period,meter) VALUES (?,?,?) ON CONFLICT DO NOTHING", station, p, meter).run();
    const r = await s(
      "UPDATE usage_meters SET reserved=reserved+? WHERE station=? AND period=? AND meter=? AND used+reserved+?<=?",
      amount,
      station,
      p,
      meter,
      amount,
      limit,
    ).run();
    if (!r.meta.changes)
      throw new DecisionError(
        meter === "jev_tokens"
          ? "This workspace has used its Jev allowance for the month. Work is kept; decisions resume next month or when an admin raises the allowance."
          : "This workspace has used its tool-call allowance for the month.",
        "quota_exhausted",
        429,
      );
    return p;
  }
  // Moves a reservation into usage. When billing is unknown (timeouts) the
  // whole reservation counts, so the allowance is never undercounted.
  async function settle(station, p, meter, reserved, actual) {
    const used = Number.isFinite(actual) && actual >= 0 ? actual : reserved;
    await s(
      "UPDATE usage_meters SET reserved=max(0,reserved-?),used=used+? WHERE station=? AND period=? AND meter=?",
      reserved,
      used,
      station,
      p,
      meter,
    ).run();
  }
  async function decide(station, name, input) {
    const row = await workspace(station);
    if (!row) throw new DecisionError("Company not found.", "not_found", 404);
    if (row.plan !== "paid")
      throw new DecisionError("Managed Jev needs an active Paid plan.", "upgrade_required", 402);
    if (name === "connection.check") throw new DecisionError("Unknown decision.", "unknown_decision", 404);
    if (!env.AI) throw new DecisionError("Managed Jev is not configured on this deployment.", "unavailable", 503);
    const { estimatedTokens } = prepareDecision(name, input);
    const p = await reserve(station, "jev_tokens", estimatedTokens, row);
    let outcome = "error",
      tokens;
    try {
      const result = await runDecision(name, input, cloudflareProvider(env));
      tokens = result.usage.inputTokens ?? undefined;
      outcome = result.result.outcome ?? "ok";
      return result;
    } catch (e) {
      // Input/answer validation failures happen without upstream billing
      // only when no request was sent; provider errors keep the reservation.
      if (e instanceof DecisionError && e.code === "invalid_key") tokens = 0;
      outcome = e instanceof DecisionError ? e.code : "error";
      throw e;
    } finally {
      await settle(station, p, "jev_tokens", estimatedTokens, tokens);
      await s(
        "INSERT INTO decision_receipts(station,person,decision,version,model,outcome,input_tokens) VALUES (?,?,?,?,?,?,?)",
        station,
        user.sub,
        name,
        DECISION_VERSION,
        env.JEV_MODEL || DEFAULT_MODEL,
        String(outcome).slice(0, 40),
        tokens ?? null,
      ).run();
    }
  }
  return { workspace, capabilities, reserve, settle, decide, usage };
}

// Workers AI wraps the TypeSafe answer: { state: "Completed", result: {...} }.
// The direct API returns the inner object, which runDecision validates.
export function unwrapWorkersAi(reply) {
  if (reply && typeof reply === "object" && "state" in reply && "result" in reply) {
    if (reply.state !== "Completed") throw providerError(503);
    return reply.result;
  }
  return reply;
}
// Below this remainder no typical request fits, so the feature reads as used
// up rather than enabled-but-refusing. Live decisions use about 600-900 tokens.
export const MIN_REMAINING = { jev_tokens: 2000, tool_calls: 1 };
export const DEFAULT_MODEL = "typesafe/jev-1.14.0";
// Managed Jev through Workers AI. Third-party models run through AI Gateway
// with Unified Billing: Cloudflare holds the provider credential and charges
// this account's credits, so no TypeSafe key exists in this deployment.
export function cloudflareProvider(env) {
  return {
    async evaluate({ state, questions }) {
      return withRetries(async () => {
        try {
          const reply = await env.AI.run(
            env.JEV_MODEL || DEFAULT_MODEL,
            { state, questions },
            { gateway: { id: env.AI_GATEWAY_ID || "control-station-decisions" } },
          );
          return unwrapWorkersAi(reply);
        } catch (e) {
          if (e instanceof DecisionError) throw e;
          const status = Number(e?.status ?? e?.cause?.status);
          throw status ? providerError(status) : providerError(503);
        }
      });
    },
  };
}

export const json = (body, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

export async function handlePlans(request, env, user) {
  const url = new URL(request.url);
  const p = plans(env, user);
  try {
    if (url.pathname === "/api/plan" && request.method === "GET")
      return json(await p.capabilities(url.searchParams.get("company")));
    if (url.pathname === "/api/decisions" && request.method === "POST") {
      if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
        return json({ error: "Expected JSON" }, 415);
      const text = await request.text();
      if (text.length > 200_000) return json({ error: "Request too large." }, 413);
      const body = JSON.parse(text || "{}");
      return json(await p.decide(body.company, body.name, body.input));
    }
    return json({ error: "Unsupported request." }, 405);
  } catch (e) {
    if (e instanceof DecisionError) return json({ error: e.message, code: e.code }, e.status);
    throw e;
  }
}
