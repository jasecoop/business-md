# Footwear company brain — prototype fixture

This is illustrative sample content for Control Station, adapted from the earlier Ontology Prototype. It is not an approved operating model or live company data. All definitions are drafts. These files are application fixtures; actual client knowledge belongs in its own company workspace.

Edit the Markdown in `business-map/`, `processes/`, `tools/` or `people/`. The development server watches these files, validates the whole model and refreshes the interface. Production builds compile them before TypeScript/Vite runs. The local development UI can create and edit definitions and save them here. It does not execute actions.

## Canonical files

- `groups/`: named business areas with colours.
- `objects/`: concepts with local property definitions and shared-property bindings.
- `properties/`: reusable meanings. Objects reference these using `ref`; do not maintain an inverse object list here.
- `relationships/`: one file per directed link type, including cardinality and the backing field/target key.
- `actions/`: one file per action definition, including its affected object, inputs, preconditions, effects, human review and checks.
- `.control-station/views/business-map.json`: initial layout only. Business meaning does not depend on card positions. Personal rearrangements remain in browser storage.

Each Markdown file has YAML frontmatter with `schema_version: 1`, a workspace-unique `id`, `kind`, `title`, `summary`, `status`, `owner`, `updated` and `sources`. An unassigned owner is allowed on a draft. The body explains meaning and exceptions. File names are for navigation; references use IDs. Keep IDs stable when renaming files or titles.

Inline properties have `id`, `title`, `type`, `required` and optionally `primary_key`. A shared binding has its own object-local `id`, a `ref` to the property definition, and binding constraints (`required`, `primary_key`). A shared file defines `data_type`; bindings cannot override its title, type or allowed values. Same-name fields with different meanings, such as Order status and Shipment status, remain independent.

Relationships have `from`, `to`, `cardinality` and `backing` (`object`, `property`, `target_object`, `target_property`). The backing object is explicit: a many-to-one link holds its foreign key on the source side. Its target field must be a primary key with a matching type.

Actions have `object`, `review: human`, `parameters`, `preconditions`, `effects` and `checks`. Each condition names a property with `equals`; each effect names a property with `set`. The example supports declarative field comparisons/updates only. These are definitions, not executable scripts. The two examples retain the earlier prototype's Requested → Approved return and Paid → Ready to fulfil order transitions. No engine, permissions service or external side effect is connected.

## Generated views

Run `npm run content:build` from the app directory. `scripts/compile-brain.mjs` validates IDs, types, references, relationship direction/backing fields and action fields/values before replacing `src/generated/brain.json`. The Map, Objects, Properties, Link types and Actions pages all read that snapshot.

`src/generated/agent-index.json` is the compact discovery map (ID, kind, title, summary, relative source path and status), with the same content revision. Paths resolve against this fixture directory. It is generated, never edited manually. The UI snapshot also contains its own matching index and original Markdown. Consumers loading the separate index must check the revision if mixing it with a cached model; these local files are not a multi-user publishing service.

If validation fails, the compiler reports the file/field and leaves the previous generated snapshot intact. The dev server shows an error overlay; the production build fails. Fix the source to resume. A deleted referenced file is an error; it is not silently dropped.

These fixtures and their raw source are bundled for inspection. Do not add private client information or credentials. Production approval, permission-filtered retrieval, MCP access and hosted revision publishing are not implemented by this loader.


## Saving from the interface

New/Edit forms submit to the local Vite write service. Objects are individual Markdown files; object-specific properties update the owning object's frontmatter. Shared properties have their own files and can be attached to objects by reference. Relationship and action forms update their respective definition files. The object editor can manage property bindings and primary-key/required constraints.

Every save includes the revision seen when the form opened. The service stages a candidate workspace, validates all relationships and action/property references, checks the revision again, then commits the changed source files and regenerates the snapshot/index. Invalid candidates do not modify the original files. The generated index remains derived; do not edit it. Existing IDs, unrelated fields and unedited Markdown bodies are retained. Edits to YAML collections may reformat their YAML representation.

