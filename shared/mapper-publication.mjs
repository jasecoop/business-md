import { stringify } from "yaml";
import { z } from "zod";
import { compileDocuments } from "../scripts/brain-model.mjs";
import {
  mapperError,
  ontologySchema,
  validateOntology,
  propertyDefinitionId,
} from "./business-mapper.ts";
import { mapperMethod } from "./mapper-method.mjs";

export function mapperPacket(session, brain) {
  if (!session.run || session.published)
    mapperError("Start a mapping run in Business Mapper first.", 409);
  return {
    company: session.company,
    revision: session.revision,
    run: session.run,
    baseRevision: session.baseRevision,
    input: session.input,
    instructions: mapperMethod,
    schema: z.toJSONSchema(ontologySchema),
    existing: brain.documents.map(({ raw, source }) => ({ source, raw })),
    submission:
      "Return the ontology JSON for import, or call submit_business_mapper_draft with company, revision, run and draft. Publication is a separate human review step in the wizard.",
  };
}

export function publication(
  session,
  brain,
  date = new Date().toISOString().slice(0, 10),
) {
  if (!session.run || !session.draft || session.published)
    mapperError("A current, unpublished ontology draft is required.", 409);
  if (brain.revision !== session.baseRevision)
    mapperError(
      "The Business Map changed. Start a fresh run before publishing.",
      409,
    );
  const d = validateOntology(session.draft, session.input);
  if (d.questions.some((q) => q.blocking))
    mapperError("Resolve blocking questions before creating Markdown.");
  const existing = new Map(brain.documents.map((doc) => [doc.id, doc]));
  const files = {};
  let fileBytes = 0;
  const changes = [];
  const paths = {
    group: "groups",
    object: "objects",
    property: "properties",
    relationship: "relationships",
    action: "actions",
  };
  const evidenceText = (ids) =>
    ids
      .map((id) => {
        const e = d.evidence.find((e) => e.id === id);
        return `- ${id}: ${e.sourceId}, ${e.locator}\n  > ${e.excerpt.replaceAll("\n", "\n  > ")}`;
      })
      .join("\n");
  function document(kind, definition, fields, body, refs = []) {
    const old = existing.get(definition.id);
    if (old && old.kind !== kind)
      mapperError(
        `${definition.id} already names a ${old.kind}; choose the correct canonical ID.`,
      );
    const folder = brain.layoutVersion === 2
      ? `processes/${kind === "group" ? "departments" : kind === "relationship" ? "links" : paths[kind]}`
      : `business-map/${paths[kind]}`;
    const path = old?.source ?? `${folder}/${definition.id}.md`;
    // Only compiler-owned canonical paths may be updated, never arbitrary model paths.
    if (
      !/^(?:business-map\/(?:groups|objects|properties|relationships|actions)|processes\/(?:departments|objects|properties|links|actions))\/[a-z][a-z0-9_.-]*\.md$/.test(
        path,
      )
    )
      mapperError(`Unsupported canonical path for ${definition.id}.`);
    const {
      raw: _raw,
      source: _source,
      body: oldBody,
      ...metadata
    } = old ?? {};
    const data = {
      ...metadata,
      schema_version: 1,
      id: definition.id,
      kind,
      title: definition.title,
      summary: definition.summary,
      status: "draft",
      owner: old?.owner ?? null,
      updated: date,
      sources: [
        ...new Set([
          ...(old?.sources ?? []),
          ...refs.map((id) => `business-mapper/${session.run}/report.md#${id}`),
        ]),
      ],
      ...fields,
    };
    const marker = "\n\n## Business Mapper review\n";
    const preserved = oldBody?.split(marker)[0] ?? "";
    files[path] =
      `---\n${stringify(data)}---\n\n${preserved}${marker}${body}${refs.length ? "\n\n### Evidence\n\n" + evidenceText(refs) : ""}\n`;
    fileBytes += new TextEncoder().encode(files[path]).length;
    if (fileBytes > 4000000)
      mapperError(
        "Generated Markdown exceeds 4 MB. Reduce repeated evidence or split the scope.",
        413,
      );
    changes.push({
      path,
      operation: old ? "update" : "create",
      title: definition.title,
      kind,
    });
  }
  const colors = ["#527569", "#47708d", "#8b6c45", "#766694", "#946375"];
  const view = {
    layout_revision: brain.presentation?.layoutRevision ?? "1",
    notice: brain.presentation?.notice ?? "",
    ...(brain.presentation?.initialMinZoom === undefined
      ? {}
      : { initial_min_zoom: brain.presentation.initialMinZoom }),
    groups: Object.fromEntries(
      brain.groups.map((g) => [
        g.id,
        { position: g.position, width: g.width, height: g.height },
      ]),
    ),
    objects: Object.fromEntries(brain.objects.map((o) => [o.id, o.position])),
  };
  for (const [i, g] of d.groups.entries()) {
    const old = existing.get(g.id);
    document(
      "group",
      g,
      {
        color: old?.color ?? colors[i % colors.length],
        tint: old?.tint ?? "#f1f5f2",
      },
      g.summary,
    );
    if (!view.groups[g.id])
      view.groups[g.id] = {
        position: { x: Object.keys(view.groups).length * 800, y: 0 },
        width: 740,
        height: 540,
      };
  }
  for (const o of d.objects) {
    for (const p of o.properties)
      document(
        "property",
        {
          id: propertyDefinitionId(o.id, p.id),
          title: p.title,
          summary: p.description,
        },
        {
          data_type: p.type,
          options: p.options,
          unit: p.unit,
          source_mapping: p.sourceMapping,
          derived: p.derived,
        },
        `Source mapping: ${p.sourceMapping}\n\n${p.derived ? `Derived: ${p.derived}` : "Stored fact; confirm the source mapping before live hydration."}`,
        p.evidence,
      );
    document(
      "object",
      o,
      {
        primary: o.primary,
        business_owner: o.owner || null,
        identity: o.identity,
        access_policy: o.access,
        group: o.group,
        properties: o.properties.map((p) => ({
          id: p.id,
          ref: propertyDefinitionId(o.id, p.id),
          required: p.required,
          primary_key: p.primary_key,
        })),
      },
      `${o.summary}\n\nIdentity: ${o.identity}\n\nBusiness owner: ${o.owner || "Unassigned"}\n\nAccess policy: ${o.access}`,
      o.evidence,
    );
    if (!view.objects[o.id]) {
      const offset =
        brain.objects.filter((b) => b.group === o.group).length +
        d.objects.filter((b) => b.group === o.group).indexOf(o);
      view.objects[o.id] = {
        x: (offset % 3) * 250,
        y: Math.floor(offset / 3) * 180,
      };
    }
  }
  for (const l of d.links)
    document(
      "relationship",
      l,
      {
        from: l.from,
        to: l.to,
        cardinality: l.cardinality,
        backing: l.backing,
      },
      l.summary,
      l.evidence,
    );
  for (const a of d.actions)
    document(
      "action",
      a,
      {
        object: a.object,
        review: "human",
        parameters: a.parameters,
        preconditions: a.preconditions,
        effects: a.effects,
        checks: a.checks,
        business_owner: a.owner || null,
        permission: a.permission,
      },
      `${a.summary}\n\nPermission: ${a.permission}\n\nImplementation: ${a.implementation}\n\nDefinition only; no business action is executed by publication.`,
      a.evidence,
    );
  const folder = `business-mapper/${session.run}`;
  files[`${folder}/report.md`] =
    `# Business Mapper review\n\n${d.summary}\n\nCompany: ${session.company}\n\nRun: ${session.run}\n\nReviewed definitions remain drafts until business governance activates them. External MCP citations are agent-supplied and require operator verification.\n\n## Value flow\n\n${d.workflows.map((w) => `### ${w.title}\n\n${w.objects.join(" → ")}\n\n${w.description}`).join("\n\n")}\n\n## Information architecture\n\n${d.navigation.map((n) => `### ${n.title}\n\n${n.purpose}\n\nObjects: ${n.objects.join(", ")}`).join("\n\n")}\n\n## Competency checks\n\n${d.competency.map((c) => `### ${c.question}\n\n${c.answer}\n\n${evidenceText(c.evidence)}`).join("\n\n")}\n\n## Open questions\n\n${d.questions.map((q) => `- ${q.question}`).join("\n") || "None recorded."}\n\n## Evidence ledger\n\n${d.evidence.map((e) => `### ${e.id}\n\nSource: ${e.sourceId}\n\nLocator: ${e.locator}\n\n> ${e.excerpt.replaceAll("\n", "\n> ")}`).join("\n\n")}\n`;
  files[`${folder}/sources.md`] =
    `# Selected sources\n\n## Business brief\n\n${session.input.business}\n\nPurpose: ${session.input.purpose}\n\n${session.input.questions.map((q) => `- ${q}`).join("\n")}\n\n${session.input.sources.map((s) => `## ${s.id}: ${s.name}\n\nType: ${s.kind}\n\n${s.kind === "file" ? s.content : `Selected MCP tool: ${s.tool}. Evidence excerpts are in report.md; credentials are never included.`}`).join("\n\n")}\n`;
  files[".control-station/views/business-map.json"] =
    JSON.stringify(view, null, 2) + "\n";
  const rawDocs = new Map(brain.documents.map((doc) => [doc.source, doc.raw]));
  for (const [path, raw] of Object.entries(files))
    if (path.startsWith("business-map/") || /^processes\/(departments|objects|properties|links|actions)\//.test(path)) rawDocs.set(path, raw);
  if (
    Object.values(files).reduce(
      (n, raw) => n + new TextEncoder().encode(raw).length,
      0,
    ) > 4000000
  )
    mapperError(
      "Generated Markdown exceeds 4 MB. Reduce repeated evidence or split the scope.",
      413,
    );
  let compiled;
  try {
    compiled = compileDocuments(
      [...rawDocs]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([source, raw]) => ({ source, raw })),
      view,
    );
  } catch (error) {
    mapperError(
      `The proposed Markdown does not fit the existing company model: ${error.message}`,
    );
  }
  const extra = new Map(
    (brain.extraMarkdown ?? []).map((doc) => [doc.source, doc.raw]),
  );
  for (const [path, raw] of Object.entries(files))
    if (path.startsWith("business-mapper/")) extra.set(path, raw);
  return {
    files,
    changes,
    snapshot: {
      ...brain,
      ...compiled,
      extraMarkdown: [...extra].map(([source, raw]) => ({ source, raw })),
    },
  };
}
