# Business MD — run the business through linked Markdown

Identity and settings come from [config.md](config.md); [CONFIGURATION.md](CONFIGURATION.md) defines the separation. Keep this file reusable: company, user and brand values belong in configuration or linked records, not in these instructions.

Business MD is the starting guide for this company workspace. Processes define how work is done; agent profiles define reusable responsibilities; tools and people describe the resources involved; Activity shows actual tasks and decisions.

Application development is outside this business-work workflow, including development that reads company files as reference data. Record it here only when explicitly requested.

## Identify the work outcome
Read the [Work Coordinator](resources/agents/profiles/work-coordinator.md) and route each business prompt through its instructions. A distinct deliverable gets one work item whether or not a matching process exists. Read the work catalog first; ordinary follow-ups and verification stay within that outcome. A follow-up normally continues the same item; avoid a new record for every model call or retry. The coordinator finds relevant processes, directs focused reading, records the work and preserves its evidence.

This is a file-based routing contract followed by the AI tool reading it. It does not install a prompt interceptor or start background agents. Tool-native entry files such as AGENTS.md point here.

| Area | Canonical home | What belongs here |
|---|---|---|
| Processes | [Generated process catalog](.control-station/generated/agent/process.md) | Reusable instructions, states, actions, automations and subprocesses. |
| Agents | [Agent shelf](resources/agents/CONTEXT.md) | Reusable role instructions, optional departments, process and tool references. |
| Tools | [Generated tool catalog](.control-station/generated/agent/tool.md) | Tools available to the business, not credentials or execution permissions. |
| People | [Generated people catalog](.control-station/generated/agent/person.md) | People and responsibilities. |
| Activity | [Work contract](work/CONTEXT.md) | Actual prompted tasks, outputs, reviews and proposed processes. |
| Data sources | [Intelligence](intelligence/README.md) | Where each object's real records live in connected tools, and what AI reads there. Instructions only, never company data. |
| Objects and relationships | [Starting catalog](.control-station/generated/agent/_index.md) | Business entities used by the processes. |

Start from the [company identity](config.md), follow the [workspace contract](CONTEXT.md), and respect the [authority policy](_shared/agent-policy.md). Load only the selected role, process and task inputs. A work item can involve multiple profiles, AI tools or people. Availability of an agent profile describes instructions, not a running service.

Control Station is the visual interface for Business MD; the Markdown system works independently. Read the [system handbook](_shared/business-md/CONTEXT.md) for its glossary, process rules and mapping workflow. For a repeatable task that needs documenting, use [Process Mapper](resources/agents/profiles/process-mapper.md).
