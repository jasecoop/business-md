// The onboarding profile: what the person told us and what Claude Code found,
// shared between the AI harness (which writes it) and Control Station's
// onboarding (which reads it, adds the email and marks it ready to build).
// Stored in the workspace at .control-station/onboarding/profile.json.
//
// Status moves forward only:
//   collecting → in-control-station → ready-to-build → building → built
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { companyRoot } from "./companies.mjs";

export const statuses = ["collecting", "in-control-station", "ready-to-build", "building", "built"];
const profileFile = (root) => join(root, ".control-station/onboarding/profile.json");

export class ProfileError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const text = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : undefined);
const list = (v, max, each) =>
  Array.isArray(v) ? v.slice(0, max).map(each).filter((x) => x !== undefined) : undefined;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,63}$/;

// Keep only known fields, with sane sizes. Unknown fields are dropped.
export function cleanPatch(patch) {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) throw new ProfileError("Send an object.");
  const out = {};
  const set = (key, value) => {
    if (value !== undefined) out[key] = value;
  };
  if (patch.usingFor !== undefined) {
    if (!["business", "work"].includes(patch.usingFor)) throw new ProfileError("usingFor is business or work.");
    out.usingFor = patch.usingFor;
  }
  set("name", text(patch.name, 120));
  set("roles", list(patch.roles, 12, (r) => text(r, 60) || undefined));
  set("website", text(patch.website, 300));
  set("description", text(patch.description, 2000));
  if (patch.aiConnectsTools !== undefined) {
    if (!["yes", "no", "not sure"].includes(patch.aiConnectsTools)) throw new ProfileError("aiConnectsTools is yes, no or not sure.");
    out.aiConnectsTools = patch.aiConnectsTools;
  }
  if (patch.email !== undefined) {
    const email = text(patch.email, 254) ?? "";
    if (email && !EMAIL.test(email)) throw new ProfileError("Enter a valid email address.");
    out.email = email;
  }
  if (patch.folder !== undefined) set("folder", text(patch.folder, 500));
  if (patch.learnt !== undefined) {
    const l = patch.learnt ?? {};
    out.learnt = {
      summary: text(l.summary, 1000) ?? "",
      notes: list(l.notes, 20, (n) => (n && text(n.title, 120) ? { title: text(n.title, 120), path: text(n.path, 300) ?? "" } : undefined)) ?? [],
    };
  }
  set(
    "tools",
    list(patch.tools, 40, (t) =>
      t && text(t.title, 120)
        ? { title: text(t.title, 120), app: text(t.app, 80) || undefined, connected: t.connected === true }
        : undefined,
    ),
  );
  set(
    "tasks",
    list(patch.tasks, 30, (t) =>
      t && text(t.title, 160)
        ? { title: text(t.title, 160), tools: list(t.tools, 6, (x) => text(x, 80) || undefined) ?? [], source: text(t.source, 40) ?? "" }
        : undefined,
    ),
  );
  // Revenue records found: what the business sells, delivers or bills, and
  // who pays, each with where it was found (a tool name, website, tasks).
  set(
    "records",
    list(patch.records, 12, (r) =>
      r && text(r.name, 60) ? { name: text(r.name, 60), source: text(r.source, 80) ?? "" } : undefined,
    ),
  );
  if (patch.status !== undefined) {
    if (!statuses.includes(patch.status)) throw new ProfileError(`status is one of ${statuses.join(", ")}.`);
    out.status = patch.status;
  }
  return out;
}

export function readProfile(root) {
  const file = profileFile(root);
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

// Merge a patch into the profile. Status can only move forward, so a stale
// page can't undo the build.
export function updateProfile(root, patch, now = new Date()) {
  const current = readProfile(root) ?? { version: 1, status: "collecting" };
  const clean = cleanPatch(patch);
  if (clean.status && statuses.indexOf(clean.status) < statuses.indexOf(current.status ?? "collecting"))
    delete clean.status;
  const next = { ...current, ...clean, version: 1, updated: now.toISOString() };
  const file = profileFile(root);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file + ".tmp", JSON.stringify(next, null, 2) + "\n");
  renameSync(file + ".tmp", file);
  return next;
}

// Wait until the profile reaches one of `wanted` (polling the file), or the
// timeout passes. Returns the profile either way.
export async function waitForStatus(root, wanted, { timeoutMs = 9 * 60_000, everyMs = 2000 } = {}) {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const profile = readProfile(root);
    if (profile && wanted.includes(profile.status)) return { reached: true, profile };
    if (Date.now() >= until) return { reached: false, profile };
    await new Promise((r) => setTimeout(r, everyMs));
  }
}

// GET/POST /api/onboarding-profile?company=<id>, local and same-origin only.
export function onboardingProfileMiddleware(req, res, next, resolveRoot = companyRoot) {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.pathname !== "/api/onboarding-profile") return next();
  const send = (status, data) => {
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify(data));
  };
  const host = req.headers.host ?? "";
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) return send(403, { error: "Local workspace access only." });
  let root;
  try {
    root = resolveRoot(url.searchParams.get("company"));
  } catch {
    return send(404, { error: "Choose a registered company." });
  }
  if (req.method === "GET") return send(200, readProfile(root) ?? {});
  if (req.method !== "POST") return send(405, { error: "Unsupported request." });
  if (
    req.headers.origin !== "http://" + host ||
    req.headers["content-type"]?.split(";")[0] !== "application/json" ||
    req.headers["sec-fetch-site"] === "cross-site"
  )
    return send(403, { error: "Same-origin JSON requests required." });
  let bytes = 0;
  const chunks = [];
  req.on("data", (chunk) => {
    bytes += chunk.length;
    if (bytes <= 50_000) chunks.push(chunk);
  });
  req.on("end", () => {
    if (bytes > 50_000) return send(413, { error: "Request too large." });
    try {
      const patch = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
      // The page may add the email and hand over to Claude Code, nothing more.
      const allowed = Object.fromEntries(
        Object.entries(patch).filter(([k, v]) => k === "email" || (k === "status" && ["in-control-station", "ready-to-build"].includes(v))),
      );
      send(200, updateProfile(root, allowed));
    } catch (e) {
      send(e instanceof ProfileError ? e.status : 400, {
        error: e instanceof ProfileError ? e.message : "The request was invalid.",
      });
    }
  });
}
