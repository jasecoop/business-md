export function compileDiscovery(p, objects, tools, people) {
  const check = (ok, message) => {
    if (!ok) throw new Error(`${p.source}: ${message}`);
  };
  const refs = (value, available, label) => {
    check(Array.isArray(value), `${label} must be a list`);
    check(new Set(value).size === value.length, `duplicate ${label} reference`);
    for (const id of value)
      check(
        available.some((x) => x.id === id),
        `unknown ${label} reference ${id}`,
      );
    return value;
  };
  check(
    p.object == null || objects.some((o) => o.id === p.object),
    `unknown process object ${p.object}`,
  );
  const related_objects = refs(p.related_objects ?? [], objects, "object");
  const toolIds = refs(p.tools ?? [], tools, "tool");
  const personIds = refs(p.people ?? [], people, "person");
  check(p.status === "draft", "discovery processes must remain drafts");
  check(
    Array.isArray(p.steps) &&
      p.steps.length === 0 &&
      Array.isArray(p.transitions) &&
      p.transitions.length === 0 &&
      !p.entry,
    "discovery processes cannot declare execution routes; map the process first",
  );
  check(
    p.trigger?.kind === "manual" && typeof p.trigger.description === "string",
    "discovery trigger must be text",
  );
  for (const key of [
    "purpose",
    "prerequisites",
    "exceptions",
    "controls",
    "clarification",
    "cadence",
  ])
    check(
      p[key] === undefined || typeof p[key] === "string",
      `${key} must be text`,
    );
  const sipoc = {},
    ids = [];
  for (const kind of ["suppliers", "inputs", "outputs", "customers"]) {
    check(Array.isArray(p.sipoc?.[kind]), `sipoc.${kind} must be a list`);
    sipoc[kind] = p.sipoc[kind].map((c) => {
      check(
        typeof c.id === "string" &&
          c.id &&
          typeof c.title === "string" &&
          c.title,
        `${kind} needs id and title`,
      );
      ids.push(c.id);
      check(
        !c.object || objects.some((o) => o.id === c.object),
        `unknown SIPOC object ${c.object}`,
      );
      return { ...c, object: c.object ?? null };
    });
  }
  check(new Set(ids).size === ids.length, "duplicate SIPOC card ID");
  for (const [kind, key, target] of [
    ["inputs", "supplied_by", "suppliers"],
    ["outputs", "received_by", "customers"],
  ])
    for (const c of sipoc[kind]) refs(c[key], sipoc[target], key);
  return {
    id: p.id,
    title: p.title,
    summary: p.summary,
    owner: p.owner,
    status: p.status,
    source: p.source,
    body: p.body,
    object: p.object ?? "",
    state_property: "",
    related_objects,
    purpose: p.purpose ?? "",
    trigger: p.trigger,
    prerequisites: p.prerequisites ?? "",
    exceptions: p.exceptions ?? "",
    controls: p.controls ?? "",
    clarification: p.clarification ?? "",
    cadence: p.cadence ?? "",
    tools: toolIds,
    people: personIds,
    definition_stage: "discovery",
    entry: "",
    sipoc,
    steps: [],
    transitions: [],
    terminals: [],
  };
}
