// Validated authoring of a company's processes, people and tools by an agent
// (used by onboarding to fill Control Station from the Business Mapper
// brief). Files are written to a staged copy and compiled first; only a
// valid set reaches the company, and existing files are replaced only when
// asked.
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { compileBrain, readBrain } from "./compile-brain.mjs";
import { resourceFolder, workspaceLayout, workspacePath } from "./workspace-layout.mjs";

const definitionShelves = ["departments", "objects", "properties", "links", "actions"];
const slug = "[a-z0-9]+(?:-[a-z0-9]+)*";

// Where each kind of record goes in this company's layout.
export function authoringPaths(root) {
  const modern = workspaceLayout(root).version === 2;
  return {
    process: "processes/<id>/process.md",
    person: "people/<id>.md",
    tool: `${resourceFolder(root, "tool")}/<id>.md`,
    source: "intelligence/sources/<object-id>.md",
    knowledge: "memory/knowledge/<slug>.md",
    modern,
  };
}

export function allowedPath(root, path) {
  const paths = authoringPaths(root);
  const tools = paths.tool.replace("/<id>.md", "");
  const process = path.match(new RegExp(`^processes/(${slug})/process\\.md$`));
  if (process) return !definitionShelves.includes(process[1]);
  return (
    new RegExp(`^people/${slug}\\.md$`).test(path) ||
    // What AI should know about the business (for example from its website)
    // and where AI finds each object's records.
    new RegExp(`^memory/knowledge/${slug}\\.md$`).test(path) ||
    new RegExp(`^intelligence/sources/${slug}\\.md$`).test(path) ||
    new RegExp(`^${tools.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/${slug}\\.md$`).test(path)
  );
}

const pick = (docs, kind, fields = []) =>
  docs
    .filter((d) => d.kind === kind)
    .map((d) => Object.fromEntries([["id", d.id], ["title", d.title], ...fields.map((f) => [f, d[f]])]));

