import { existsSync, readFileSync, statSync, writeFileSync, mkdirSync, appendFileSync } from "node:fs";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";
import { parseDocument, stringify } from "yaml";
import { safeFile, listFiles, stages } from "./agent-workspace.mjs";

export function readWorkDocument(root, path) {
  const raw = readFileSync(safeFile(root, path), "utf8");
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)([\s\S]*)$/);
  if (!match) throw new Error(`${path}: missing frontmatter`);
  const doc = parseDocument(match[1], { uniqueKeys: true, schema: "core" });
  if (doc.errors.length) throw new Error(`${path}: ${doc.errors[0].message}`);
  const data = doc.toJS({ maxAliasCount: 0 });
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error(`${path}: expected a mapping`);
  return { ...data, body: match[2].trim(), path };
}
export function writeWorkDocument(root, path, data, body = "") {
  const file = safeFile(root, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `---\n${stringify(data)}---\n\n${body.trim()}\n`);
}
const validTime = (value) => typeof value === "string" && Number.isFinite(Date.parse(value));
// Append-only logs bound file count while retaining every material input.
export function readWorkLog(root, id, name) {
  const path = `work/${id}/${name}.jsonl`;
  if (!existsSync(safeFile(root, path))) return [];
  return readFileSync(safeFile(root, path), "utf8").split("\n").filter(Boolean).map((line) => {
    let entry;
    try { entry = JSON.parse(line); } catch { throw new Error(`${path}: invalid work log`); }
    if (!entry || entry.work !== id || !validTime(entry.time) || typeof entry.id !== "string") throw new Error(`${path}: invalid work log entry`);
    return { ...entry, path };
  });
}
export function appendWorkLog(root, id, name, entry) {
  const entries = readWorkLog(root, id, name);
  const time = new Date(Math.max(Date.now(), Date.parse(entry.time) || 0, ...entries.map((e) => Date.parse(e.time) + 1))).toISOString();
  appendFileSync(safeFile(root, `work/${id}/${name}.jsonl`), JSON.stringify({ ...entry, work: id, time }) + "\n");
}
export function workSummary(root, id) {
  const path = `work/${id}/activity.md`;
  if (!existsSync(safeFile(root, path))) return null;
  const data = readWorkDocument(root, path);
  if (data.type !== "work-summary" || data.work !== id || typeof data.title !== "string" || !data.title.trim() || data.title.length > 85 || typeof data.summary !== "string" || !data.summary.trim() || data.summary.length > 1000 || !validTime(data.updated) || (data.parent !== null && (typeof data.parent !== "string" || !/^[a-z][a-z0-9-]{0,79}$/.test(data.parent) || data.parent === id || !existsSync(safeFile(root, `work/${data.parent}/request.md`))))) throw new Error(`${path}: invalid work summary`);
  if (data.people !== undefined && (!Array.isArray(data.people) || data.people.some((id) => typeof id !== "string") || new Set(data.people).size !== data.people.length)) throw new Error(`${path}: invalid people tags`);
  if (data.area !== undefined && (typeof data.area !== "string" || !data.area.trim() || data.area.length > 60)) throw new Error(`${path}: invalid area tag`);
  if (data.resources !== undefined) validateWorkResources(data.resources);
  return data;
}
export function validateWorkResources(resources, brain) {
  if (!Array.isArray(resources) || resources.length > 100) throw new Error("Resources must be a list of at most 100 contributions.");
  const keys = new Set();
  for (const resource of resources) {
    if (!resource || !["agent", "skill", "tool", "asset"].includes(resource.kind) ||
      !["title", "contribution", "evidence"].every((field) => typeof resource[field] === "string" && resource[field].trim() && resource[field].length <= (field === "title" ? 120 : 2000)) ||
      (resource.id !== null && (typeof resource.id !== "string" || !resource.id.trim()))) throw new Error("Each resource needs a category, optional ID, name, contribution and evidence.");
    const key = `${resource.kind}:${resource.id ?? resource.title.toLowerCase()}`;
    if (keys.has(key)) throw new Error("Duplicate resource contribution.");
    keys.add(key);
    if (brain && resource.id !== null) {
      const record = resource.kind === "agent" ? (brain.agents ?? []).find((r) => r.id === resource.id) : (brain.tools ?? []).find((r) => r.id === resource.id && (r.resourceType ?? "tool") === resource.kind);
      if (!record) throw new Error("Resource ID must match its category in this company.");
    }
  }
  return resources;
}
export function recordWorkResource(root, brain, id, kind, resourceId, title, contribution, evidence) {
  const overview = workSummary(root, id);
  if (!overview) throw new Error("Describe this work item before recording resources.");
  const entry = { kind, id: resourceId === "none" ? null : resourceId, title, contribution, evidence };
  const resources = (overview.resources ?? []).filter((r) => !(r.kind === kind && (entry.id ? r.id === entry.id : r.id === null && r.title.toLowerCase() === title.toLowerCase())));
  resources.push(entry);
  validateWorkResources(resources, brain);
  const { path, body, ...metadata } = overview;
  writeWorkDocument(root, path, { ...metadata, resources }, body);
  return `Recorded ${title}'s contribution to ${id}.`;
}
export function describeWork(root, id, title, summary, parent = "none") {
  const request = readWorkDocument(root, `work/${id}/request.md`);
  if (request.id !== id || typeof title !== "string" || !title.trim() || title.length > 85 || /[\r\n]/.test(title) || typeof summary !== "string" || !summary.trim() || summary.length > 1000) throw new Error("Supply a clear title (1–85 characters) and summary (1–1,000 characters).");
  const parentId = parent === "none" ? null : parent;
  if (parentId && (!/^[a-z][a-z0-9-]{0,79}$/.test(parentId) || parentId === id || !existsSync(safeFile(root, `work/${parentId}/request.md`)) || workSummary(root, parentId)?.parent)) throw new Error("Choose a top-level work item in this company.");
  if (parentId && listFiles(root, "work").filter((p) => p.endsWith("/activity.md")).some((p) => readWorkDocument(root, p).parent === id)) throw new Error("A work item with parts must remain top-level.");
  const existing = workSummary(root, id);
  writeWorkDocument(root, `work/${id}/activity.md`, { ...(existing?.resources ? { resources: existing.resources } : {}), ...(existing?.people ? { people: existing.people } : {}), ...(existing?.area ? { area: existing.area } : {}), type: "work-summary", work: id, title: title.trim(), summary: summary.trim(), parent: parentId, updated: new Date().toISOString() });
  return `Updated the Activity summary for ${id}. Checked evidence is unchanged.`;
}
export function workProposal(root, id) {
  const path = `work/${id}/draft-process.md`;
  if (!existsSync(safeFile(root, path))) return null;
  const draft = readWorkDocument(root, path);
  if (draft.type !== "process-proposal" || draft.work !== id ||
      !["draft", "adopted", "dismissed"].includes(draft.status) ||
      typeof draft.title !== "string" || !draft.title.trim() ||
      typeof draft.summary !== "string" || !validTime(draft.updated) ||
      (draft.status === "adopted" && typeof draft.process !== "string"))
    throw new Error(`${path}: invalid process proposal`);
  return draft;
}
export function proposeProcess(root, id, title) {
  const request = readWorkDocument(root, `work/${id}/request.md`);
  if (request.id !== id || !title?.trim() || title.length > 200) throw new Error("Supply a work item and a process title of 1–200 characters.");
  if (existsSync(safeFile(root, `work/${id}/draft-process.md`))) throw new Error("This work item already has a process proposal.");
  writeWorkDocument(root, `work/${id}/draft-process.md`, {
    type: "process-proposal", work: id, title, summary: "", status: "draft",
    process: null, updated: new Date().toISOString(),
  });
  return `Created work/${id}/draft-process.md. Describe the observed states and actions, separate proposed improvements, and link the evidence. Review in Activity before adding it to the process library.`;
}
export function recordWorkEvent(root, id, kind, summary, actor = "Agent") {
  const request = readWorkDocument(root, `work/${id}/request.md`);
  if (request.id !== id || !["note", "needs-input", "input-resolved"].includes(kind) || !summary?.trim() || summary.length > 8000)
    throw new Error("Supply note, needs-input or input-resolved and a summary of 1–8,000 characters.");
  const previous = listFiles(root, `work/${id}/events`).filter((p) => p.endsWith(".md")).map((p) => readWorkDocument(root, p));
  const time = new Date(Math.max(Date.now(), ...previous.map((e) => Date.parse(e.time) + 1))).toISOString();
  appendWorkLog(root, id, "events", { type: "work-event", id: randomUUID(), kind, summary, actor, time });
  return `Recorded ${kind} for ${id}.`;
}
export function workDetails(root, brain, run) {
  const { id, request } = run;
  if (request.agents !== undefined && (!Array.isArray(request.agents) || new Set(request.agents).size !== request.agents.length || request.agents.some((id) => !(brain.agents ?? []).some((a) => a.id === id)))) throw new Error(`${request.path}: unknown or duplicate agent reference`);
  const mappingSource = request.mapping_source ?? null;
  let clarification = null;
  if (mappingSource !== null) {
    if (typeof mappingSource !== "string" || !/^[a-z][a-z0-9-]{0,79}$/.test(mappingSource) || mappingSource === id || !existsSync(safeFile(root, `work/${mappingSource}/request.md`))) throw new Error(`${request.path}: invalid mapping source`);
    clarification = readWorkDocument(root, `work/${id}/clarification.md`);
    if (clarification.type !== "process-clarification" || clarification.work !== id || clarification.source_work !== mappingSource || typeof clarification.confirmed !== "boolean" || typeof clarification.confirmation_note !== "string" || !Array.isArray(clarification.questions) || !clarification.questions.length || clarification.questions.some((q) => !q || typeof q.id !== "string" || typeof q.question !== "string" || !q.question.trim() || typeof q.answer !== "string") || new Set(clarification.questions.map((q) => q.id)).size !== clarification.questions.length || (clarification.confirmed && (!clarification.confirmation_note.trim() || clarification.questions.some((q) => !q.answer.trim())))) throw new Error(`${clarification.path}: invalid process clarification`);
  }
  const timestamp = (path) => statSync(safeFile(root, path)).mtime.toISOString();
  const events = [{ id: `${id}:created`, kind: "created", summary: "Work recorded", time: validTime(request.created) ? request.created : timestamp(request.path), actor: typeof request.actor === "string" ? request.actor : "Agent", path: request.path }];
  const outputs = [];
  for (const [index, stage] of stages.entries()) {
    const path = `work/${id}/${stage}/output.md`;
    if (existsSync(safeFile(root, path))) {
      const body = readFileSync(safeFile(root, path), "utf8");
      if (body.trim()) {
        outputs.push({ stage: index + 1, title: ["Understand", "Work", "Check"][index], body, path });
        events.push({ id: `${id}:${stage}:output`, kind: "output", summary: `${["Understand", "Work", "Check"][index]} output saved`, time: timestamp(path), actor: "Agent", path });
      }
    }
    const check = `work/${id}/${stage}/check.md`;
    if (existsSync(safeFile(root, check))) events.push({ id: `${id}:${stage}:review`, kind: "review", summary: `${["Understand", "Work", "Check"][index]} review recorded`, time: timestamp(check), actor: "Agent", path: check });
  }
  const prompts = listFiles(root, `work/${id}/prompts`).filter((p) => p.endsWith(".md")).map((path) => {
    const prompt = readWorkDocument(root, path);
    if (prompt.type !== "work-prompt" || prompt.work !== id || !validTime(prompt.time) || !prompt.body.trim()) throw new Error(`${path}: invalid work prompt`);
    events.push({ id: path, kind: "prompt", summary: "Follow-up request recorded", time: prompt.time, actor: "User", path });
    return { body: prompt.body, time: prompt.time, path };
  });
  for (const prompt of readWorkLog(root, id, "prompts")) {
    if (prompt.type !== "work-prompt" || typeof prompt.body !== "string" || !prompt.body.trim()) throw new Error(`${prompt.path}: invalid work prompt`);
    prompts.push({ body: prompt.body, time: prompt.time, path: prompt.path, id: prompt.id });
    events.push({ id: prompt.id, kind: "prompt", summary: "Scope update recorded", time: prompt.time, actor: "User", path: prompt.path });
  }
  const authored = listFiles(root, `work/${id}/events`).filter((p) => p.endsWith(".md")).map((path) => {
    const event = readWorkDocument(root, path);
    if (event.type !== "work-event" || event.work !== id || typeof event.id !== "string" ||
      !["note", "needs-input", "input-resolved"].includes(event.kind) ||
      !validTime(event.time) || typeof event.summary !== "string" || !event.summary.trim() || typeof event.actor !== "string")
      throw new Error(`${path}: invalid work event`);
    return event;
  });
  authored.push(...readWorkLog(root, id, "events"));
  for (const event of authored) if (event.type !== "work-event" || !["note", "needs-input", "input-resolved"].includes(event.kind) || typeof event.summary !== "string" || !event.summary.trim() || typeof event.actor !== "string") throw new Error(`${event.path}: invalid work event`);
  if (new Set(authored.map((e) => e.id)).size !== authored.length) throw new Error(`work/${id}: duplicate event ID`);
  events.push(...authored);
  const draft = workProposal(root, id);
  if (draft) events.push({ id: `${id}:proposal`, kind: "proposal", summary: draft.status === "adopted" ? "Process added to library" : draft.status === "dismissed" ? "Process proposal dismissed" : "Process draft saved", time: draft.updated, actor: draft.status === "draft" ? "" : "Reviewer", path: draft.path });
  events.sort((a, b) => Date.parse(b.time) - Date.parse(a.time) || a.id.localeCompare(b.id));
  const input = [...authored].sort((a, b) => Date.parse(b.time) - Date.parse(a.time) || b.id.localeCompare(a.id)).find((e) => ["needs-input", "input-resolved"].includes(e.kind));
  const process = brain.processes.find((p) => p.id === request.target || p.steps.some((s) => s.id === request.target));
  const overview = workSummary(root, id);
  if (overview?.people?.some((id) => !brain.people.some((person) => person.id === id))) throw new Error(`${overview.path}: unknown person tag`);
  return {
    resources: validateWorkResources(overview?.resources ?? [], brain),
    people: overview?.people ?? [], area: overview?.area ?? null,
    displayTitle: overview?.title ?? null, summary: overview?.summary ?? null, parentId: overview?.parent ?? null,
    agents: request.agents ?? [],
    id, title: request.request, target: request.target, process: process?.id ?? null,
    sourceRevision: request.source_revision, state: run.state, stage: run.stage, reason: run.reason,
    path: request.path, body: request.raw.replace(/^---[\s\S]*?\n---\s*/, ""),
    created: events.find((e) => e.kind === "created").time, updated: overview && overview.updated > events[0].time ? overview.updated : events[0].time,
    attention: input?.kind === "needs-input" ? input.summary : null,
    draft, outputs, events, prompts, mappingSource, clarification,
  };
}
