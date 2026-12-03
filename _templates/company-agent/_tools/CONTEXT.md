# Agent commands — enter and inspect the company workspace

## Inputs
- Reference: `../AGENTS.md`, `../CONTEXT.md`.
- Working: a definition ID from the generated catalog, or a work ID from its work shelf.

## Process
Run these commands from the company root. The wrapper binds the company explicitly; arbitrary filesystem roots are not accepted by the CLI.

- `node _tools/agent.mjs start`: validate sources, refresh indexes and show the starting packet.
- `node _tools/agent.mjs context <definition-id>`: read one definition and pointers to its related records.
- `node _tools/agent.mjs new <work-id> <definition-id> "The assigned task"`: copy the work template and pin its source revision. IDs use lowercase letters, digits and hyphens. Existing work is never overwritten.
- `node _tools/agent.mjs next <work-id>`: show the next contract or the blocking check. The harness performs the work and writes that stage's output.md.
- `node _tools/agent.mjs check <work-id> <stage-number> pass "Review evidence"`: explicitly record an agent review bound to the output and inputs; use fail instead of pass when it fails. This does not attest human approval.

Optional company goals are recorded in the work request's Goal section. Changes to a request invalidate its checks. Source changes require a new work item after reviewing the changed context; old evidence remains intact.

## Outputs
Generated catalogs/checks and, only for new/check commands, explicit local work records. No external tool actions.

## Check
A nonzero exit status means stop and fix the reported issue. Each stage's own check defines whether its output can be used next.
