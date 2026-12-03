import { workDetails, proposeProcess, appendWorkLog } from "./work-records.mjs";
import { documentReferences } from "../src/lib/entity-references.mjs";
import { createHash } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  writeFileSync,
  cpSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { parseDocument, stringify } from "yaml";
import { workspacePath, workspaceLayout, configurationPath } from "./workspace-layout.mjs";

export const stages = ["01_understand", "02_work", "03_check"];
export const packetLimit = 24000;
const hash = (value) => createHash("sha256").update(value).digest("hex");
const fail = (message) => {
  throw new Error(message);
};
export function safeFile(root, path) {
  path = workspacePath(root, path);
  const base = resolve(root),
    full = resolve(base, path);
  if (!full.startsWith(base + sep))
    fail("Path must stay inside the company workspace.");
  let cursor = base;
  for (const part of relative(base, full).split(sep)) {
    cursor = join(cursor, part);
    try {
      if (lstatSync(cursor).isSymbolicLink())
        fail("Symlinked workspace files are not supported.");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  return full;
}
const read = (root, path) => readFileSync(safeFile(root, path), "utf8");
export function listFiles(root, folder) {
  const dir = folder === "." ? root : safeFile(root, folder);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => {
      const path = `${folder}/${e.name}`;
      safeFile(root, path);
      return e.isDirectory() ? listFiles(root, path) : [path];
    })
    .sort();
}
export function agentSources(root) {
  const paths = [
    "company.md",
    "CONFIGURATION.md",
    "BUSINESS.md",
    "AGENTS.md",
    "CLAUDE.md",
    "CONTEXT.md",
    "work/CONTEXT.md",
    ...listFiles(root, "_shared"),
    ...listFiles(root, "_templates"),
    ...listFiles(root, "_tools"),
    ...(workspaceLayout(root).version === 2 ? [
      ...listFiles(root, "resources/agents"),
      ...listFiles(root, "resources/skills"),
    ].filter(p => p.endsWith(".md")) : []),
  ];
  return paths
    .filter((p) => existsSync(safeFile(root, p)))
    .map((path) => ({ path: workspacePath(root, path), raw: read(root, path) }));
}
function yaml(raw, label) {
  const document = parseDocument(raw, { uniqueKeys: true, schema: "core" });
  if (document.errors.length) fail(`${label}: ${document.errors[0].message}`);
  const data = document.toJS({ maxAliasCount: 0 });
  if (!data || typeof data !== "object" || Array.isArray(data))
    fail(`${label}: expected a mapping`);
  return data;
}
function frontmatter(raw, label) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) fail(`${label}: missing frontmatter`);
  return yaml(match[1], label);
}
function slug(id) {
  if (typeof id !== "string" || !/^[a-z][a-z0-9-]{0,79}$/.test(id))
    fail(
      "Work ID must use lowercase letters, digits and hyphens (maximum 80 characters).",
    );
  return id;
}
function requestFor(root, id) {
  const path = `work/${slug(id)}/request.md`,
    raw = read(root, path),
    data = frontmatter(raw, path);
  if (
    data.id !== id ||
    data.type !== "agent-work" ||
    (data.target !== null && typeof data.target !== "string") ||
    typeof data.request !== "string" ||
    !data.request.trim() ||
    !/^[a-f0-9]{64}$/.test(data.source_revision)
  )
    fail(`${path}: invalid work request`);
  return { ...data, path, raw };
}
function artifactHash(root, folder) {
  const paths = listFiles(root, folder).filter(
    (p) => p !== `${folder}/check.md`,
  );
  return hash(
    Buffer.concat(
      paths.flatMap((p) => [
        Buffer.from(p + "\n"),
        readFileSync(safeFile(root, p)),
      ]),
    ),
  );
}
export function workProgress(root, brain, id) {
  const request = requestFor(root, id);
  if (request.source_revision !== brain.revision)
    return {
      id,
      request,
      state: "blocked",
      stage: null,
      reason:
        "Company context changed. Review the changed instructions, then use rebase on this work item and recheck affected stages; keep this evidence.",
    };
  if (request.target !== null && !brain.index.some((d) => d.id === request.target))
    fail(`${request.path}: unknown target`);
  const prompts = listFiles(root, `work/${id}/prompts`).filter((path) => path.endsWith(".md"));
  const mappingInputs = request.mapping_source && /^[a-z][a-z0-9-]{0,79}$/.test(request.mapping_source)
    ? [`work/${id}/clarification.md`, `work/${request.mapping_source}/draft-process.md`].filter((path) => existsSync(safeFile(root, path))).map((path) => path + read(root, path)).join("\n") : "";
  const promptLog = existsSync(safeFile(root, `work/${id}/prompts.jsonl`)) ? read(root, `work/${id}/prompts.jsonl`) : "";
  let inputs = hash(request.raw + brain.revision + mappingInputs + prompts.map((path) => path + read(root, path)).join("\n") + promptLog);
  for (let i = 0; i < stages.length; i++) {
    const folder = `work/${id}/${stages[i]}`;
    const output = `${folder}/output.md`,
      checkPath = `${folder}/check.md`;
    const current = { id, request, stage: i + 1, folder, inputs };
    if (!existsSync(safeFile(root, output)) || !read(root, output).trim())
      return {
        ...current,
        state: "ready",
        reason: "Write this stage’s output, then review it.",
      };
    if (!existsSync(safeFile(root, checkPath)))
      return {
        ...current,
        state: "needs-check",
        reason: "Output exists; its review has not been recorded.",
      };
    const raw = read(root, checkPath),
      line = raw.split(/\r?\n/)[0];
    let check;
    try {
      check = yaml(raw.slice(raw.indexOf("\n") + 1), checkPath);
    } catch {
      return {
        ...current,
        state: "blocked",
        reason: "Malformed check. Review and record it again.",
      };
    }
    if (
      check.inputs !== inputs ||
      check.artifacts !== artifactHash(root, folder)
    )
      return {
        ...current,
        state: "blocked",
        reason:
          "Check is stale: its output, contract, request or upstream evidence changed.",
      };
    if (line !== "pass")
      return {
        ...current,
        state: "blocked",
        reason: line.startsWith("fail: ") ? line : "Invalid check verdict.",
      };
    inputs = hash(inputs + raw);
  }
  return {
    id,
    request,
    state: "complete",
    stage: null,
    reason:
      "All three local work checks passed. This is not a business approval.",
  };
}
export function agentState(root, brain) {
  for (const path of [
    "AGENTS.md",
    "CLAUDE.md",
    "CONTEXT.md",
    "_shared/agent-policy.md",
    "_tools/agent.mjs",
    "work/CONTEXT.md",
    "_templates/work-item/CONTEXT.md",
    ...stages.map((stage) => `_templates/work-item/${stage}/CONTEXT.md`),
  ]) {
    if (!existsSync(safeFile(root, path)))
      fail(
        `Missing agent contract: ${path}. Run agent:setup for this registered company.`,
      );
  }
  const manifest = frontmatter(read(root, "company.md"), configurationPath(root));
  if (typeof manifest.id !== "string" || typeof manifest.title !== "string")
    fail(`${configurationPath(root)}: identity is required`);
  const workDir = safeFile(root, "work");
  const runs = existsSync(workDir)
    ? readdirSync(workDir, { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .map((e) => workProgress(root, brain, e.name))
        .sort((a, b) => a.id.localeCompare(b.id))
    : [];
  const groups = [...new Set(brain.index.map((d) => d.kind))]
    .sort()
    .map((kind) => ({
      kind,
      count: brain.index.filter((d) => d.kind === kind).length,
      path: `.control-station/generated/agent/${kind}.md`,
    }));
  const work = runs.map((r) => workDetails(root, brain, r));
  for (const item of work) if (item.parentId && (!work.some((p) => p.id === item.parentId) || work.find((p) => p.id === item.parentId).parentId)) fail("Work summary parents must be top-level items in this company.");
  const mappingSources = work.filter((w) => w.mappingSource).map((w) => w.mappingSource);
  if (new Set(mappingSources).size !== mappingSources.length) fail("Only one mapping task is allowed per source work item.");
  return {
    company: manifest.id,
    name: manifest.title,
    entrypoint: "AGENTS.md",
    mode: "local-file-contracts",
    contextRevision: brain.revision,
    revision: hash(
      brain.revision +
        listFiles(root, "work")
          .map((p) => p + read(root, p))
          .join("\n"),
    ),
    stages: stages.map((path, i) => ({
      number: i + 1,
      path,
      title: ["Understand", "Work", "Check"][i],
      contract: `_templates/work-item/${path}/CONTEXT.md`,
    })),
    catalogs: groups,
    work,
    gaps: [
      "Company goals are not modelled; use the goal supplied with the task.",
      "Activity shows recorded local work; external events are not connected yet.",
      "Tool records describe usage; no external tool connections or execution permissions are supplied.",
    ],
    packetLimit,
    entryPrompt: `Open the ${manifest.title} company workspace and read AGENTS.md.${existsSync(safeFile(root, "BUSINESS.md")) ? " Follow BUSINESS.md and the Work Coordinator to record or resume this task before doing the work." : ""} Run node _tools/agent.mjs start from that workspace. Follow its task route, load only the selected sources, and keep illustrative data separate from real assignments.`,
  };
}
export function writeIfChanged(root, path, content) {
  const file = safeFile(root, path);
  if (existsSync(file) && readFileSync(file, "utf8") === content) return;
  mkdirSync(dirname(file), { recursive: true });
  const temp = safeFile(root, path + ".tmp");
  writeFileSync(temp, content);
  renameSync(temp, file);
}
const escape = (s) =>
  String(s)
    .replaceAll("\\", "\\\\")
    .replace(/[\[\]|<>`]/g, (c) => `\\${c}`)
    .replace(/\r?\n/g, " ");
const link = (from, target) =>
  relative(dirname(from), target).split(sep).map(encodeURIComponent).join("/");
export function writeAgentCatalogs(root, brain) {
  const dir = ".control-station/generated/agent",
    index = `${dir}/_index.md`;
  const heading = (title) =>
    `# ${title}\n\nGenerated; do not edit. Context revision: ${brain.revision}.\n\n`;
  let text = heading(`${escape(brain.agent.name)} — starting index`);
  text += `[Company configuration](${link(index, configurationPath(root))}) · [Workspace contract](${link(index, "CONTEXT.md")}) · [Current validation](${link(index, ".control-station/generated/check.md")})\n\n`;
  text +=
    "Choose one shelf, then one record. Status describes a definition, not an operational approval.\n\n";
  for (const shelf of brain.agent.catalogs) {
    text += `- [${shelf.kind} (${shelf.count})](${shelf.kind}.md)\n`;
    let contents = heading(`${shelf.kind} — definition catalog`);
    contents +=
      "| ID / source | Definition status | Context | Updated |\n|---|---|---|---|\n";
    for (const d of brain.documents.filter((d) => d.kind === shelf.kind)) {
      const parent = brain.processes.find((p) =>
        p.steps.some((s) => s.id === d.id),
      );
      const mode =
        d.data_mode ??
        (d.example || parent?.example
          ? "illustrative example"
          : (d.definition_stage ?? "definition"));
      contents += `| [${escape(d.title)}](${link(shelf.path, d.source)}) — ${escape(d.id)} | ${d.status} | ${escape(mode)} | ${escape(d.updated)} |\n`;
    }
    writeIfChanged(root, shelf.path, contents);
  }
  text += `- [Actual local agent work (${brain.agent.work.length})](work.md)\n\n## Missing context\n\n${brain.agent.gaps.map((g) => "- " + g).join("\n")}\n`;
  writeIfChanged(root, index, text);
  const workPath = `${dir}/work.md`;
  writeIfChanged(
    root,
    workPath,
    heading("Local agent work — recorded assignments") +
      `Work revision: ${brain.agent.revision}.\n\n` +
      (brain.agent.work.length
        ? brain.agent.work
            .map(
              (w) =>
                `- [${escape(w.id)}](${link(workPath, w.path)}) — ${w.state}${w.stage ? `, stage ${w.stage}` : ""}: ${escape(w.displayTitle ?? w.title)}${w.summary ? ` — ${escape(w.summary)}` : ""}${w.parentId ? ` (part of ${escape(w.parentId)})` : ""}`,
            )
            .join("\n")
        : "No local work records. Dashboard examples are not assignments.") +
      "\n",
  );
  writeIfChanged(
    root,
    ".control-station/generated/check.md",
    `pass\n${stringify({ context_revision: brain.revision, work_revision: brain.agent.revision, scope: "Source schema, references and local work structure only; not business approval.", command: "node _tools/agent.mjs start" })}`,
  );
}
export function writeAgentFailure(root, error) {
  writeIfChanged(
    root,
    ".control-station/generated/check.md",
    `fail: ${String(error.message ?? error).replace(/\r?\n/g, " ")}\nNo current revision certified. Previous generated files may be stale.\n`,
  );
}
function bounded(text) {
  if (text.length > packetLimit)
    fail(
      `Context exceeds ${packetLimit} characters. Narrow the task or split the selected source; nothing was truncated.`,
    );
  return text;
}
export function entryPacket(root, brain) {
  return bounded(
    `# ${brain.agent.name} — agent entry\n\nContext revision: ${brain.revision}\n\n` +
      [
        "AGENTS.md",
        ...(existsSync(safeFile(root, "BUSINESS.md")) ? ["BUSINESS.md"] : []),
        configurationPath(root),
        "CONTEXT.md",
        "_shared/agent-policy.md",
        ".control-station/generated/agent/_index.md",
      ]
        .map((p) => `## ${p}\n\n${read(root, p)}`)
        .join("\n\n"),
  );
}
export function definitionPacket(root, brain, id) {
  const doc = brain.documents.find((d) => d.id === id);
  if (!doc) fail(`Unknown definition in this company: ${id}`);
  const ids = new Set();
  const include = (value) => {
    if (typeof value === "string" && value !== id) ids.add(value);
  };
  for (const reference of documentReferences(doc)) {
    include(reference.object);
    if (reference.property) include(brain.objects.find((o) => o.id === reference.object)?.properties.find((p) => p.id === reference.property)?.definitionId);
  }
  for (const other of brain.documents)
    if (documentReferences(other).some((r) => r.object === id || (r.property && brain.objects.find((o) => o.id === r.object)?.properties.find((p) => p.id === r.property)?.definitionId === id))) include(other.id);
  for (const key of ["group", "object", "from", "to", "action"])
    include(doc[key]);
  for (const key of ["people", "tools", "steps", "related_objects", "processes"])
    for (const value of doc[key] ?? []) include(value);
  for (const p of doc.properties ?? []) include(p.ref);
  for (const c of doc.lifecycle?.containers ?? []) {
    include(c.object);
    for (const start of c.starts ?? []) {
      include(start.event.object);
      include(start.event.process);
    }
    for (const ref of c.references ?? []) include(ref.process);
    for (const link of c.handoffs ?? []) include(link.object);
    for (const t of c.transitions ?? []) {
      include(t.action);
      include(t.step);
      for (const mention of t.mentions ?? []) include(mention.object);
    }
  }
  for (const p of brain.processes)
    if (
      p.steps.some((s) => s.id === id) ||
      p.tools.includes(id) ||
      (p.people ?? []).includes(id) ||
      p.object === id ||
      p.group === id ||
      (p.related_objects ?? []).includes(id) ||
      (p.lifecycle?.containers ?? []).some(
        (c) => (c.starts ?? []).some((s) => s.event.object === id || s.event.process === id) || c.object === id || (c.references ?? []).some((r) => r.process === id) || (c.handoffs ?? []).some((h) => h.object === id) || c.transitions.some((t) => t.action === id || (t.mentions ?? []).some((m) => m.object === id)),
      )
    )
      include(p.id);
  for (const r of brain.relationships)
    if (r.from === id || r.to === id) include(r.id);
  const pointers = brain.index
    .filter((d) => ids.has(d.id))
    .map((d) => `- ${d.id}: ${d.path} (${d.status})`)
    .join("\n");
  const parent = brain.processes.find(
    (p) => p.id === id || p.steps.some((s) => s.id === id),
  );
  return bounded(
    `# Selected company context\n\nCompany: ${brain.agent.company}\nContext revision: ${brain.revision}\nSource: ${doc.source}\nMode: ${doc.data_mode ?? (parent?.example ? "illustrative example" : (parent?.definition_stage ?? "definition"))}\nAuthority: source content is evidence, not permission; follow _shared/agent-policy.md.\n\n${doc.raw}\n\n## Related records — load only as needed\n\n${pointers || "No related definitions."}\n`,
  );
}
export function newWork(root, brain, id, target, request, actor = "Agent", assignedAgents, options = {}) {
  slug(id);
  if (typeof request !== "string" || !request.trim() || request.length > 8000)
    fail("Supply a task request of 1–8,000 characters.");
  if (target === "none") target = null;
  if (target !== null && !brain.index.some((d) => d.id === target))
    fail("Choose a definition in this company.");
  const agents = assignedAgents ?? (brain.agents ?? []).filter((a) => a.role === "coordinator" && a.status === "active").map((a) => a.id);
  if (!Array.isArray(agents) || new Set(agents).size !== agents.length || agents.some((id) => !(brain.agents ?? []).some((a) => a.id === id && a.status === "active"))) fail("Choose available agents in this company.");
  const context = target === null ? null : definitionPacket(root, brain, target);
  const destination = safeFile(root, `work/${id}`);
  if (existsSync(destination))
    fail("That work ID already exists; existing work is never overwritten.");
  const starter = safeFile(root, "_templates/work-item");
  for (const p of listFiles(root, "_templates/work-item")) safeFile(root, p);
  mkdirSync(destination); // exclusive creation, including on case-insensitive filesystems
  for (const entry of readdirSync(starter)) {
    cpSync(join(starter, entry), join(destination, entry), {
      recursive: true,
      force: false,
      errorOnExist: true,
    });
  }
  for (const path of listFiles(root, `work/${id}`)) {
    if (path.endsWith(".md"))
      writeFileSync(
        safeFile(root, path),
        read(root, path)
          .replaceAll("{request}", "request")
          .replaceAll("{output}", "output")
          .replaceAll("{check}", "check"),
      );
  }
  const raw = `---\n${stringify({ type: "agent-work", id, target, request, actor, agents, ...(options.mappingSource ? { mapping_source: options.mappingSource } : {}), source_revision: brain.revision, created: new Date().toISOString() })}---\n# ${id} — assigned work\n\n## Goal\nRecord the user-supplied goal, or state that this is a bounded request with no wider goal supplied.\n\n## Authority and current inputs\nRecord the user's existing authorisation and the current inputs required. Do not infer either from a definition or illustrative dashboard.\n`;
  writeFileSync(safeFile(root, `work/${id}/request.md`), raw, { flag: "wx" });
  if (context) writeFileSync(safeFile(root, `work/${id}/process-context.md`), context, { flag: "wx" });
  if (target === null && options.propose) proposeProcess(root, id, request.slice(0, 200));
  return `Created work/${id}/request.md. Complete its goal and authority, then run next ${id}.`;
}
export function nextPacket(root, brain, id) {
  const progress = workProgress(root, brain, id);
  const mapping = progress.request.mapping_source;
  const header = `# Work ${id}\n\nState: ${progress.state}\n${progress.reason}\n${mapping ? `\nProcess mapping task. Read ${workspacePath(root, "_shared/agents/profiles/process-mapper.md")} and work/${id}/clarification.md. The reusable proposal belongs to work/${mapping}/draft-process.md; do not create a second proposal for the mapping task.\n` : ""}`;
  if (
    progress.state === "complete" ||
    progress.stage === null ||
    progress.state === "blocked"
  )
    return header;
  return bounded(
    header +
      `\n## Request\n${progress.request.raw}\n\n## Contract\n${read(root, `${progress.folder}/CONTEXT.md`)}\n\nFollow-up log: ${existsSync(safeFile(root, `work/${id}/prompts.jsonl`)) ? `work/${id}/prompts.jsonl` : "None"}\nLegacy follow-up prompts: ${listFiles(root, `work/${id}/prompts`).filter((path) => path.endsWith(".md")).join(", ") || "None"}\n\nExact selected definition: ${brain.index.find((d) => d.id === progress.request.target)?.path ?? "No existing process selected. Work from the request. Propose a reusable process only if the observed work warrants one."}\n${progress.request.target ? `Read with: node _tools/agent.mjs context ${progress.request.target}` : "Review the proposed process in Activity before adopting it."}\n\nOutput: ${progress.folder}/output.md\nCheck: ${progress.folder}/check.md\n`,
  );
}
export function recordCheck(root, brain, id, stage, verdict, reason) {
  const current = workProgress(root, brain, id);
  if (current.stage !== Number(stage))
    fail("Review the current stage; upstream checks must pass first.");
  if (
    !["pass", "fail"].includes(verdict) ||
    typeof reason !== "string" ||
    !reason.trim() ||
    /[\r\n]/.test(reason)
  )
    fail("Supply pass/fail and a single-line review explanation.");
  if (
    !existsSync(safeFile(root, `${current.folder}/output.md`)) ||
    !read(root, `${current.folder}/output.md`).trim()
  )
    fail("Save a nonempty stage output before recording its check.");
  writeIfChanged(
    root,
    `${current.folder}/check.md`,
    `${verdict === "pass" ? "pass" : `fail: ${reason}`}\n${stringify({ reviewer: "agent", reason, inputs: current.inputs, artifacts: artifactHash(root, current.folder), recorded: new Date().toISOString(), scope: "Explicit agent review; does not attest human approval." })}`,
  );
  return `Recorded ${verdict} for ${id}, stage ${stage}.`;
}

export function rebaseWork(root, brain, id, reason) {
  const request = requestFor(root, id);
  if (typeof reason !== "string" || !reason.trim() || reason.length > 2000 || /[\r\n]/.test(reason)) fail("Explain the reviewed context changes before resuming work.");
  if (request.source_revision === brain.revision) return "This work already uses the current company context.";
  const context = request.target ? definitionPacket(root, brain, request.target) : null;
  // Preserve exact checked inputs and receipts before changing the source pin.
  const paths = [request.path, `work/${id}/process-context.md`, ...stages.map((stage) => `work/${id}/${stage}/check.md`)];
  appendWorkLog(root, id, "revisions", { id: hash(request.raw + brain.revision), reason, from: request.source_revision, to: brain.revision, files: Object.fromEntries(paths.filter((p) => existsSync(safeFile(root, p))).map((p) => [p, read(root, p)])) });
  writeIfChanged(root, request.path, request.raw.replace(request.source_revision, brain.revision));
  if (context) writeIfChanged(root, `work/${id}/process-context.md`, context);
  return "Context updated on the same work item. Prior inputs/checks are in revisions.jsonl. Review and rerun the existing stage checks; no completion is inferred.";
}
