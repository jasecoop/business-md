// Memory decision: where an update lives, whether it is durable and whether a
// person must approve it. Jev answers typed questions; shared/decisions.mjs
// applies the fixed approval policy; the memory service records the outcome.
import { memoryFolders } from "./memory-service.mjs";

const words = (s) =>
  new Set(
    String(s)
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 3),
  );
// Keep the decision small: shortlist documents sharing the most words with
// the update (recently updated first on ties).
export function shortlist(documents, update, limit = 25) {
  const target = words(update);
  return documents
    .map((d) => {
      const own = words(`${d.title} ${d.body}`);
      let score = 0;
      for (const w of target) if (own.has(w)) score++;
      return { d, score };
    })
    .sort((a, b) => b.score - a.score || String(b.d.updated).localeCompare(String(a.d.updated)))
    .slice(0, limit)
    .map(({ d }) => ({
      id: d.id,
      title: d.title.slice(0, 300),
      folder: d.folder?.slice(0, 200) ?? "",
      excerpt: d.body.replace(/\s+/g, " ").slice(0, 600),
    }));
}

export async function triageMemoryUpdate(service, company, input, decide, authority) {
  const update = typeof input?.text === "string" ? input.text : "";
  const documents = shortlist(service.triageCandidates(company), update);
  const folders = [
    ...new Set([
      ...memoryFolders.map((f) => (typeof f === "string" ? f : f.name ?? f.id)).filter(Boolean),
      ...documents.map((d) => d.folder).filter(Boolean),
    ]),
  ].slice(0, 60);
  const decision = await decide("memory.triage", {
    update,
    context: input?.reason ?? "",
    documents,
    folders,
  });
  const result = { ...decision.result, version: decision.version, model: decision.model };
  if (result.outcome === "keep-with-work")
    return { outcome: "not-memory", decision: result };
  const recorded = service.suggest(company, input, result, authority);
  return { ...recorded, decision: result };
}