When a source file changes externally during an edit, the form draft is kept in tab-local session storage. A stale save is rejected, with an explicit option to discard that draft and reload the latest definition. This is optimistic concurrency for the single local development service, not a crash-safe distributed transaction or production permissions system. Static preview builds have no write endpoint. No delete operation or action execution is supplied.

## Processes: one definition, three views

`processes/returns/process.md` owns the process ID, accountable owner, business-object references, purpose, manual trigger, prerequisites, exceptions, controls, source clarification, SIPOC and transition graph. `steps/*.md` owns each step’s stable ID, title, summary, responsible role, type, input/output IDs, named outcomes, evidence requirements and Markdown instructions. Process `steps` references each step once; `entry` selects the start. No separate SOP or diagram content file is authored.

SIPOC suppliers and customers have stable card IDs and optional business-object references. Inputs point to suppliers via `supplied_by`; outputs point to recipients via `received_by`. Steps reference those input/output IDs. Transitions use `{from, outcome, to}` with exactly one route per declared outcome. A step without outcomes is an end. The compiler derives traversal order and checks reachability, end routes, action references and output producers. Loops can have an exit; the model does not implement runtime loop limits.

Step types are `task`, `decision`, `action`, `human-input` and `automation-proposal`. An action step references an existing action on the process object; it does not copy action effects. Roles are source labels in this fixture, not invented People records. Evidence describes what is required; it does not claim the evidence has been collected. Human-input steps describe the escalation point; no notification is sent.

The ten-step returns draft preserves the source’s refund automation proposal. Its Markdown records the inferred supplier/recipient associations and exception loop, and the unresolved approval-before/after-inspection inconsistency. SIPOC, Flow and Procedure all render `brain.processes`; process and step entries are included in the generated agent index. Flow positions live only in local storage.

The UI edits existing process context, route destinations, SIPOC cards and step titles/instructions/roles/input-output bindings through the same validated write service. Creating/deleting steps, changing step types/outcomes/evidence and adding SIPOC cards currently requires editing Markdown. Process/step editor drafts use the shared session restore mechanism; SIPOC card editor drafts last only while that drawer stays mounted. Static preview remains read-only.

## Tools and People

These directories start empty because the source fixture contains no named people or tool definitions. Creating an entry in the interface creates its folder and Markdown file. Do not turn role labels from a process into fictional people.

- `tools/<id>.md`: `kind: tool`, common metadata, optional `url`, and a Markdown body explaining purpose and use. URLs must use HTTP(S) without embedded credentials. Do not store credentials in this workspace.
- `people/<id>.md`: `kind: person`, common metadata, required `group` referencing an existing Business Map group, optional `role` and `email`, and a Markdown body for responsibilities/context. One person has one group in this prototype. Group membership is derived from person files.
- Process `tools: [tool-id, ...]` is the canonical usage association. A tool may support many processes. Do not add an inverse process list to the tool Markdown; the tool detail derives it from process files. The tool editor exposes the derived choices and writes changes back to the process files using the same staged, revision-checked save.

The compiler validates person/group and process/tool references, rejects duplicate tool usage within a process, and includes both kinds in the generated model and agent index. Missing referenced files fail compilation. Tool/person New/Edit forms use the existing draft restore and conflict handling. No people are assigned automatically to the returns process’s role labels; person/group membership does not imply access control.


## Agent starting point and local work

Read [AGENTS.md](AGENTS.md), then the [workspace contract](CONTEXT.md). With Node 22.12+, run `node _tools/agent.mjs start` from this company folder to validate current sources and regenerate the starting index. Claude's entry imports the same AGENTS.md. The [work contract](work/CONTEXT.md) describes template-based Understand → Work → Check records and the checks that gate progress.

These are local agent coordination records, separate from any illustrative dashboard tasks. Goals and current inputs come from the assigned task. Tool definitions do not become connected integrations. The compiler check certifies structure and references, not approved business facts or permission to act.
