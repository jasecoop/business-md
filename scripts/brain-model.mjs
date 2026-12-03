import { compileAgents } from "./agent-profiles.mjs";
import { validateReferences } from "../src/lib/entity-references.mjs";
import { parseDocument } from "yaml";
import { compileDirectory } from "./directory-model.mjs";
import { compileProcesses } from "./process-model.mjs";
import { compileOverview } from "./overview-model.mjs";
const types = [
  "text",
  "number",
  "integer",
  "decimal",
  "boolean",
  "date",
  "datetime",
  "enum",
];
const kinds = [
  "group",
  "object",
  "property",
  "relationship",
  "action",
  "process",
  "process-step",
  "tool",
  "person",
  "overview",
  "agent",
  "source",
];
function assert(ok, context, message) {
  if (!ok) throw new Error(`${context}: ${message}`);
}
const text = (value) => typeof value === "string" && value.trim().length > 0;
const list = (value, context) => {
  assert(Array.isArray(value), context, "expected a list");
  return value;
};
function propertyType(p, context) {
  assert(
    types.includes(p.type),
    context,
    `unsupported property type ${p.type}`,
  );
  if (p.type === "enum")
    assert(
      Array.isArray(p.options) && p.options.length && p.options.every(text),
      context,
      "enum requires nonempty text options",
    );
}
export function compileDocuments(files, view) {
  const documents = files.map(({ source, raw }) => {
    const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)([\s\S]*)$/);
    assert(match, source, "expected YAML frontmatter");
    const parsed = parseDocument(match[1], {
      uniqueKeys: true,
      schema: "core",
    });
    assert(
      !parsed.errors.length,
      source,
      parsed.errors.map((e) => e.message).join("; "),
    );
    const data = parsed.toJS({ maxAliasCount: 0 });
    assert(
      data && typeof data === "object" && !Array.isArray(data),
      source,
      "frontmatter must be a mapping",
    );
    assert(data.schema_version === 1, source, "unsupported schema_version");
    for (const key of ["id", "kind", "title", "summary", "updated"])
      assert(text(data[key]), `${source}.${key}`, "required text field");
    assert(/^[a-z][a-z0-9.-]*$/.test(data.id), source, "invalid stable ID");
    assert(kinds.includes(data.kind), source, `unsupported kind ${data.kind}`);
    assert(
      ["draft", "active", "archived"].includes(data.status),
      source,
      "invalid status",
    );
    assert(
      data.owner === null || text(data.owner),
      source,
      "owner must be a reference or null",
    );
    assert(
      data.status !== "active" || text(data.owner),
      source,
      "active definitions need an owner",
    );
    assert(Array.isArray(data.sources), source, "sources must be a list");
    return { ...data, source, body: match[2].trim(), raw };
  });
  const byId = new Map();
  for (const doc of documents) {
    assert(!byId.has(doc.id), doc.source, `duplicate ID ${doc.id}`);
    byId.set(doc.id, doc);
  }
  function ref(id, kind, context) {
    const doc = byId.get(id);
    assert(doc?.kind === kind, context, `unknown ${kind} reference ${id}`);
    return doc;
  }
  const ofKind = (kind) => documents.filter((d) => d.kind === kind);
  const shared = ofKind("property");
  for (const p of shared)
    propertyType({ type: p.data_type, options: p.options }, p.source);
  const point = (p, context) =>
    assert(
      p && Number.isFinite(p.x) && Number.isFinite(p.y),
      context,
      "invalid view position",
    );
  const groups = ofKind("group").map((g) => {
    assert(
      /^#[0-9a-f]{6}$/i.test(g.color) && /^#[0-9a-f]{6}$/i.test(g.tint),
      g.source,
      "expected hex colours",
    );
    const layout = view.groups[g.id];
    point(layout?.position, g.source);
    assert(
      layout.width > 0 && layout.height > 0,
      g.source,
      "invalid group dimensions",
    );
    return { id: g.id, name: g.title, color: g.color, tint: g.tint, ...layout };
  });
  const objects = ofKind("object").map((o) => {
    ref(o.group, "group", o.source);
    point(view.objects[o.id], o.source);
    const seen = new Set();
    const properties = list(o.properties, o.source).map((p) => {
      assert(
        p && text(p.id) && !seen.has(p.id),
        o.source,
        "missing or duplicate property ID",
      );
      seen.add(p.id);
      assert(
        typeof p.required === "boolean",
        `${o.source}.${p.id}`,
        "required must be boolean",
      );
      assert(
        p.primary_key === undefined || typeof p.primary_key === "boolean",
        o.source,
        "primary_key must be boolean",
      );
      let definition = p,
        definitionId = `${o.id}.${p.id}`,
        propertySource = o.source;
      if (p.ref) {
        definition = ref(p.ref, "property", o.source);
        for (const key of ["type", "title", "options", "unit", "description"])
          assert(
            !(key in p),
            o.source,
            `shared binding cannot override ${key}`,
          );
        definitionId = definition.id;
        propertySource = definition.source;
      }
      const resolved = {
        id: p.id,
        name: definition.title,
        type: p.ref ? definition.data_type : p.type,
        required: p.required,
        primaryKey: p.primary_key ?? false,
        definitionId,
        shared: !!p.ref,
        source: propertySource,
        description: definition.description ?? definition.summary ?? "",
        options: definition.options ?? [],
        unit: definition.unit ?? "",
      };
      assert(text(resolved.name), o.source, "property needs a title");
      propertyType(resolved, `${o.source}.${p.id}`);
      assert(
        !resolved.primaryKey || resolved.required,
        o.source,
        "primary key must be required",
      );
      return resolved;
    });
    assert(
      properties.filter((p) => p.primaryKey).length === 1,
      o.source,
      "exactly one primary key required",
    );
    return {
      id: o.id,
      name: o.title,
      group: o.group,
      description: o.summary,
      primary: o.primary !== false,
      properties,
      position: view.objects[o.id],
      source: o.source,
    };
  });
  function property(objectId, propertyId, context) {
    ref(objectId, "object", context);
    const p = objects
      .find((o) => o.id === objectId)
      .properties.find((p) => p.id === propertyId);
    assert(p, context, `unknown property ${objectId}.${propertyId}`);
    return p;
  }
  const relationships = ofKind("relationship").map((r) => {
    ref(r.from, "object", r.source);
    ref(r.to, "object", r.source);
    assert(
      ["one-to-one", "one-to-many", "many-to-one", "many-to-many"].includes(
        r.cardinality,
      ),
      r.source,
      "invalid cardinality",
    );
    const b = r.backing;
    assert(
      b &&
        ((b.object === r.from && b.target_object === r.to) ||
          (b.object === r.to && b.target_object === r.from)),
      r.source,
      "backing objects must match relationship endpoints",
    );
    const field = property(b.object, b.property, r.source),
      target = property(b.target_object, b.target_property, r.source);
    assert(
      field.type === target.type && target.primaryKey,
      r.source,
      "backing reference must match target primary key type",
    );
    if (r.cardinality === "one-to-many")
      assert(
        b.object === r.to,
        r.source,
        "one-to-many backing field must belong to the target",
      );
    if (r.cardinality === "many-to-one")
      assert(
        b.object === r.from,
        r.source,
        "many-to-one backing field must belong to the source",
      );
    return {
      id: r.id,
      from: r.from,
      to: r.to,
      label: r.title,
      cardinality: r.cardinality,
      backing: b,
      description: r.summary,
      body: r.body,
      source: r.source,
      status: r.status,
    };
  });
  const actions = ofKind("action").map((a) => {
    ref(a.object, "object", a.source);
    assert(
      a.review === "human",
      a.source,
      "prototype actions require human review",
    );
    const seen = new Set();
    for (const p of list(a.parameters, a.source)) {
      assert(
        text(p.id) && text(p.title) && !seen.has(p.id),
        a.source,
        "invalid or duplicate parameter",
      );
      seen.add(p.id);
      propertyType(p, a.source);
      assert(
        typeof p.required === "boolean",
        a.source,
        "parameter required must be boolean",
      );
      if (p.min_length !== undefined)
        assert(
          Number.isInteger(p.min_length) &&
            p.min_length >= 0 &&
            p.type === "text",
          a.source,
          "invalid min_length",
        );
    }
    for (const [field, valueKey] of [
      ["preconditions", "equals"],
      ["effects", "set"],
    ]) {
      assert(
        list(a[field], a.source).length,
        a.source,
        `${field} cannot be empty`,
      );
      for (const entry of a[field]) {
        const p = property(a.object, entry.property, a.source),
          value = entry[valueKey];
        assert(value !== undefined, a.source, `missing ${valueKey}`);
        assert(
          p.type === "boolean"
            ? typeof value === "boolean"
            : ["number", "integer", "decimal"].includes(p.type)
              ? typeof value === "number" &&
                Number.isFinite(value) &&
                (p.type !== "integer" || Number.isInteger(value))
              : typeof value === "string",
          a.source,
          `invalid value for ${entry.property}`,
        );
        if (p.type === "enum")
          assert(
            p.options.includes(value),
            a.source,
            `invalid enum value for ${entry.property}`,
          );
      }
    }
    assert(
      list(a.checks, a.source).every(text),
      a.source,
      "checks must be text",
    );
    return {
      id: a.id,
      name: a.title,
      description: a.summary,
      object: a.object,
      review: a.review,
      parameters: a.parameters,
      preconditions: a.preconditions,
      effects: a.effects,
      checks: a.checks,
      body: a.body,
      source: a.source,
      status: a.status,
    };
  });
  validateReferences(documents, objects);
  const { tools, people } = compileDirectory(documents, groups);
  const processes = compileProcesses(
    documents,
    objects,
    actions,
    tools,
    people,
  );
  const propertyMap = new Map(
    shared.map((p) => [
      p.id,
      {
        id: p.id,
        name: p.title,
        type: p.data_type,
        description: p.summary,
        source: p.source,
        shared: true,
        usedBy: [],
      },
    ]),
  );
  for (const o of objects)
    for (const p of o.properties) {
      if (!propertyMap.has(p.definitionId))
        propertyMap.set(p.definitionId, {
          id: p.definitionId,
          name: p.name,
          type: p.type,
          description: p.description,
          source: p.source,
          shared: p.shared,
          usedBy: [],
        });
      propertyMap.get(p.definitionId).usedBy.push({
        object: o.id,
        property: p.id,
        required: p.required,
        primaryKey: p.primaryKey,
      });
    }
  groups.sort(
    (a, b) =>
      Object.keys(view.groups).indexOf(a.id) -
      Object.keys(view.groups).indexOf(b.id),
  );
  objects.sort(
    (a, b) =>
      Object.keys(view.objects).indexOf(a.id) -
      Object.keys(view.objects).indexOf(b.id),
  );
  const intelligence = compileSources(ofKind("source"), objects);
  const index = documents.map((d) => ({
    id: d.id,
    kind: d.kind,
    title: d.title,
    summary: d.summary,
    path: d.source,
    status: d.status,
  }));
  const overviewDocuments = documents.filter((d) => d.kind === "overview");
  assert(
    overviewDocuments.length <= 1 &&
      overviewDocuments.every((d) => d.source === "overview.md"),
    "overview",
    "use a single company-root overview.md",
  );
  const brain = {
    overview: compileOverview(overviewDocuments[0], processes, people),
    presentation: {
      layoutRevision: String(view.layout_revision ?? "1"),
      notice: typeof view.notice === "string" ? view.notice : "",
      initialMinZoom:
        typeof view.initial_min_zoom === "number" &&
        view.initial_min_zoom >= 0.1 &&
        view.initial_min_zoom <= 2
          ? view.initial_min_zoom
          : undefined,
    },
    index,
    groups,
    objects,
    relationships,
    actions,
    processes,
    tools,
    people,
    agents: compileAgents(documents, groups, processes, tools),
    properties: [...propertyMap.values()],
    intelligence,
    documents,
  };
  return brain;
}

