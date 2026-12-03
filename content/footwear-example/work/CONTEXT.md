# Work library — one folder per assigned task

## Inputs
- Reference: `../_shared/agent-policy.md`, `../_templates/work-item/CONTEXT.md`.
- Working: the user's task and one definition selected from `../.control-station/generated/agent/_index.md`.

## Process
1. From the company root run `node _tools/agent.mjs new <work-id> <definition-id> "The assigned task"`. The command copies the template; it does not run the business process.
2. Read the new request.md, fill in its supplied goal and authority, and run `node _tools/agent.mjs next <work-id>`.
3. Follow only the returned stage contract. Save output.md, then record a pass/fail check with the check command after reviewing the output.
4. Resume with next. No output or check is assumed complete from a status label. Failures and changed inputs stop progression.

## Outputs
Each task has a request, numbered stage contracts, stage outputs and checks. The generated work catalog derives its status from these files. Dashboard sample tasks are separate.

## Check
The next command verifies the current source revision, output fingerprints and upstream checks before returning the next stage. Its final complete state means the local three-stage review passed; external effects require their own evidence and authority.
