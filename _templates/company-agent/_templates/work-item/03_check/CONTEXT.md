# 03 Check — verify and hand back

## Inputs
- Working: `../{request}.md`, `../01_understand/{output}.md`, `../01_understand/{check}.md`, `../02_work/{output}.md`, `../02_work/{check}.md`.
- Reference: `../../../_shared/agent-policy.md`.

## Process
1. Run next; stop if any upstream output or check has changed.
2. Check the result against the brief and source evidence. Preserve any required human decision as pending; do not claim approval on someone's behalf.
3. Write output.md with the deliverable links, validation performed, actual outcome, remaining blockers and next owner/action.

## Outputs
`output.md` in this stage folder: the final handoff.

## Check
The reviewing agent verifies that the handoff is supported by the saved artifacts and that completion claims match observed results. Record pass or fail using the check command. Human acceptance, if needed, remains a separate evidenced decision.