// Intelligence sources: per object, which connected tool holds the real
// record and what AI reads there. Instructions only; no company data.
const toolId = (value) =>
  typeof value === "string" && /^[A-Za-z0-9_.-]{1,150}$/.test(value);
function sourceEntry(entry, context) {
  assert(
    entry && typeof entry === "object" && !Array.isArray(entry),
    context,
    "expected a tool and what AI reads there",
  );
  assert(toolId(entry.tool), context, "tool must be a connected tool ID");
  assert(text(entry.reads), context, "reads must describe what AI reads");
  return { tool: entry.tool, reads: entry.reads.trim() };
}
export function compileSources(documents, objects) {
  const seen = new Set();
  const sources = documents.map((d) => {
    const object = objects.find((o) => o.id === d.object);
    assert(object, d.source, `unknown object reference ${d.object}`);
    assert(!seen.has(d.object), d.source, `${d.object} already has sources`);
    seen.add(d.object);
    const primary =
      d.primary == null ? null : sourceEntry(d.primary, `${d.source}.primary`);
    const also = list(d.also ?? [], `${d.source}.also`).map((e, i) =>
      sourceEntry(e, `${d.source}.also[${i}]`),
    );
    const tools = also.map((e) => e.tool);
    assert(
      new Set(tools).size === tools.length &&
        (!primary || !tools.includes(primary.tool)),
      d.source,
      "each tool appears once",
    );
    const suggested = list(d.suggested ?? [], `${d.source}.suggested`).map(
      (e, i) => {
        const context = `${d.source}.suggested[${i}]`;
        assert(
          ["primary", "also"].includes(e?.role),
          context,
          "role must be primary or also",
        );
        assert(
          e.reason === undefined || typeof e.reason === "string",
          context,
          "reason must be text",
        );
        return {
          ...sourceEntry(e, context),
          role: e.role,
          reason: e.reason ?? "",
        };
      },
    );
    return {
      id: d.id,
      object: d.object,
      primary,
      also,
      suggested,
      notes: d.body,
      source: d.source,
      updated: d.updated,
    };
  });
  return { sources };
}
