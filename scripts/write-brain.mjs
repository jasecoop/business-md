import { saveWork } from "./write-work.mjs";
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { tmpdir } from "node:os";
import { parseDocument, stringify } from "yaml";
import { compileBrain, readBrain, sourceRoot } from "./compile-brain.mjs";
import { companyRoot, listCompanies } from "./companies.mjs";
import { resourceFolder, workspacePath, workspaceLayout } from "./workspace-layout.mjs";
import { rebaseLink, rebaseMarkdownLinks } from "./markdown-paths.mjs";
const folders = {
  agent: "_shared/agents/profiles",
  tool: "tools",
  person: "people",
  process: "processes",
  "process-step": "steps",
  object: "objects",
  property: "properties",
  relationship: "relationships",
  action: "actions",
  source: "intelligence/sources",
};
const allowed = {
  agent: ["title", "summary", "body", "group", "processes", "tools", "owner", "status"],
  tool: ["title", "summary", "body", "url", "resource_type"],
  person: ["title", "summary", "body", "group", "role", "email"],
  process: [
    "title",
    "summary",
    "body",
    "owner",
    "purpose",
    "trigger",
    "prerequisites",
    "exceptions",
    "controls",
    "clarification",
    "sipoc",
    "transitions",
    "tools",
    "lifecycle",
    "process_role",
    "group",
  ],
  "process-step": [
    "title",
    "summary",
    "body",
    "responsible",
    "inputs",
    "outputs",
    "evidence",
  ],
  object: ["title", "summary", "body", "group", "properties"],
  property: ["title", "summary", "body", "data_type", "options", "unit"],
  relationship: [
    "title",
    "summary",
    "body",
    "from",
    "to",
    "cardinality",
    "backing",
  ],
  action: [
    "title",
    "summary",
    "body",
    "object",
    "review",
    "parameters",
    "preconditions",
    "effects",
    "checks",
  ],
  source: ["title", "summary", "body", "object", "primary", "also", "suggested"],
};
// Source saves update the open page in place. The dev server skips its
// full-page reload for a file this save just wrote, while unchanged.
const recentSourceWrites = new Map();
export function isRecentSourceSave(path) {
  const saved = recentSourceWrites.get(path);
  if (!saved) return false;
  if (saved.until < Date.now()) {
    recentSourceWrites.delete(path);
    return false;
  }
  try {
    return readFileSync(path, "utf8") === saved.raw;
  } catch {
    return false;
  }
}
const fail = (message, status = 400) => {
  const error = new Error(message);
  error.status = status;
  throw error;
};
const identifier = (id) => {
  if (typeof id !== "string" || !/^[a-z][a-z0-9.-]{0,99}$/.test(id))
    fail(
      "Use a stable ID starting with a letter, with lowercase letters, numbers, dots or hyphens.",
    );
  return id;
};
const fieldIdentifier = (id) => {
  if (typeof id !== "string" || !/^[a-z][a-z0-9_.-]{0,99}$/.test(id))
    fail("Use a field ID starting with a lowercase letter.");
  return id;
};
function safePath(root, path) {
  const result = resolve(root, path);
  if (!result.startsWith(resolve(root) + sep)) fail("Invalid document path.");
  let cursor = resolve(root);
  for (const part of result.slice(cursor.length + 1).split(sep)) {
    cursor = join(cursor, part);
    try {
      if (lstatSync(cursor).isSymbolicLink())
        fail(
          "Editing linked files is not supported. Use a file inside this workspace.",
        );
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  return result;
}

export function saveDefinition(request, root = sourceRoot) {
  const current = readBrain(root);
  if (request.revision !== current.revision)
    fail(
      "The Markdown has changed since this form opened. Reload the latest definition before saving; your draft has been kept.",
      409,
    );
  if (!["create", "edit"].includes(request.mode)) fail("Invalid save mode.");
  if (request.kind === "process-step" && request.mode !== "edit")
    fail(
      "Create process steps in the owning process Markdown; standalone step creation is not supported.",
    );
  const stage = mkdtempSync(join(tmpdir(), "ctrlstn-write-"));
  const changed = new Map();
  try {
    cpSync(root, stage, { recursive: true });
    function write(relative, raw) {
      const file = safePath(stage, relative);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, raw);
      changed.set(relative, raw);
    }
    function updateDoc(doc, patch) {
      const raw = readFileSync(safePath(stage, doc.source), "utf8"),
        match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)([\s\S]*)$/);
      const yaml = parseDocument(match[1]);
      for (const [key, value] of Object.entries(patch))
        if (key !== "body") yaml.set(key, value);
      yaml.set("updated", new Date().toISOString().slice(0, 10));
      write(
        doc.source,
        `---\n${yaml.toString()}---\n${"body" in patch ? `\n${patch.body.trim()}\n` : match[2]}`,
      );
    }
    const findObject = (id) => {
      const doc = current.documents.find(
        (d) => d.id === id && d.kind === "object",
      );
      if (!doc) fail("Choose an existing object.");
      return doc;
    };
    function bind(objectId, binding, mode) {
      fieldIdentifier(binding.id);
      const doc = findObject(objectId);
      const index = doc.properties.findIndex((p) => p.id === binding.id);
      if (mode === "create" && index !== -1)
        fail(`${doc.title} already has a property with ID ${binding.id}.`);
      if (mode === "edit" && index === -1)
        fail("Property no longer exists.", 409);
      const properties = structuredClone(doc.properties);
      if (index === -1) properties.push(binding);
      else properties[index] = { ...properties[index], ...binding };
      updateDoc(doc, { properties });
    }
    let savedId = request.id;
    if (request.kind === "local-property") {
      const object = findObject(request.object);
      const propertyId = fieldIdentifier(request.id);
      const fields = request.fields ?? {};
      const old = object.properties.find((p) => p.id === propertyId);
      if (old?.ref)
        fail(
          "This property uses a shared definition. Edit the shared definition instead.",
        );
      bind(
        object.id,
        {
          ...(old ?? {}),
          id: propertyId,
          title: fields.title,
          type: fields.type,
          description: fields.description ?? "",
          required: fields.required,
          primary_key: fields.primary_key ?? false,
          ...(fields.options !== undefined ? { options: fields.options } : {}),
          ...(fields.unit !== undefined ? { unit: fields.unit } : {}),
        },
        request.mode,
      );
      savedId = `${object.id}.${propertyId}`;
    } else if (request.kind === "binding") {
      if (request.mode !== "create")
        fail("Use the object editor to edit existing bindings.");
      const shared = current.documents.find(
        (d) => d.id === request.ref && d.kind === "property",
      );
      if (!shared) fail("Choose an existing shared property.");
      bind(
        request.object,
        {
          id: fieldIdentifier(request.id),
          ref: shared.id,
          required: !!request.required,
          primary_key: false,
        },
        "create",
      );
      savedId = shared.id;
    } else {
      if (!folders[request.kind]) fail("Unsupported definition kind.");
      identifier(request.id);
      const existing = current.documents.find((d) => d.id === request.id);
      if (request.mode === "create" && existing)
        fail("That ID is already in use.");
      if (
        request.mode === "edit" &&
        (!existing || existing.kind !== request.kind)
      )
        fail("Definition no longer exists.", 409);
      const patch = {};
      for (const key of allowed[request.kind])
        if (Object.hasOwn(request.fields ?? {}, key))
          patch[key] = request.fields[key];
      if ("body" in patch && typeof patch.body !== "string")
        fail("Body must be Markdown text.");
      if (request.kind === "object" && patch.properties) {
        if (!Array.isArray(patch.properties))
          fail("Properties must be a list.");
        patch.properties = patch.properties.map((p) => {
          fieldIdentifier(p.id);
          const old = existing?.properties.find((old) => old.id === p.id) ?? {};
          const merged = { ...old, ...p };
          if (merged.ref)
            for (const key of [
              "title",
              "type",
              "description",
              "options",
              "unit",
            ])
              delete merged[key];
          else delete merged.ref;
          return merged;
        });
      }
      if (request.kind === "source" && existing && "object" in patch && patch.object !== existing.object)
        fail("A source file belongs to one object.");
      if (existing) {
        updateDoc(existing, patch);
        if (request.kind === "tool" && workspaceLayout(root).version === 2) {
          const target = `${resourceFolder(root, patch.resource_type ?? existing.resource_type)}/${existing.source.split("/").at(-1)}`;
          if (target !== existing.source) {
            if (existsSync(safePath(stage, target))) fail("That resource file already exists.");
            const raw = changed.get(existing.source);
            const match = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
            const yaml = parseDocument(match[1]);
            const sources = yaml.toJS().sources;
            if (Array.isArray(sources)) yaml.set("sources", sources.map(s => typeof s === "string" && /^(\.\.?\/)/.test(s) ? rebaseLink(s, existing.source, target) : s));
            write(target, `---\n${yaml.toString()}---\n${rebaseMarkdownLinks(match[2], existing.source, target)}`);
            rmSync(safePath(stage, existing.source));
            changed.set(existing.source, null);
          }
        }
      }
      else {
        const base = ["tool", "person", "agent"].includes(request.kind)
          ? ""
          : "business-map/";
        if (request.kind === "source" && request.id !== `source.${patch.object}`)
          fail("Source IDs are source.<object ID>.");
        const source = request.kind === "source"
          ? `intelligence/sources/${patch.object}.md`
          : workspacePath(root,
          request.kind === "process"
            ? `processes/${request.id}/process.md`
            : request.kind === "tool"
              ? `${resourceFolder(root, patch.resource_type)}/${request.id}.md`
              : `${base}${folders[request.kind]}/${request.id}.md`);
        const { body = "", ...fields } = patch;
        const data = {
          schema_version: 1,
          id: request.id,
          kind: request.kind,
          ...(request.kind === "process"
            ? {
                definition_stage: "discovery",
                object: null,
                state_property: null,
                related_objects: [],
                people: [],
                tools: [],
                entry: null,
                steps: [],
                transitions: [],
                sipoc: {
                  suppliers: [],
                  inputs: [],
                  outputs: [],
                  customers: [],
                },
                trigger: { kind: "manual", description: "" },
              }
            : {}),
          ...fields,
          ...(request.kind === "agent" ? { role: "specialist", origin: request.origin === "system" ? "system" : "user", group: fields.group ?? null, processes: fields.processes ?? [], tools: fields.tools ?? [] } : {}),
          status: request.kind === "agent" && request.origin !== "system" ? fields.status ?? "draft" : "draft",
          owner: request.kind === "agent" ? fields.owner ?? null : null,
          updated: new Date().toISOString().slice(0, 10),
          sources: [],
        };
        if (existsSync(safePath(stage, source)))
          fail("That file already exists.");
        write(source, `---\n${stringify(data)}---\n\n${body.trim()}\n`);
        if (request.kind === "object") {
          const path = ".control-station/views/business-map.json";
          const view = JSON.parse(readFileSync(join(stage, path), "utf8"));
          const n = current.objects.filter(
            (o) => o.group === patch.group,
          ).length;
          view.objects[request.id] = {
            x: 24 + (n % 2) * 272,
            y: 80 + Math.floor(n / 2) * 172,
          };
          write(path, JSON.stringify(view, null, 2) + "\n");
        }
      }
      if (request.kind === "tool" && request.processes !== undefined) {
        const ids = request.processes;
        if (!Array.isArray(ids) || new Set(ids).size !== ids.length)
          fail("Processes must be a list of unique process IDs.");
        const processDocs = current.documents.filter(
          (d) => d.kind === "process",
        );
        if (!ids.every((id) => processDocs.some((d) => d.id === id)))
          fail("Choose existing processes.");
        for (const doc of processDocs) {
          const old = doc.tools ?? [];
          const has = old.includes(request.id),
            selected = ids.includes(doc.id);
          if (has !== selected)
            updateDoc(doc, {
              tools: selected
                ? [...old, request.id]
                : old.filter((id) => id !== request.id),
            });
        }
      }
      if (request.kind === "property" && request.attach) {
        bind(
          request.attach.object,
          {
            id: fieldIdentifier(request.attach.id),
            ref: request.id,
            required: !!request.attach.required,
            primary_key: false,
          },
          "create",
        );
      }
    }
    const candidate = readBrain(stage);
    if (readBrain(root).revision !== request.revision)
      fail(
        "The files changed during validation. Reopen the latest definition before saving.",
        409,
      );
    const originals = new Map(
      [...changed.keys()].map((path) => [
        path,
        existsSync(safePath(root, path))
          ? readFileSync(safePath(root, path), "utf8")
          : null,
      ]),
    );
    try {
      for (const [path, raw] of changed) {
        const file = safePath(root, path);
        if (raw === null) { rmSync(file); continue; }
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file + ".save-tmp", raw);
        renameSync(file + ".save-tmp", file);
      }
    } catch (error) {
      for (const [path, raw] of originals) {
        const file = safePath(root, path);
        if (raw === null) rmSync(file, { force: true });
        else writeFileSync(file, raw);
        rmSync(file + ".save-tmp", { force: true });
      }
      throw error;
    }
    if (request.kind === "source") {
      const now = Date.now();
      for (const [path, saved] of recentSourceWrites)
        if (saved.until < now) recentSourceWrites.delete(path);
      for (const [path, raw] of changed)
        if (raw !== null)
          recentSourceWrites.set(safePath(root, path), { until: now + 5000, raw });
    }
    return {
      id: savedId,
      revision: candidate.revision,
      files: [...changed.keys()],
    };
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

