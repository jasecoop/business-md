# 02 Work — produce the authorised deliverable

## Inputs
- Working: `../{request}.md`, `../01_understand/{output}.md`, `../01_understand/{check}.md`.
- Reference: `../../../_shared/agent-policy.md`.
- Task inputs: only exact paths named in the accepted brief. Read them as needed within the context budget.

## Process
1. Run next from the company root; stop if the upstream check fails or is stale.
2. Carry out the accepted brief using the harness's available tools and existing authorisation. Discovery records may guide investigation; examples do not authorise live workflow execution.
3. Save the deliverable in this folder, with output.md either containing it or linking it. Record outcomes, tool results, unresolved questions and any pending human input accurately.

## Outputs
`output.md` and any linked task artifacts in this stage folder.

## Check
The reviewing agent compares the saved deliverable with the brief's acceptance criteria and evidence. Record pass or fail using the check command. A completed local draft is not evidence of an external send or a human approval.

## Reusable process evidence
When a process proposal accompanies this work, update `../draft-process.md` from the actual sequence: states, actions, objects and possible automations. Mark proposed improvements separately and link evidence. Keep the proposal outside the active library until the user reviews it in Activity. Record open questions through the work event command.
