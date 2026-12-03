# Agents — reusable responsibilities and instructions

## Inputs
- Reference: `../../BUSINESS.md`, `../agent-policy.md`.
- Working: a requested role, its department (if any), relevant process/tool IDs and an instruction draft.

## Process
1. Read existing profiles before adding a role. Reuse matching responsibilities.
2. Profiles live in `profiles/<id>.md` as `kind: agent` definitions. Create them through Agents or the company CLI; begin from `../../_templates/agent-profile.md`.
3. Record the purpose, instructions, optional department, relevant processes/tools and owner. Source is `user` or `system`; this is provenance, not a permission level. System-created profiles begin as drafts.
4. Available profiles may be selected for work. Archived profiles remain readable for historical references. At most one coordinator is available in a company. Creating or activating a profile does not run it.

## Outputs
Canonical profiles, compiled directory and catalog. Execution evidence stays in work records, not on profiles.

## Check
Run `node _tools/agent.mjs start` from the company root. Validate IDs, references, owner and instructions. Mark a reviewed role active to make it available; this does not certify execution or grant tool permissions.

## ICM boundary
This shelf contains reusable factory instructions, separate from work instances. Its `profiles/` subfolder contains compiler definitions only; contracts and historical role proposals remain outside that scan. BUSINESS.md is the user-facing approach and entry guide; AGENTS.md remains the small tool-discovery router to it. No existing charters need to move.

## System responsibilities
[Work Coordinator](profiles/work-coordinator.md) routes prompts into work. [Process Mapper](profiles/process-mapper.md) clarifies and models repeatable work for owner review. Both follow [the Business MD handbook](../business-md/CONTEXT.md).
