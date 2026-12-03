import { createHash } from "node:crypto";
import { relativeReference, resolveReference } from "../src/lib/entity-references.mjs";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { readBrain } from "./compile-brain.mjs";
import { newWork, safeFile } from "./agent-workspace.mjs";
import { readWorkDocument, recordWorkEvent, describeWork, workProposal, writeWorkDocument } from "./work-records.mjs";

// The UI refreshes its snapshot after these writes. Suppress only the matching
// watcher echoes, never a later external edit to the same file.
const recentWorkWrites = new Map();
export function isRecentWorkSave(path) {
  const saved = recentWorkWrites.get(path);
  if (!saved) return false;
  if (saved.until < Date.now()) { recentWorkWrites.delete(path); return false; }
  try { return createHash("sha256").update(readFileSync(path)).digest("hex") === saved.hash; }
  catch { return false; }
}
function rememberWorkWrites(root, paths) {
  const now = Date.now();
  for (const [path, saved] of recentWorkWrites) if (saved.until < now) recentWorkWrites.delete(path);
  for (const path of paths) {
    const file = safeFile(root, path);
    recentWorkWrites.set(file, { until: now + 5000, hash: createHash("sha256").update(readFileSync(file)).digest("hex") });
  }
}

const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const text = (value, label, max = 20000) => {
  if (typeof value !== "string" || value.length > max) fail(`${label} must be text of at most ${max} characters.`);
  return value.trim();
};
export function saveWork(request, root) {
  const current = readBrain(root);
  if (request.revision !== current.revision || request.workRevision !== current.agent.revision)
    fail("Work or company context changed. Reload Activity before saving. Your edits are still in this form.", 409);
  if (!/^[a-z][a-z0-9-]{0,79}$/.test(request.id)) fail("Choose a work ID using lowercase letters, digits and hyphens.");
  const stage = mkdtempSync(join(tmpdir(), "ctrlstn-work-"));
  const changed = new Set();
  let processId = null;
  try {
    cpSync(root, stage, { recursive: true });
    if (request.action === "map-process") {
      const source = current.agent.work.find((w) => w.id === request.id);
      if (!source || source.draft?.status !== "draft" || source.mappingSource) fail("Choose an originating work item with a process proposal awaiting review.");
      const existing = current.agent.work.find((w) => w.mappingSource === source.id);
      if (existing) return { id: existing.id };
      if (!current.agents.some((a) => a.id === "agent.process-mapper" && a.status === "active")) fail("Make Process Mapper available in this company first.");
      const id = `map-${source.id.slice(0,60)}-${createHash("sha256").update(source.id).digest("hex").slice(0,8)}`;
      request = { ...request, action: "create", id, target: "none", title: `Clarify process: ${source.draft.title.slice(0,65)}`, agents: ["agent.process-mapper"], mappingSource: source.id };
    } else if (request.mappingSource !== undefined) fail("Use map-process to create a mapping task.");
    if (request.action === "create") {
      newWork(stage, current, request.id, request.target, request.summary ?? request.title, "User", request.agents, { mappingSource: request.mappingSource });
      if (request.summary !== undefined) describeWork(stage, request.id, request.title, request.summary);
      if (request.mappingSource) {
        const template = readWorkDocument(stage, "_templates/process-clarification.md");
        const { path: ignored, body, ...fields } = template;
        void ignored;
        writeWorkDocument(stage, `work/${request.id}/clarification.md`, { ...fields, work: request.id, source_work: request.mappingSource }, body);
        recordWorkEvent(stage, request.id, "needs-input", "Confirm the process boundary, trigger, outcome, responsibilities and exceptions with Process Mapper. Copy the clarification prompt to begin.", "Process Mapper");
      }
      // Creation writes a complete isolated work folder; commit it with one rename.
      readBrain(stage);
      if (readBrain(root).revision !== current.revision || readBrain(root).agent.revision !== current.agent.revision) fail("Work changed during validation.", 409);
      const dest = safeFile(root, `work/${request.id}`);
      if (existsSync(dest)) fail("That work ID already exists.", 409);
      const pending = safeFile(root, `.control-station/pending-work-${request.id}`);
      if (existsSync(pending)) fail("A pending write already exists for this work ID.", 409);
      try {
        cpSync(safeFile(stage, `work/${request.id}`), pending, { recursive: true, errorOnExist: true, force: false });
        renameSync(pending, dest);
      } finally { rmSync(pending, { recursive: true, force: true }); }
      return { id: request.id };
    }
    if (!current.agent.work.some((w) => w.id === request.id)) fail("Choose a work item in this company.");
    if (request.action === "resolve-input") {
      if (current.agent.work.find((w) => w.id === request.id).mappingSource) fail("Record the answers and owner confirmation in the mapping task's clarification file through Process Mapper.");
      if (!current.agent.work.find((w) => w.id === request.id).attention) fail("This work item has no open input request.");
      recordWorkEvent(stage, request.id, "input-resolved", text(request.summary, "Resolution", 8000), "Reviewer");
      // Only the new event is copied; existing evidence remains untouched.
      const after = readBrain(stage).agent.work.find((w) => w.id === request.id);
      const beforeIds = new Set(current.agent.work.find((w) => w.id === request.id).events.map((e) => e.id));
      for (const event of after.events) if (!beforeIds.has(event.id)) changed.add(event.path);
    } else if (request.action === "proposal") {
      const draft = workProposal(stage, request.id);
      if (!draft || draft.status !== "draft") fail("Choose a process draft awaiting review.");
      const title = text(request.title, "Process name", 200);
      const summary = text(request.summary, "Summary", 2000);
      const body = text(request.body, "Instructions");
      if (!title) fail("Give the process a name.");
      if (!["save", "adopt", "dismiss"].includes(request.decision)) fail("Choose save, adopt or dismiss.");
      const updated = new Date().toISOString();
      let status = "draft";
      if (request.decision === "adopt") {
        if (!summary || !body) fail("Add a summary and observed instructions before adding the process to the library.");
        const mapping = current.agent.work.find((w) => w.mappingSource === request.id);
        if (mapping && (!mapping.clarification?.confirmed || !draft.lifecycle?.containers?.length)) fail("Finish mapping the process and record the owner's clarification answers and confirmation before adding it to processes.");
        processId = `process.work-${request.id}`;
        if (current.index.some((d) => d.id === processId)) fail("A process with this ID already exists; link the existing process instead.");
        const source = `processes/${processId}/process.md`;
        if (existsSync(safeFile(stage, source))) fail("The process file already exists.");
        const rebase = (value) => value.replace(/(\[[^\]\n]*\]\()([^\s)]+)([^)]*\))/g, (match, prefix, href, suffix) => {
          const [path, anchor = ""] = href.split("#");
          const target = resolveReference(draft.path, path);
          return target ? `${prefix}${relativeReference(source, target)}${anchor ? `#${anchor}` : ""}${suffix}` : match;
        });
        const rebaseValue = (value) => typeof value === "string" ? rebase(value) : Array.isArray(value) ? value.map(rebaseValue) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, rebaseValue(item)])) : value;
        writeWorkDocument(stage, source, {
          schema_version: 1, id: processId, kind: "process", title: rebase(title), summary: rebase(summary),
          status: "draft", owner: null, updated: updated.slice(0, 10),
          sources: [`work/${request.id}/draft-process.md`],
          definition_stage: "discovery", process_role: "process", object: null,
          state_property: null, related_objects: [], people: [], tools: [],
          entry: null, steps: [], transitions: [],
          sipoc: { suppliers: [], inputs: [], outputs: [], customers: [] },
          trigger: { kind: "manual", description: "" },
          ...Object.fromEntries(["lifecycle", "object", "state_property", "related_objects", "group", "tools"].filter((key) => Object.hasOwn(draft, key)).map((key) => [key, rebaseValue(draft[key])])),
        }, `${rebase(body)}\n\n[Originating work](../../work/${request.id}/request.md) · [Reviewed proposal](../../work/${request.id}/draft-process.md)`);
        changed.add(source);
        const register = "Process Register.md";
        if (existsSync(safeFile(stage, register))) {
          const raw = readFileSync(safeFile(stage, register), "utf8");
          writeFileSync(safeFile(stage, register), `${raw.trimEnd()}\n\n## ${title.replace(/[\r\n]/g, " ")}\n\n- Definition: [${processId}](${source})\n- Origin: [Work item ${request.id}](work/${request.id}/request.md)\n- Invocation: on demand; load this definition when assigning matching work.\n- Status: adopted into the library as a discovery draft; not an active automation.\n- Execution evidence: the originating work is evidence of that task, not proof of a deployed reusable process.\n`);
          changed.add(register);
        }
        status = "adopted";
      } else if (request.decision === "dismiss") status = "dismissed";
      const { path, body: oldBody, ...metadata } = readWorkDocument(stage, draft.path);
      void oldBody;
      writeWorkDocument(stage, path, { ...metadata, title, summary, status, process: processId, updated }, body);
      changed.add(path);
    } else fail("Unknown work action.");
    readBrain(stage);
    const latest = readBrain(root);
    if (latest.revision !== current.revision || latest.agent.revision !== current.agent.revision) fail("The files changed during validation. Reload Activity before saving.", 409);
    const originals = new Map([...changed].map((path) => [path, existsSync(safeFile(root, path)) ? readFileSync(safeFile(root, path)) : null]));
    try {
      for (const path of changed) {
        const file = safeFile(root, path);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file + ".save-tmp", readFileSync(safeFile(stage, path)));
        renameSync(file + ".save-tmp", file);
      }
    } catch (error) {
      for (const [path, raw] of originals) {
        const file = safeFile(root, path);
        if (raw === null) rmSync(file, { force: true }); else writeFileSync(file, raw);
        rmSync(file + ".save-tmp", { force: true });
      }
      throw error;
    }
    rememberWorkWrites(root, changed);
    return { id: request.id, process: processId };
  } finally { rmSync(stage, { recursive: true, force: true }); }
}
