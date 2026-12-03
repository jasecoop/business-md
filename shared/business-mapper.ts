import { z } from "zod";

const text = z.string().trim().min(1).max(4000);
const id = z.string().regex(/^[a-z][a-z0-9.-]{0,79}$/);
const fieldId = z.string().regex(/^[a-z][a-z0-9_.-]{0,79}$/);
const dataType = z.enum([
  "text",
  "number",
  "integer",
  "decimal",
  "boolean",
  "date",
  "datetime",
  "enum",
]);
const evidence = z.array(id).min(1).max(30);
const definition = { id, title: text, summary: text, evidence };
const scalar = z.union([
  z.string().max(4000),
  z.number().finite(),
  z.boolean(),
]);
const property = z.strictObject({
  id: fieldId,
  title: text,
  description: text,
  type: dataType,
  required: z.boolean(),
  primary_key: z.boolean(),
  options: z.array(text).max(100),
  unit: z.string().max(100),
  evidence,
  sourceMapping: text,
  derived: z.string().max(4000),
});
export const mapperInputSchema = z.strictObject({
  purpose: z.string().max(4000),
  business: z.string().max(6000),
  questions: z.array(text).max(10),
  sources: z
    .array(
      z.strictObject({
        id,
        name: z.string().trim().min(1).max(180),
        kind: z.enum(["file", "mcp", "agent2kb"]),
        content: z.string().max(150000),
        tool: z.string().max(200),
      }),
    )
    .max(30),
});
export const ontologySchema = z.strictObject({
  version: z.literal(1),
  summary: text,
  groups: z
    .array(z.strictObject({ id, title: text, summary: text }))
    .min(1)
    .max(12),
  evidence: z
    .array(z.strictObject({ id, sourceId: id, locator: text, excerpt: text }))
    .min(1)
    .max(300),
  objects: z
    .array(
      z.strictObject({
        ...definition,
        group: id,
        primary: z.boolean(),
        owner: z.string().max(200),
        identity: text,
        access: text,
        properties: z.array(property).min(1).max(40),
      }),
    )
    .min(1)
    .max(60),
  links: z
    .array(
      z.strictObject({
        ...definition,
        from: id,
        to: id,
        cardinality: z.enum(["one-to-one", "one-to-many", "many-to-one"]),
        backing: z.strictObject({
          object: id,
          property: fieldId,
          target_object: id,
          target_property: fieldId,
        }),
      }),
    )
    .max(120),
  actions: z
    .array(
      z.strictObject({
        ...definition,
        object: id,
        owner: z.string().max(200),
        permission: text,
        parameters: z
          .array(
            z.strictObject({
              id: fieldId,
              title: text,
              type: dataType,
              required: z.boolean(),
              options: z.array(text).max(100),
            }),
          )
          .max(30),
        preconditions: z
          .array(z.strictObject({ property: fieldId, equals: scalar }))
          .min(1)
          .max(30),
        effects: z
          .array(z.strictObject({ property: fieldId, set: scalar }))
          .min(1)
          .max(30),
        checks: z.array(text).min(1).max(30),
        implementation: text,
      }),
    )
    .max(60),
  workflows: z
    .array(
      z.strictObject({
        title: text,
        objects: z.array(id).min(1).max(30),
        description: text,
      }),
    )
    .min(1)
    .max(20),
  competency: z
    .array(
      z.strictObject({
        question: text,
        answer: text,
        objects: z.array(id).min(1).max(30),
        evidence,
      }),
    )
    .min(1)
    .max(10),
  navigation: z
    .array(
      z.strictObject({
        title: text,
        objects: z.array(id).min(1).max(30),
        purpose: text,
      }),
    )
    .min(1)
    .max(12),
  questions: z
    .array(z.strictObject({ question: text, blocking: z.boolean() }))
    .max(50),
});
export type MapperInput = z.infer<typeof mapperInputSchema>;
export type Ontology = z.infer<typeof ontologySchema>;
export type MapperSession = {
  company: string;
  revision: string;
  baseRevision: string;
  input: MapperInput;
  run: string | null;
  draft: Ontology | null;
  published: string | null;
};
export const propertyDefinitionId = (object: string, field: string) =>
  `${object}.${field.replaceAll("_", "-")}`;