// Everything an agent needs to author records that compile: where files go,
// the process graph contract, a canonical process skeleton and the IDs that
// already exist (to reuse, never invent).
export function authoringGuide(root) {
  const brain = readBrain(root);
  const docs = brain.documents;
  // The company's own handbook copy, or the application's starter one.
  const read = (path) => {
    for (const file of [
      join(root, workspacePath(root, path)),
      new URL(`../_templates/company-agent/${path}`, import.meta.url),
    ])
      if (existsSync(file)) return readFileSync(file, "utf8");
    return "";
  };
  return {
    paths: authoringPaths(root),
    rules: [
      "Write processes, people and tools only; departments, objects, properties, links and actions come from publish_business_map.",
      "Reuse existing IDs. Every reference (group, object, state_property, people, tools, action) must already exist or be written in the same call.",
      "Processes start as status: draft, definition_stage: discovery, with empty legacy steps and transitions; the lifecycle graph carries the sequence.",
      "A department is `group: <department-id>` metadata, not a folder.",
      "A process's `state_property` is the property's short `field` (for example `status`) on its `object`; bound state values must be that property's options.",
      "Unknown facts are open questions in `clarification`, not invented rules.",
      "New records start as status: draft; `active` requires a named owner.",
      "Every person needs `group`: an existing department ID.",
      "Write one Intelligence source (`intelligence/sources/<object-id>.md`, skeleton `source`) per object whose records live in a known tool; `primary.tool` must be a tool record ID, or set `primary: null`. One file per object.",
      "Give each lifecycle transition a `tools` list naming the tool records that step uses (for example `tools: [hubspot, gmail]`), so the map shows where each tool is used. Also list them in the process's `tools`.",
      "Write one company map (`processes/company-map/process.md`, ID `process.company-map`) placing each main process as a reference, 640 apart on x, with handoffs between them in order.",
      "Space lifecycle maps so every step is readable: states 576 apart on x (x: 0, 576, 1152, …), each transition between its two states (x half-way minus 48, same y), branches and other containers 320 apart on y, and starts at x: -320. States are 128 wide and transitions 224 wide, so anything closer overlaps.",
    ],
    processSchema: read("_shared/business-md/process-schema.md"),
    processModelling: read("_shared/business-md/processes.md"),
    skeleton: {
      process: `---
schema_version: 1
id: <process-id>
kind: process
title: <Title>
summary: <one sentence>
status: draft
owner: null
updated: <YYYY-MM-DD>
sources: []
definition_stage: discovery
process_role: process
group: <department-id>
object: <object-id or null>
state_property: <property-id or null>
related_objects: []
people: []
tools: []
entry: null
steps: []
transitions: []
purpose: <why this process exists>
exceptions: <what goes wrong and what happens then>
clarification: <open questions>
sipoc:
  suppliers: []
  inputs: []
  outputs: []
  customers: []
trigger:
  kind: manual
  description: <what starts it>
lifecycle:
  version: 1
  notes: ""
  containers: []
---
<Plain description of how the work is done.>
`,
      // The top-level map of how the processes connect. Exactly one, with
      // this ID; Processes → Map shows it.
      companyMap: `---
schema_version: 1
id: process.company-map
kind: process
title: <Company name>
summary: <how the main processes connect>
status: draft
owner: null
updated: <YYYY-MM-DD>
sources: []
definition_stage: discovery
process_role: company-root
group: null
object: null
state_property: null
related_objects: []
people: []
tools: []
entry: null
steps: []
transitions: []
sipoc:
  suppliers: []
  inputs: []
  outputs: []
  customers: []
trigger:
  kind: manual
  description: Explore how the business works.
lifecycle:
  version: 1
  notes: ""
  containers:
    - id: company
      title: <Company name>
      parent: null
      object: null
      state_property: null
      notes: ""
      states: []
      transitions: []
      references:
        - id: <placement-id>
          process: <process-id>
          position: { x: 0, y: 0 }
      handoffs:
        - id: <handoff-id>
          title: <what passes between them>
          from: reference:<placement-id>
          to: reference:<other-placement-id>
          kind: handoff
          object: <object-id or null>
          notes: ""
---
<One paragraph on how the processes fit together.>
`,
      // Where AI finds one object's records (Intelligence → Sources).
      source: `---
schema_version: 1
id: source.<object-id>
kind: source
title: <Object title>
summary: Where AI finds <plural object title>.
object: <object-id>
primary:
  tool: <tool-id>
  reads: <what to read in that tool, e.g. Contacts>
also: []
suggested: []
status: draft
owner: null
updated: <YYYY-MM-DD>
sources: []
---
<Notes for AI: filters, how records match across tools, what to leave out.>
`,
      // A filled SIPOC block, if you add one (lists may stay empty).
      sipocExample: `sipoc:
  suppliers:
    - id: s-customer
      title: Customer
  inputs:
    - id: i-enquiry
      title: Enquiry
      supplied_by:
        - s-customer
  outputs:
    - id: o-quote
      title: Sent quote
      received_by:
        - c-customer
  customers:
    - id: c-customer
      title: Customer`,
      person: `---
schema_version: 1
id: <person-id>
kind: person
title: <Name>
summary: <role in one line>
status: draft
owner: null
updated: <YYYY-MM-DD>
sources: []
group: <department-id>
role: <Role>
---
<What they do.>
`,
      tool: `---
schema_version: 1
id: <tool-id>
kind: tool
title: <Tool name>
summary: <what the business uses it for>
status: draft
owner: null
updated: <YYYY-MM-DD>
sources: []
resource_type: tool
url: <https://… or empty>
---
<Which records live here and who uses it.>
`,
    },
    existing: {
      departments: pick(docs, "group"),
      // Objects with their properties; a process's state_property must be a
      // text or enum property of its object, and state values its options.
      objects: brain.objects.map((o) => ({
        id: o.id,
        title: o.name,
        department: o.group,
        primary: o.primary,
        properties: o.properties.map((p) => ({
          id: p.definitionId ?? p.id,
          field: p.id,
          title: p.name,
          type: p.type,
          ...(p.options ? { options: p.options } : {}),
        })),
      })),
      actions: pick(docs, "action", ["object"]),
      processes: pick(docs, "process", ["group"]),
      people: pick(docs, "person", ["role"]),
      tools: pick(docs, "tool"),
    },
  };
}

// Write a set of files after the whole company compiles with them. Returns
// the paths written, or throws with the compiler's message.
export function saveCompanyFiles(root, files, { replace = false } = {}) {
  if (!Array.isArray(files) || !files.length) throw Error("Supply at least one file.");
  if (files.length > 40) throw Error("Save at most 40 files at a time.");
  for (const { path, markdown } of files) {
    if (typeof path !== "string" || !allowedPath(root, path))
      throw Error(`${path}: only processes/<id>/process.md, people, tools, memory/knowledge and intelligence/sources files can be written here.`);
    if (typeof markdown !== "string" || !markdown.startsWith("---"))
      throw Error(`${path}: Markdown with YAML frontmatter is required.`);
    if (markdown.length > 200_000) throw Error(`${path}: too large.`);
    if (!replace && existsSync(join(root, path)))
      throw Error(`${path} already exists. Reuse it, or pass replace: true to update it deliberately.`);
  }
  const stage = mkdtempSync(join(tmpdir(), "cs-authoring-"));
  try {
    cpSync(root, stage, {
      recursive: true,
      // Individual work items and memory don't affect definitions; skip
      // them to keep the copy small. The work contract itself is kept.
      filter: (src) =>
        !/^(memory|\.git)([\\/]|$)|^work[\\/][^\\/]+[\\/]/.test(relative(root, src)),
    });
    for (const { path, markdown } of files) {
      const file = resolve(stage, path);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, markdown);
    }
    readBrain(stage); // throws on structural or reference errors
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
  for (const { path, markdown } of files) {
    const file = resolve(root, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file + ".tmp", markdown);
    renameSync(file + ".tmp", file);
  }
  compileBrain(root, join(root, ".control-station/generated/brain.json"));
  return files.map((f) => f.path);
}