export function saveCompanyDefinition(request, resolveRoot = companyRoot) {
  return saveDefinition(request, resolveRoot(request.company));
}

export function brainMiddleware(req, res, next) {
  const url = new URL(req.url ?? "/", "http://localhost");
  const path = url.pathname;
  if (
    path !== "/api/companies" &&
    path !== "/api/brain" &&
    !path.startsWith("/api/brain/")
  )
    return next();
  const send = (status, payload) => {
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify(payload));
  };
  const host = req.headers.host ?? "";
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host))
    return send(403, { error: "Local workspace access only." });
  if (path === "/api/companies") {
    if (req.method !== "GET")
      return send(405, { error: "Method not allowed." });
    try {
      return send(200, listCompanies());
    } catch (error) {
      return send(400, { error: error.message });
    }
  }
  if (path === "/api/brain" || path === "/api/brain/snapshot") {
    if (req.method !== "GET")
      return send(405, { error: "Method not allowed." });
    try {
      const company = url.searchParams.get("company");
      return send(200, { ...readBrain(companyRoot(company)), company });
    } catch (error) {
      return send(400, { error: error.message });
    }
  }
  if (!["/api/brain/save", "/api/brain/work"].includes(path) || req.method !== "POST")
    return send(404, { error: "Not found." });
  let origin;
  try {
    origin = new URL(req.headers.origin);
  } catch {
    return send(403, { error: "Same-origin requests required." });
  }
  if (
    origin.host !== host ||
    origin.protocol !== "http:" ||
    !req.headers["content-type"]?.startsWith("application/json")
  )
    return send(403, { error: "Same-origin JSON requests required." });
  let body = "",
    tooLarge = false;
  req.on("data", (chunk) => {
    body += chunk;
    if (body.length > 1024 * 1024) {
      tooLarge = true;
      body = "";
    }
  });
  req.on("end", () => {
    if (tooLarge) return send(413, { error: "Definition is too large." });
    try {
      const request = JSON.parse(body);
      const root = companyRoot(request.company);
      const result = path === "/api/brain/work" ? saveWork(request, root) : saveCompanyDefinition(request);
      if (request.company === "footwear-example") compileBrain();
      else
        compileBrain(root, join(root, ".control-station/generated/brain.json"));
      send(200, result);
    } catch (error) {
      send(error.status ?? 400, { error: error.message });
    }
  });
}
