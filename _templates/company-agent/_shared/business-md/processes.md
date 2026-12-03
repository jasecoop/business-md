# Process modelling — connect work to the ontology

## Start with the smallest useful process
Name the recurring outcome and its boundary. Identify what starts it, which entities change, the conditions before and after meaningful actions, and who is responsible. Reuse existing definitions before introducing new ones. An isolated one-off task needs a work record; it does not necessarily need a permanent process.

The minimum useful definition is a name, a short summary, a known start and a mapped path to an outcome. Department, owner and tools clarify responsibility. Add exceptions, escalation and detailed instructions only where they change how the work is done. A terminal state can express the outcome; a short summary explains its business purpose without duplicating the graph in every text field. A connection to another process is a handoff, not automatically a completion condition.

## Model things and changes separately
1. Find the existing object type, such as Content brief. Reuse its stable ID and properties.
2. Choose its state property. State values must match existing enum options, or be explicitly enumerated when the property is text.
3. Draw the known states and the actions between them. You may begin with actions and add states later. Leave unknown endpoints unbound in a draft rather than inventing operational facts.
4. Bind an action only when its target, preconditions and effects agree with the container and the transition. An object mention in prose is not an action binding.
5. Specify whether the action is manual, intended automatic or an observed external change. No mode silently installs an executor.
6. Describe exceptions as real alternative paths or concise instructions. Do not mark a state terminal if a transition leaves it; model rework explicitly.

## Composition and responsibilities
A company map composes processes with explicit handoff, feedback and information connections. Use one company root. Place a process in its confirmed parent flow without duplicating its definition. A reference can appear in several parent maps; recursive process references are rejected. A department is responsible metadata, not a folder boundary for the process. Lead generation can involve both Marketing and Sales while one department owns its outcome.

Use a local nested container for detail used only inside its parent. Use a reference to a canonical process when that sequence is reusable elsewhere. Containers may represent separate entities or state dimensions. Current Control Station graphs support transitions within a container; cross-container action effects and one action with multiple output states are not supported. Use explicit process handoffs and clear notes for such cases rather than implying unsupported execution semantics.

## Illustrative example, not asserted company practice
“Prepare content brief” begins when a brief request is accepted. The Content brief may move Requested → Preparing → Ready, through Begin preparation and Complete brief actions. A separate review action could return it to Preparing. Marketing is responsible; a customer or Sales may supply information. Ready is a meaningful terminal state only after the agreed checks pass. A handoff sends the ready brief to Content production. One actual brief task has its own work item and evidence; the reusable definition remains the same.

## What the files mean
- Canonical processes: `processes/<stable-id>/process.md`, with existing task instructions in that process's `steps/` where present.
- Object, property, action, department and link definitions: the matching subfolders of `processes/`: departments, objects, properties, links and actions. Preserve IDs and YAML kinds.
- Candidate process: `work/<source-work-id>/draft-process.md`. Mapping questions and evidence belong to the associated mapping work, not the reusable process body.
- Stable system rules: this handbook. Profile instructions: `resources/agents/profiles/`. Generated catalogs: `.control-station/generated/`, never hand-edited.

## Validation and governance
Use the [graph schema](process-schema.md), then run the company-bound compiler with `node _tools/agent.mjs start`. Address structural errors before saving. Report incomplete mappings and unsupported semantics as open questions. The owner reviews adoption into the library; an adopted draft is neither an active automation nor evidence of successful execution. If no repeatable sequence is justified, dismiss the proposal and preserve the task evidence.

## Source and adaptation
[Palantir Machinery: Draw a graph](https://www.palantir.com/docs/foundry/machinery/draw-a-graph/) describes process containers for entities, states, actions, automations and nested containers. Its input states describe eligibility; output states describe possible results, not guaranteed outcomes. Business MD adapts those concepts into a Markdown definition system. Our explicit Start nodes, departmental metadata, work records and adoption workflow are local design decisions, with the implementation limits described above.
