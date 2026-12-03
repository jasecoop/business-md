# Work item — understand, work, check

The repeating unit is one assigned task optionally following an existing company process. The request is created when this template is instantiated. State is derived from output.md and check.md in numbered stages; no parallel status field is maintained.

| Stage | Contract |
|---|---|
| 01 — Understand the task | [Brief](01_understand/CONTEXT.md) |
| 02 — Perform authorised work | [Work](02_work/CONTEXT.md) |
| 03 — Check and hand back | [Review](03_check/CONTEXT.md) |

Run next from the company root before each stage. A check binds the exact output, request, source revision and prior checks. Missing, failed or stale checks stop progression. Files are local coordination, not a multi-user transaction system.

## Activity and process learning

Record meaningful updates in `events.jsonl` using the company CLI. One-off work needs no process scaffold. Use `propose` only when a reusable sequence emerges; distinguish observed work from proposed improvements and review it in Activity before adopting it. Maintain one clear title and summary in activity.md; material follow-ups stay in prompts.jsonl within this item. Existing-process work preserves its initial instructions in `process-context.md`. The full contract is in `../../work/CONTEXT.md` from the template location, or the work library’s own CONTEXT.md for an instantiated task.
