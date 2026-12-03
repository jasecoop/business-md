import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { newWork, nextPacket, safeFile, packetLimit } from "./agent-workspace.mjs";
import { readWorkDocument, readWorkLog, appendWorkLog } from "./work-records.mjs";

// Supply a process ID or `none` after reading the catalog. Selection is made by
// the reasoning AI, not guessed from keywords by a silent classifier.
export function coordinateWork(root, brain, id, target, prompt) {
  if (!/^[a-z][a-z0-9-]{0,79}$/.test(id)) throw new Error("Use a valid work ID.");
  const coordinator = (brain.agents ?? []).find((a) => a.role === "coordinator" && a.status === "active");
  if (!coordinator) throw new Error("Configure an available Work Coordinator in this company first.");
  if (target !== "none" && !brain.processes.some((p) => p.id === target)) throw new Error("Choose a process from this company or none.");
  if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 8000) throw new Error("Supply a prompt of 1–8,000 characters.");
  const file = safeFile(root, `work/${id}/request.md`);
  if (existsSync(file)) {
    const request = readWorkDocument(root, `work/${id}/request.md`);
    if (request.target !== (target === "none" ? null : target)) throw new Error("This work item already references a different process. Resume it with its recorded process or use a new work ID.");
    // Each distinct follow-up is evidence, without rewriting checked inputs.
    const fingerprint = createHash("sha256").update(prompt).digest("hex");
    const legacy = `work/${id}/prompts/${fingerprint}.md`;
    if (request.request !== prompt && !existsSync(safeFile(root, legacy)) && !readWorkLog(root, id, "prompts").some((p) => p.id === fingerprint)) {
      appendWorkLog(root, id, "prompts", { type: "work-prompt", id: fingerprint, body: prompt });
    }
  } else newWork(root, brain, id, target, prompt, "User", [coordinator.id]);
  const result = `# ${coordinator.title}\n\n${coordinator.body}\n\n## Current prompt\n${prompt}\n\n${nextPacket(root, brain, id)}\n\nFollow-up prompts are inputs to review, not evidence that earlier checks still apply. If they change the agreed scope, revise the request and rerun its checks before dependent work. Reuse this work ID for corrections, verification and follow-ups toward the same outcome. Describe the outcome with the describe command. Create new work only for an independently deliverable outcome.\n`;
  if (result.length > packetLimit) throw new Error("Coordinator context is too large. Narrow its instructions or task prompt.");
  return result;
}
