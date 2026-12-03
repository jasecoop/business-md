// Rank paths and tool names above prose. Keep an inventory count so an empty
// match never implies that the caller has no accessible sources.
export function taskContext(task, station, definitions, company) {
  const words = new Set(task.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
  for (const word of "a an and are for from how i in is me of on our the to we with".split(
    " ",
  ))
    words.delete(word);
  function rank(title, body) {
    const name = title.toLowerCase(),
      text = body.toLowerCase();
    let score = 0;
    for (const word of words)
      score += name.includes(word) ? 4 : Number(text.includes(word));
    return score;
  }
  const docs = (station?.documents ?? []).concat(station?.extraMarkdown ?? []);
  const ordered = (rows) =>
    rows.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
  const documents = ordered(
    docs.map((doc) => ({ key: doc.source, score: rank(doc.source, doc.raw) })),
  )
    .filter((row) => row.score)
    .slice(0, 10)
    .map((row) => row.key);
  const tools = ordered(
    definitions.map((tool) => ({
      key: tool.name,
      score: rank(tool.name, tool.description ?? ""),
      description: (tool.description ?? "").slice(0, 400),
    })),
  )
    .slice(0, 24)
    .map((row) => ({
      name: row.key,
      description: row.description,
      keywordMatch: row.score > 0,
    }));
  // Intelligence sources: per object, which connected tool holds the real
  // record and what to read there. Instructions only, never company data.
  const sources = (station?.intelligence?.sources ?? [])
    .slice(0, 100)
    .map((s) => ({
      object: s.object,
      primary: s.primary,
      also: s.also,
      notes: (s.notes ?? "").slice(0, 400),
      path: s.source,
    }));
  const entrypoint = station?.agent?.entrypoint;
  return {
    company,
    revision: station?.revision ?? null,
    knowledgeAccessible: Boolean(station),
    entrypoint: docs.some((doc) => doc.source === entrypoint)
      ? entrypoint
      : null,
    documents,
    documentCount: docs.length,
    tools,
    connectedToolCount: definitions.length,
    sources,
    guidance: [
      ...(sources.length
        ? [
            "For a question about business data, find the object in sources: primary.tool holds the real record and primary.reads says what to read there. Use that tool, apply the notes, and say which source you used. An object with no primary source has no known home; say so rather than guessing.",
          ]
        : []),
      ...(station
        ? [
            "Read the entrypoint and relevant documents with read_document. Use search_documents with a narrower phrase or list_documents for additional sources.",
          ]
        : [
            "This connection grants tool access only. Ask for an authorized knowledge source if the task requires company documents.",
          ]),
      ...(definitions.length
        ? [
            "Inspect tools/list for full schemas and all available capabilities. Choose by the capability required for the task.",
          ]
        : [
            "No external tools are connected for this caller on this endpoint. If external data is needed, ask which system holds it and request the appropriate connection.",
          ]),
    ],
  };
}
