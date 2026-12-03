import brain from "../../lib/brain";
export function processTrail() {
  const query = window.location.hash.split("?")[1] ?? "";
  return [...new Set((new URLSearchParams(query).get("via") ?? "").split(","))]
    .filter((id) => brain.processes.some((p) => p.id === id))
    .slice(0, 20);
}
export function processHref(id: string, trail: string[] = []) {
  if (brain.processes.find((p) => p.id === id)?.process_role === "company-root")
    return "#/processes";
  return `#/processes/${id}${trail.length ? `?via=${encodeURIComponent(trail.join(","))}` : ""}`;
}
export function referenceWouldCycle(
  target: string,
  owner: string,
  visited = new Set<string>(),
): boolean {
  if (target === owner) return true;
  if (visited.has(target)) return false;
  visited.add(target);
  return (
    brain.processes.find((p) => p.id === target)?.lifecycle?.containers ?? []
  ).some((c) =>
    (c.references ?? []).some((r) =>
      referenceWouldCycle(r.process, owner, visited),
    ),
  );
}
