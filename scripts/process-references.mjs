// Shared definitions form a DAG; handoff/feedback edges may form business loops.
export function validateProcessReferences(processes) {
  const byId = new Map(processes.map((p) => [p.id, p]));
  const roots = processes.filter((p) => p.process_role === "company-root");
  if (roots.length > 1)
    throw new Error("Only one company process map is allowed per company");
  for (const p of processes)
    if (
      p.process_role !== undefined &&
      !["company-root", "process"].includes(p.process_role)
    )
      throw new Error(`${p.source}: invalid process_role`);
  const visited = new Set(),
    active = new Set();
  function visit(id) {
    if (active.has(id))
      throw new Error(
        `${byId.get(id)?.source}: process references contain a cycle`,
      );
    if (visited.has(id)) return;
    active.add(id);
    for (const c of byId.get(id)?.lifecycle?.containers ?? [])
      for (const ref of c.references ?? []) {
        if (!byId.has(ref.process))
          throw new Error(
            `${byId.get(id).source}: unknown referenced process ${ref.process}`,
          );
        visit(ref.process);
      }
    active.delete(id);
    visited.add(id);
  }
  for (const p of processes) visit(p.id);
}
