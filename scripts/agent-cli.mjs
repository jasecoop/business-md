import { workspacePath } from "./workspace-layout.mjs";
import { saveWork } from "./write-work.mjs";
import { coordinateWork } from "./coordinate-work.mjs";
import { saveDefinition } from "./write-brain.mjs";
import { readFileSync } from "node:fs";
import { proposeProcess, recordWorkEvent, describeWork, recordWorkResource } from "./work-records.mjs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { compileBrain } from "./compile-brain.mjs";
import { companyRoot } from "./companies.mjs";
import { matchWork } from "./match-work.mjs";
import { localPlan } from "./local-plan.mjs";
import {
  entryPacket,
  definitionPacket,
  newWork,
  rebaseWork,
  nextPacket,
  recordCheck,
  writeAgentFailure,
} from "./agent-workspace.mjs";

// Runs a named Jev decision with this installation's TypeSafe key.
let decide = (name, input) => localPlan.decide(name, input);
export function setDecider(fn) {
  decide = fn;
}
export function runAgent(company, args) {
  const root = companyRoot(company);
  const [command, ...rest] = args;
  const sizes = { "match-work": 1, "use-resource": 6, describe: 4, rebase: 2, start: 0, context: 1, new: 3, next: 1, check: 4, propose: 2, event: 3, coordinate: 3, "create-agent": 3, "map-process": 1 };
  if (!Object.hasOwn(sizes, command) || rest.length !== sizes[command])
    throw new Error(
      'Usage: match-work "prompt" | use-resource <work-id> <agent|skill|tool|asset> <resource-id|none> "name" "contribution" "evidence" | describe <work-id> "title" "summary" <parent-id|none> | rebase <work-id> "reviewed changes" | map-process <source-work-id> | coordinate <work-id> <process-id|none> "prompt" | create-agent <id> "name" "purpose" | start | context <definition-id> | new <work-id> <definition-id|none> "request" | propose <work-id> "process title" | event <work-id> <note|needs-input|input-resolved> "summary" | next <work-id> | check <work-id> <stage> <pass|fail> "reason"',
    );
  let brain;
  const refresh = () => {
    try {
      return compileBrain(
        root,
        resolve(root, ".control-station/generated/brain.json"),
      );
    } catch (error) {
      writeAgentFailure(root, error);
      throw error;
    }
  };
  brain = refresh();
  if (command === "start") return entryPacket(root, brain);
  if (command === "match-work")
    return matchWork(root, brain, rest[0], (name, input) => decide(name, input));
  if (command === "context") return definitionPacket(root, brain, ...rest);
  if (command === "next") return nextPacket(root, brain, ...rest);
  if (command === "map-process") {
    const result = saveWork({ action: "map-process", id: rest[0], revision: brain.revision, workRevision: brain.agent.revision }, root);
    refresh();
    return `Process Mapper work: ${result.id}. Read work/${result.id}/request.md and clarification.md, then follow ${workspacePath(root, "_shared/agents/profiles/process-mapper.md")}.`;
  }
  if (command === "create-agent") {
    const [id, title, summary] = rest;
    const instructions = readFileSync(new URL("../_templates/company-agent/_templates/agent-profile.md", import.meta.url), "utf8");
    saveDefinition({ revision: brain.revision, mode: "create", kind: "agent", id, origin: "system", fields: { title, summary, body: instructions, group: null, processes: [], tools: [] } }, root);
    refresh();
    return `Created draft agent ${id}. Complete its instructions and review it in Agents before making it available.`;
  }
  const result =
    command === "use-resource" ? recordWorkResource(root, brain, ...rest) : command === "describe" ? describeWork(root, ...rest) : command === "rebase" ? rebaseWork(root, brain, ...rest) : command === "coordinate" ? coordinateWork(root, brain, ...rest) : command === "new"
      ? newWork(root, brain, ...rest)
      : command === "propose" ? proposeProcess(root, ...rest)
      : command === "event" ? recordWorkEvent(root, ...rest)
      : recordCheck(root, brain, ...rest);
  refresh();
  return result;
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    const [flag, company, ...args] = process.argv.slice(2);
    if (flag !== "--company")
      throw new Error(
        "Specify --company <registered-company-id> before the command.",
      );
    Promise.resolve(runAgent(company, args)).then(
      (output) => console.log(output),
      (error) => {
        console.error(error.message);
        process.exitCode = 1;
      },
    );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
