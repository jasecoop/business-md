# Draft output contract

The wizard packet includes the current JSON Schema, `company`, `revision`, `run`, selected inputs and existing definitions. That generated schema comes from `shared/business-mapper.ts`. Return the ontology object itself; do not include a second copy of the packet.

- `version: 1`, a plain-language `summary`.
- `groups`: stable `id`, `title`, `summary`. Groups organize the map, not ownership silos.
- `evidence`: unique `id`, selected `sourceId`, precise `locator`, exact `excerpt`. The user brief's reserved source ID is `business-brief`.
- `objects`: unique ID, title, summary, evidence IDs, group, `primary`, owner/role (empty if unknown), stable-identity policy, access policy and properties.
- Each property: ID, title, description, type, required/primary_key flags, options (empty unless enum), unit (empty when absent), evidence IDs, sourceMapping and derived expression/explanation (empty when stored). Unknown mappings must say they are proposed.
- `links`: ID/title/summary/evidence, from/to, cardinality and compatible backing fields. Many-to-many needs a supporting junction object in this compiler.
- `actions`: ID/title/summary/evidence, target object, owner, permission, typed parameters, nonempty preconditions (`property`, `equals`), effects (`property`, `set`), human checks and implementation notes. No operational execution is created.
- `workflows`: title, ordered object IDs and description of the actual value flow, including exceptions.
- `competency`: the exact questions from the brief, their walkthrough answers, referenced objects and evidence.
- `navigation`: task-oriented section titles, object IDs and purpose.
- `questions`: unresolved question and `blocking` boolean. A blocking question prevents publication. Nonblocking limitations remain in the Markdown report.

All arrays/fields in the generated schema are required. Empty actions or links are valid only when honest about the missing discovery. A schema cannot prove business correctness. Do not fill fields with unsupported facts just to pass validation.

Publication generates shared property Markdown files (`<object-id>.<property-id>.md`) with object bindings, semantically named relationships, human-review action definitions, groups, and separate view-layout JSON. It validates the full merged company, including unaffected processes and references. Reviewed updates reuse canonical paths and preserve unrelated metadata. Supporting objects remain available in Objects and search while the primary map omits them.
