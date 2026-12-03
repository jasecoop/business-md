# Work library — one folder per business work item

Activity is the company’s view of actual work. Keep one durable work item per task; AI calls, retries and updates belong to that item. Agents, people and future integrations can participate in the same work. No agent or webhook runs automatically when a record is created.

This library records company operations. Application development belongs with the app unless the user explicitly requests recording it here. Reading company data for development is not a business assignment.

## Start with the process
1. Find an existing process in the company catalog. Run `node _tools/agent.mjs context <process-id>` and follow its states, actions, instructions and referenced objects. Load related definitions only as needed.
2. Create the assignment with `node _tools/agent.mjs new <work-id> <process-id> "Task"`. The request pins the company source revision; `process-context.md` preserves the selected instructions at creation. Existing work IDs are never overwritten.
3. If no existing process fits, use `none` in place of the process ID. This creates a one-off work item without a process proposal. Use `propose` only when a reusable sequence emerges. Do not invent a reusable sequence before doing the work.
4. Complete the supplied goal, authority and inputs in `request.md`, then use `node _tools/agent.mjs next <work-id>` before each Understand → Work → Check stage. Those stages coordinate and verify the work; they do not replace the business process’s own lifecycle.

## Record progress and decisions
- Save stage outputs and record their checks using the existing `check` command. Work state is derived from evidence; an event cannot claim completion or bypass a failed/stale check.
- Use `node _tools/agent.mjs event <work-id> note "Update"` for a meaningful update.
- Use `needs-input` to raise a question and `input-resolved` to record its answer. These are one open input thread per work item; resolving it does not pass a stage check.
- Activity shows blocked work, unreviewed outputs, open questions and process proposals as action items. Its feed is derived from these records, not a second authored activity catalog.

## Propose a reusable process
For unlinked work, fill `draft-process.md` as the work reveals a reusable sequence. For existing work that reveals a distinct missing process, use `node _tools/agent.mjs propose <work-id> "Process title"`. Prefer the existing process when it fits; avoid duplicate processes and leave one-off work as one-off work.

The proposal contains a name, summary and Markdown instructions. Describe observed states/actions and objects; separate suggested automations or improvements and link evidence. Do not claim a suggested step was performed. Proposals stay outside `processes/` until reviewed.

In Activity, the user can edit and Save, Dismiss, or Add to processes. Adoption creates a canonical discovery draft with links back to this work and updates an existing Process Register. It does not execute anything or add a handoff to the company map. Continue mapping and placing the adopted process in the existing process editor.

## Structure
```text
work/<work-id>/
  request.md                 task, target or null, source revision, created time
  process-context.md         frozen selected definition; omitted for unlinked work
  activity.md                short title, summary and optional top-level parent
  prompts.jsonl              material follow-up inputs, one append-only file
  events.jsonl               milestone updates and input requests/resolutions
  revisions.jsonl            prior request/context/checks when rebasing
  events/<event-id>.md        legacy events, retained read-only
  draft-process.md           optional proposal and adoption decision
  01_understand/             CONTEXT.md, output.md, check.md
  02_work/                   CONTEXT.md, output.md, check.md, evidence
  03_check/                  CONTEXT.md, output.md, check.md
```

The existing `type: agent-work` request name remains valid for compatibility. It describes the work contract, not the navigation category. Do not rewrite historical requests or checks just to migrate the interface. Source changes and changed evidence retain the existing stale-check protection.

## Coordinating each prompt

Start at [Business MD](../BUSINESS.md), then load the Work Coordinator. Use `node _tools/agent.mjs coordinate <work-id> <process-id|none> "prompt"` for a new task or a follow-up on its existing work ID. The command creates a task for either branch and appends distinct material follow-ups to `prompts.jsonl` (legacy `prompts/` files remain supported). Follow-ups that change scope require updating the brief and rechecking affected stages. The request’s `agents` list identifies contributing profiles; it does not claim they are running. A department belongs to the agent profile, not a duplicate work folder.

The follow-up log and legacy prompt files participate in the stage-input fingerprint. Recording a new prompt makes any existing stage checks stale, so the brief and affected outputs must be reviewed against that input before progression. Identical prompt retries are deduplicated.

## Outcomes, parts and retention

Search the generated work catalog before creating work. Keep corrections, testing and handover with their outcome; routine conversation needs no activity record. Normal subtasks are a checklist in the brief. Use a separate linked part only for an independently reviewable deliverable. `describe <id> "short action title" "evidence-based summary" <parent-id|none>` updates display metadata without rewriting checked inputs. Parents must be top-level items in this company; nesting and cycles are rejected.

The feed has one row per outcome. Original requests, related parts and detailed history remain available inside. Empty process scaffolds do not generate review requests. Earlier-context records remain visible with a review-before-resuming notice; a context change alone is not a new failed deliverable or a current action request.

After reviewing changed instructions, `rebase <id> "reviewed changes"` retains exact prior inputs and receipts in revisions.jsonl, updates the context pin, and requires fresh stage checks on the same ID. Never silently revalidate historical work. Display metadata and milestone events do not pass checks; material prompt inputs invalidate them.

Storage grows with actual deliverables and evidence, not files per conversation message. Each item reuses its summary and stage documents, with one append-only log each for inputs and events. Keep existing evidence files; no automatic deletion or lossy compaction. Future archival must preserve stable IDs, original bytes and provenance through an explicit verified migration.