export const emptyInput = (): MapperInput => ({
  purpose: "",
  business: "",
  questions: [],
  sources: [],
});
export function mapperError(message: string, status = 400): never {
  throw Object.assign(new Error(message), { status });
}
export function parseInput(value: unknown): MapperInput {
  const parsed = mapperInputSchema.safeParse(value);
  if (!parsed.success)
    mapperError(
      parsed.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; "),
    );
  const input = parsed.data;
  if (new Set(input.sources.map((s) => s.id)).size !== input.sources.length)
    mapperError("Source IDs must be unique.");
  if (new TextEncoder().encode(JSON.stringify(input)).length > 600000)
    mapperError("Sources exceed the 600 KB session limit.", 413);
  for (const source of input.sources) {
    if (source.id === "business-brief")
      mapperError("business-brief is reserved for the user brief.");
    if (source.kind === "file" && !source.content.trim())
      mapperError(`${source.name}: file is empty.`);
    if (source.kind !== "file" && !source.tool)
      mapperError(`${source.name}: select a connected tool.`);
  }
  return input;
}
export function validateOntology(value: unknown, input: MapperInput): Ontology {
  const parsed = ontologySchema.safeParse(value);
  if (!parsed.success)
    mapperError(
      parsed.error.issues
        .slice(0, 12)
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; "),
    );
  const draft = parsed.data;
  if (new TextEncoder().encode(JSON.stringify(draft)).length > 900000)
    mapperError(
      "The ontology draft exceeds 900 KB. Reduce repeated evidence or split the scope.",
      413,
    );
  const definitionCount =
    draft.groups.length +
    draft.objects.length +
    draft.links.length +
    draft.actions.length +
    draft.objects.reduce((n, o) => n + o.properties.length, 0);
  if (definitionCount > 400)
    mapperError(
      "Keep this mapping run within 400 definitions, including properties.",
    );

  const unique = (values: string[], label: string) => {
    if (new Set(values).size !== values.length)
      mapperError(`${label}: duplicate IDs.`);
  };
  unique(
    [...draft.groups, ...draft.objects, ...draft.links, ...draft.actions]
      .map((d) => d.id)
      .concat(
        draft.objects.flatMap((o) =>
          o.properties.map((p) => propertyDefinitionId(o.id, p.id)),
        ),
      ),
    "Definitions",
  );
  unique(
    draft.evidence.map((e) => e.id),
    "Evidence",
  );
  const sources = new Map(input.sources.map((s) => [s.id, s]));
  sources.set("business-brief", {
    id: "business-brief",
    name: "Business brief",
    kind: "file",
    content: [input.business, input.purpose, ...input.questions].join("\n"),
    tool: "",
  });
  const evidenceIds = new Set(draft.evidence.map((e) => e.id));
  for (const e of draft.evidence) {
    const source = sources.get(e.sourceId);
    if (!source)
      mapperError(`Evidence ${e.id} references an unselected source.`);
    if (source.kind === "file" && !source.content.includes(e.excerpt))
      mapperError(`Evidence ${e.id}: excerpt is absent from its source.`);
  }
  const checkEvidence = (refs: string[]) =>
    refs.forEach((ref) => {
      if (!evidenceIds.has(ref)) mapperError(`Unknown evidence ${ref}.`);
    });
  const objects = new Map(draft.objects.map((o) => [o.id, o]));
  const checkObjects = (refs: string[]) =>
    refs.forEach((ref) => {
      if (!objects.has(ref)) mapperError(`Unknown object ${ref}.`);
    });
  const primaries = draft.objects.filter((o) => o.primary).length;
  if (!primaries || primaries > 20)
    mapperError("Choose 1–20 primary objects for the high-level map.");
  for (const o of draft.objects) {
    if (!draft.groups.some((g) => g.id === o.group))
      mapperError(`${o.title}: unknown group.`);
    unique(
      o.properties.map((p) => p.id),
      o.title,
    );
    if (
      o.properties.filter((p) => p.primary_key && p.required).length !== 1 ||
      o.properties.filter((p) => p.primary_key).length !== 1
    )
      mapperError(`${o.title}: exactly one required primary key is needed.`);
    checkEvidence(o.evidence);
    for (const p of o.properties) {
      checkEvidence(p.evidence);
      if (p.type === "enum" && !p.options.length)
        mapperError(`${o.title}.${p.id}: enum options are required.`);
    }
  }
  for (const l of draft.links) {
    checkObjects([l.from, l.to]);
    checkEvidence(l.evidence);
    const b = l.backing;
    if (!(
      (b.object === l.from && b.target_object === l.to) ||
      (b.object === l.to && b.target_object === l.from)
    ))
      mapperError(`${l.title}: backing must match endpoints.`);
    const field = objects
      .get(b.object)
      ?.properties.find((p) => p.id === b.property);
    const target = objects
      .get(b.target_object)
      ?.properties.find((p) => p.id === b.target_property);
    if (!field || !target?.primary_key || field.type !== target.type)
      mapperError(
        `${l.title}: backing must reference a compatible primary key.`,
      );
    if (
      (l.cardinality === "one-to-many" && b.object !== l.to) ||
      (l.cardinality === "many-to-one" && b.object !== l.from)
    )
      mapperError(`${l.title}: reference field must belong to the many side.`);
  }
  for (const a of draft.actions) {
    checkObjects([a.object]);
    checkEvidence(a.evidence);
    unique(
      a.parameters.map((p) => p.id),
      a.title,
    );
    for (const p of a.parameters)
      if (p.type === "enum" && !p.options.length)
        mapperError(`${a.title}: enum parameter needs options.`);
    for (const rule of [
      ...a.preconditions.map((r) => ({
        property: r.property,
        value: r.equals,
      })),
      ...a.effects.map((r) => ({ property: r.property, value: r.set })),
    ]) {
      const p = objects
        .get(a.object)!
        .properties.find((p) => p.id === rule.property);
      if (
        !p ||
        (p.type === "boolean"
          ? typeof rule.value !== "boolean"
          : ["number", "integer", "decimal"].includes(p.type)
            ? typeof rule.value !== "number" ||
              (p.type === "integer" && !Number.isInteger(rule.value))
            : typeof rule.value !== "string") ||
        (p.type === "enum" && !p.options.includes(String(rule.value)))
      )
        mapperError(`${a.title}: invalid action value for ${rule.property}.`);
      if (p.primary_key && a.effects.some((e) => e.property === p.id))
        mapperError(`${a.title}: actions must not change stable identity.`);
    }
  }
  for (const section of [
    ...draft.workflows,
    ...draft.navigation,
    ...draft.competency,
  ])
    checkObjects(section.objects);
  for (const c of draft.competency) checkEvidence(c.evidence);
  if (
    input.questions.some((q) => !draft.competency.some((c) => c.question === q))
  )
    mapperError("Walk through every business question from the brief.");
  return draft;
}

