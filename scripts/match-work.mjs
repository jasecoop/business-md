// Activity decision: which existing work item a request belongs to. Jev
// suggests; the coordinator (agent or person) still chooses the work ID and
// records it with `coordinate`. Nothing is merged, renamed or deleted here.
import { agentState } from "./agent-workspace.mjs";

export function workCandidates(root, brain, limit = 40) {
  return agentState(root, brain)
    .work.filter((w) => !w.mappingSource)
    .sort((a, b) => Date.parse(b.updated) - Date.parse(a.updated))
    .slice(0, limit)
    .map((w) => ({
      id: w.id,
      title: (w.displayTitle ?? w.title).slice(0, 200),
      summary: (w.summary ?? "").slice(0, 1000),
      status: w.state ?? "",
    }));
}

export async function matchWork(root, brain, prompt, decide) {
  const candidates = workCandidates(root, brain);
  if (!candidates.length)
    return "No recorded work items yet. Create new work with `coordinate <new-work-id> <process-id|none> \"prompt\"`.";
  const { result, model } = await decide("work_item.match", { prompt, candidates });
  const lines = result.ranked.map(
    (r) =>
      `- ${r.id === "new" ? "new work item" : r.id} — ${Math.round(r.probability * 100)}%`,
  );
  const next =
    result.outcome === "existing"
      ? `Resume it: \`coordinate ${result.workItem} <its recorded process|none> "prompt"\`.`
      : result.outcome === "new"
        ? "Create a new work ID for this independently deliverable outcome."
        : "Uncertain: confirm with the user which outcome this belongs to before recording it.";
  return `# Work item suggestion (${model ?? "Jev"})\n\n${result.explanation}\n\n${lines.join("\n")}\n\n${next}\nThis is a suggestion, not a recorded decision.`;
}
