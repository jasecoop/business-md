# Company workspace — route knowledge into checked work

Form: a Context map (existing record shelves) plus a Record library (work), with a three-stage sequence inside each work item. Definitions describe the business; work records describe an agent's actual local work.

## Inputs
- Reference: `company.md`, `_shared/agent-policy.md`.
- Working: `.control-station/generated/agent/_index.md`, then one selected shelf index and its selected source file.

## Process
1. From this company root run `node _tools/agent.mjs start`. It validates current sources and rebuilds catalogs before returning a compact starting packet.
2. Select a stable definition ID from the catalog. Run `node _tools/agent.mjs context <definition-id>` to load its source and discover related records. Related records are pointers, not automatically loaded content.
3. For assigned work follow [the work contract](work/CONTEXT.md). Resolve missing goals, current inputs or authority before dependent work. Preserve existing authorisation.
4. For knowledge edits use the canonical Markdown or the app's editor. Run `node _tools/agent.mjs start` again after saving.

## Outputs
Derived catalogs and a revision-bound check under `.control-station/generated/`; actual work and evidence under `work/`.

## Check
The local entry command validates the source graph and writes `.control-station/generated/check.md`, first line pass or fail. A failed check stops use of the generated catalog. A pass means structural validity, never business approval or permission to execute an action.

## Deliberate ICM adaptations
Existing definition shelves use YAML `kind`, stable IDs and frontmatter titles. Their compiler rejects ordinary contract files, so their contracts live here and in generated shelf catalogs rather than inside those shelves. Existing bodies without H1 headings remain intact; discovery uses the index. JSON is a generated machine view. No existing files are moved. Shared schemas and tooling remain in the application; this company's `_shared/` policy and `_templates/` govern its work. Missing goals, integrations and live task data are gaps, not inferred facts.
