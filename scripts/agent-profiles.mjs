// Agent profiles are reusable instructions, never evidence of a running process.
export function compileAgents(documents, groups, processes, tools) {
  const check = (ok, path, message) => { if (!ok) throw new Error(`${path}: ${message}`); };
  const profiles = documents.filter((d) => d.kind === "agent").map((doc) => {
    check(["_shared/agents/profiles/", "resources/agents/profiles/"].some(p => doc.source.startsWith(p)), doc.source, "agent profiles belong in resources/agents/profiles (or the legacy agent shelf)");
    check(["coordinator", "specialist"].includes(doc.role), doc.source, "invalid agent role");
    check(["user", "system"].includes(doc.origin), doc.source, "invalid agent origin");
    check(doc.group == null || groups.some((g) => g.id === doc.group), doc.source, "unknown agent department");
    check(typeof doc.body === "string" && doc.body.trim().length > 0, doc.source, "agent instructions are required");
    for (const [key, available] of [["processes", processes], ["tools", tools]]) {
      check(Array.isArray(doc[key]) && new Set(doc[key]).size === doc[key].length, doc.source, `${key} must be unique references`);
      for (const id of doc[key]) check(available.some((d) => d.id === id), doc.source, `unknown ${key} reference ${id}`);
    }
    return { id: doc.id, title: doc.title, summary: doc.summary, status: doc.status, owner: doc.owner, group: doc.group ?? null, role: doc.role, origin: doc.origin, processes: doc.processes, tools: doc.tools, body: doc.body, source: doc.source, updated: doc.updated };
  });
  check(profiles.filter((p) => p.role === "coordinator" && p.status === "active").length <= 1, "agents", "only one active Work Coordinator is allowed per company");
  return profiles;
}