export function changeSession(
  session: MapperSession,
  operation: string,
  body: Record<string, unknown>,
  baseRevision: string,
): MapperSession {
  if (body.revision !== session.revision)
    mapperError(
      "This mapping session changed. Reload it before saving; keep a copy of your edits.",
      409,
    );
  if (operation === "save")
    return {
      ...session,
      revision: crypto.randomUUID(),
      input: parseInput(body.input),
      run: null,
      draft: null,
      published: null,
      baseRevision,
    };
  if (operation === "start") {
    if (
      !session.input.purpose.trim() ||
      !session.input.business.trim() ||
      !session.input.questions.length
    )
      mapperError(
        "Describe the business, the purpose and at least one business question first.",
      );
    return {
      ...session,
      revision: crypto.randomUUID(),
      baseRevision,
      run: crypto.randomUUID(),
      draft: null,
      published: null,
    };
  }
  if (operation === "draft") {
    if (!session.run || body.run !== session.run || session.published)
      mapperError(
        "Start a mapping run first, or refresh the agent brief.",
        409,
      );
    if (baseRevision !== session.baseRevision)
      mapperError("The Business Map changed. Start a fresh mapping run.", 409);
    return {
      ...session,
      revision: crypto.randomUUID(),
      draft: validateOntology(body.draft, session.input),
    };
  }
  mapperError("Unknown mapping operation.");
}
