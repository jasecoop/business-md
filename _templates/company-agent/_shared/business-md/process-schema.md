# Process graph schema — authoring contract

This is the portable Business MD authoring guide for the currently supported lifecycle version. Control Station validates it; reading and editing these Markdown files does not require the interface. IDs reference definitions in the selected company. The full process retains its standard frontmatter; `lifecycle` is an independently versioned field inside it.

## Minimal candidate graph
The following is an illustrative unbound draft, not evidence of an actual business process. Place this `lifecycle` field in an originating work's `draft-process.md` alongside its proposal metadata. Bind its object/property/action IDs when known.

```yaml
lifecycle:
  version: 1
  notes: Proposed sequence; confirm the entity and responsibilities.
  containers:
    - id: main
      title: Prepare an output
      parent: null
      object: null
      state_property: null
      notes: Unbound draft; no runtime is connected.
      starts:
        - id: requested
          event: { kind: manual }
          target: state:requested
          position: { x: -256, y: 0 }
      states:
        - value: requested
          label: Requested
          initial: true
          terminal: false
          position: { x: 0, y: 0 }
        - value: ready
          label: Ready
          initial: false
          terminal: true
          position: { x: 512, y: 0 }
      transitions:
        - id: prepare
          title: Prepare output
          from: requested
          to: ready
          trigger: manual
          action: null
          step: null
          notes: Replace with the evidenced action and completion checks.
          position: { x: 256, y: 0 }
      references: []
      handoffs: []
```

## Containers, states and actions
- `lifecycle`: `version: 1`, string `notes`, array `containers`.
- Container: stable `id`, `title`, `parent` (null or another container ID), `object` (null or object ID), `state_property` (null or property ID on that object), string `notes`, arrays `states` and `transitions`. `references`, `handoffs` and `starts` are optional arrays.
- State: `value`, `label`, boolean `initial`, boolean `terminal`. Values are unique within the container. Bound enum values must exist on the property; only text/enum properties support state mapping.
- Transition: `id`, `title`, `from` and `to` (state values or null while drafting), `trigger` (`manual`, `automatic`, `external`), `action` (ontology action ID or null), `step` (an existing step ID owned by this process or null), string `notes`. Endpoints must differ when both are connected; terminal states cannot have outgoing transitions.
- Bound actions must target the container object and set its state property to the output state. Their known state preconditions must agree with the input. An external transition cannot bind a platform action. Missing bindings and incomplete paths remain visible as review issues; they are not filled by inference.
- Optional action `mentions`: entries `{ object: <object-id>, label: <text-in-title> }`. This provides inline entity references, not execution semantics.
- Optional transition `tools`: a list of tool record IDs the step uses, for example `[hubspot, gmail]`. Each must be an existing tool; the map shows them on the step's card. The process-level `tools` list stays the summary for the whole process; a step's tools say exactly where each one is used. Naming a tool doesn't connect it or run anything.
- Object/state-property pairs occur at most once per process. Nested container `parent` references must form an acyclic hierarchy.
- Optional `position: { x, y }` uses finite coordinates within ±1,000,000; arrange on the 32-pixel grid. State cards are 4 × 4 cells, subprocess windows 10 × 6 cells. Layout is presentation, not business meaning.

## Starts
Each start has `id`, `event`, `target` and optional `position`. Its target is null or one of `state:<value>`, `transition:<id>`, `reference:<id>`, `container:<id>` in its containing map. A start has no incoming connection and at most one outgoing target; multiple starts are alternative entry points.

| Event kind | Additional fields |
|---|---|
| `manual` | None |
| `parent` | None |
| `schedule` | `frequency`: daily/weekly/monthly; `time`: quoted HH:MM; `timezone`: valid IANA name; `weekday`: 0–6; `day`: 1–28. Supply the relevant day selector; examples may include both. |
| `object-change` | `object`, `property`: existing text/enum binding; `value`: null for any change or a valid chosen value |
| `process` | `process`: another existing process ID; `signal`: completed/handoff |
| `external` | Nonempty `source` and `event` descriptions |

These declare eligibility, not subscriptions, schedules or installed integrations. The top-level legacy `trigger` field may remain for compatibility; map Starts are the current structured entry model.

## Subprocess references and handoffs
A local subprocess is another container with its parent's ID. A reusable process reference is `{ id: <placement-id>, process: <process-id>, position: { x, y } }` in `references`. Reuse the existing process file. Recursive process-reference cycles are invalid.

A handoff has `id`, `title`, `from`, `to`, `kind`, `object` and string `notes`. Endpoints are `reference:<placement-id>` or `container:<child-id>` in the same map. `kind` is `handoff`, `information` or `feedback`; `object` is null or an existing object ID. Feedback is allowed; it does not automatically invoke the destination.

## Proposal and canonical file boundaries
A proposal has `type: process-proposal`, `work`, `title`, `summary`, `status: draft`, `process: null`, an ISO timestamp `updated`, and its instructions in the body. Add the graph and optional `object`, `state_property`, `related_objects`, `group`, `tools` metadata there. Its adopter preserves those fields while validating all references and retains the source record. New ontology definitions must exist before adoption; do not invent IDs just to satisfy a graph.

A canonical process also has `schema_version: 1`, `kind: process`, stable `id`, `status`, `owner`, date `updated`, `sources`, `definition_stage`, `process_role` and existing process metadata. Adopted proposals begin as `status: draft`, `definition_stage: discovery`, with empty legacy `steps`/`transitions` and supporting SIPOC fields. Those compatibility fields are not extra forms the owner must complete. Do not copy steps from other processes or change another definition's stable IDs.

## Validation and interface-independent use
Run `node _tools/agent.mjs start` from the company root after authoring changes. It rebuilds catalogs and fails on structural/reference errors; derived graph `issues` identify incomplete mappings. Never author `issues` or compiled JSON by hand.

The Markdown files are independently readable. Without Control Station, follow the same owner review: create the canonical process from the company template, carry over the reviewed graph and references, add source backlinks and register entry, validate, then mark the source proposal adopted with the resulting process ID. Keep a recovery copy and do not mark the proposal adopted if validation fails. The local Activity action automates this validated adoption transaction. Neither route executes the process or adds it to a parent map without an explicit placement decision.
