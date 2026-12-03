import { validateStarts } from "./process-starts.mjs";
// Lifecycle definitions reference the ontology; they never execute actions.
// `tools` are the company's tool records; a step may name the tools it uses.
export function compileLifecycle(process, objects, actions, processes = [], tools = []) {
  const check = (ok, message) => {
    if (!ok) throw new Error(`${process.source}: lifecycle ${message}`);
  };
  const text = (v) => typeof v === "string" && v.trim().length > 0;
  const list = (v, label) => {
    check(Array.isArray(v), `${label} must be a list`);
    return v;
  };
  const unique = (xs, label) =>
    check(new Set(xs).size === xs.length, `duplicate ${label}`);
  const model = process.lifecycle ?? {
    version: 1,
    notes: "Lifecycle not mapped yet. The procedure is preserved separately.",
    containers: [],
  };
  check(model && model.version === 1, "unsupported version");
  check(typeof model.notes === "string", "notes must be text");
  const containers = list(model.containers, "containers");
  unique(
    containers.map((c) => c.id),
    "container ID",
  );
  const position = (item) => {
    if (item.position !== undefined)
      check(
        item.position &&
          Number.isFinite(item.position.x) &&
          Number.isFinite(item.position.y) &&
          Math.abs(item.position.x) <= 1000000 &&
          Math.abs(item.position.y) <= 1000000,
        "canvas position must contain finite x/y coordinates within the canvas",
      );
  };
  const bindings = new Set();
  const compiled = containers.map((c) => {
    check(
      text(c.id) && /^[a-z][a-z0-9.-]*$/.test(c.id) && text(c.title),
      "container needs a stable ID and title",
    );
    position(c);
    check(typeof c.notes === "string", "container notes must be text");
    check(
      c.parent === null || containers.some((p) => p.id === c.parent),
      `unknown parent ${c.parent}`,
    );
    const ancestry = new Set([c.id]);
    let parent = c.parent;
    while (parent) {
      check(!ancestry.has(parent), "container hierarchy contains a cycle");
      ancestry.add(parent);
      parent = containers.find((p) => p.id === parent)?.parent;
    }
    const object = objects.find((o) => o.id === c.object);
    check(c.object === null || object, `unknown object ${c.object}`);
    const property = object?.properties.find((p) => p.id === c.state_property);
    check(
      c.state_property === null || property,
      `unknown state property ${c.state_property}`,
    );
    if (property) {
      check(
        ["text", "enum"].includes(property.type),
        "state property must be text or enum",
      );
      const binding = `${c.object}/${c.state_property}`;
      check(
        !bindings.has(binding),
        "each object/state property needs a single container",
      );
      bindings.add(binding);
    }
    const references = list(c.references ?? [], "process references");
    unique(
      references.map((r) => r.id),
      "process reference ID",
    );
    for (const r of references) {
      check(
        text(r.id) && /^[a-z][a-z0-9.-]*$/.test(r.id),
        "process reference needs a stable ID",
      );
      check(
        processes.some((p) => p.id === r.process),
        `unknown referenced process ${r.process}`,
      );
      position(r);
    }
    const nodeIds = new Set([
      ...references.map((r) => `reference:${r.id}`),
      ...containers
        .filter((item) => item.parent === c.id)
        .map((item) => `container:${item.id}`),
    ]);
    const handoffs = list(c.handoffs ?? [], "process handoffs");
    unique(
      handoffs.map((h) => h.id),
      "handoff ID",
    );
    for (const h of handoffs) {
      check(text(h.id) && text(h.title), "handoff needs ID and title");
      check(
        nodeIds.has(h.from) && nodeIds.has(h.to) && h.from !== h.to,
        "handoff must connect two processes in this map",
      );
      check(
        ["handoff", "feedback", "information"].includes(h.kind),
        "invalid handoff kind",
      );
      check(
        h.object === null || objects.some((o) => o.id === h.object),
        "unknown handoff object",
      );
      check(typeof h.notes === "string", "handoff notes must be text");
    }
    const states = list(c.states, "states");
    unique(
      states.map((s) => s.value),
      "state value",
    );
    for (const s of states) {
      position(s);
      check(text(s.value) && text(s.label), "state needs value and label");
      check(
        typeof s.initial === "boolean" && typeof s.terminal === "boolean",
        "state flags must be boolean",
      );
      if (property?.type === "enum")
        check(
          property.options.includes(s.value),
          `state ${s.value} is not an allowed value of ${c.state_property}`,
        );
    }
    const transitions = list(c.transitions, "transitions");
    unique(
      transitions.map((t) => t.id),
      "transition ID",
    );
    for (const t of transitions) {
      position(t);
      if (t.handles !== undefined) {
        check(
          t.handles &&
            typeof t.handles === "object" &&
            !Array.isArray(t.handles),
          "connection handles must be an object",
        );
        for (const [edge, sides] of Object.entries(t.handles))
          check(
            ["input", "output"].includes(edge) &&
              Array.isArray(sides) &&
              sides.length === 2 &&
              sides.every((side) =>
                ["left", "right", "top", "bottom"].includes(side),
              ),
            "invalid connection handle side",
          );
      }
      check(text(t.id) && text(t.title), "transition needs ID and title");
      const mentions = list(t.mentions ?? [], "object mentions");
      unique(
        mentions.map((m) => m.label?.toLowerCase()),
        "object mention label",
      );
      for (const m of mentions) {
        check(
          objects.some((o) => o.id === m.object),
          `unknown mentioned object ${m.object}`,
        );
        check(
          text(m.label) &&
            t.title.toLowerCase().includes(m.label.toLowerCase()),
          "object mention label must appear in action title",
        );
      }
      check(
        (t.from === null || states.some((s) => s.value === t.from)) &&
          (t.to === null || states.some((s) => s.value === t.to)),
        "transition references a missing state",
      );
      check(
        t.from === null || t.to === null || t.from !== t.to,
        "transition must change state",
      );
      check(
        !states.find((s) => s.value === t.from)?.terminal,
        "terminal state cannot have outgoing transitions",
      );
      check(
        ["manual", "automatic", "external"].includes(t.trigger),
        "invalid transition trigger",
      );
      check(typeof t.notes === "string", "transition notes must be text");
      if (t.tools !== undefined) {
        const used = list(t.tools, "step tools");
        unique(used, "step tool");
        for (const id of used)
          check(
            tools.some((tool) => tool.id === id),
            `unknown tool ${id} on “${t.title}”`,
          );
      }
      check(
        t.step === null || (process.steps ?? []).includes(t.step),
        `unknown step ${t.step}`,
      );
      const action = actions.find((a) => a.id === t.action);
      check(t.action === null || action, `unknown action ${t.action}`);
      if (action) {
        check(
          property && action.object === c.object,
          "action must target the container object and a bound state property",
        );
        check(
          t.to === null ||
            action.effects.some(
              (e) => e.property === c.state_property && e.set === t.to,
            ),
          `action ${t.action} does not set ${c.state_property} to ${t.to}`,
        );
        check(
          t.from === null ||
            action.preconditions
              .filter((p) => p.property === c.state_property)
              .every((p) => p.equals === t.from),
          `action ${t.action} precondition conflicts with input state ${t.from}`,
        );
      }
      check(
        t.trigger !== "external" || t.action === null,
        "external transitions cannot bind a platform action",
      );
    }
    const starts = c.starts ?? [];
    validateStarts(starts, {
      check,
      position,
      states,
      transitions,
      nodeIds,
      objects,
      processes,
      processId: process.id,
    });
    const issues = [];
    for (const start of starts) {
      if (!start.target)
        issues.push("Connect the Start element to a state, action or process.");
      if (
        ["schedule", "object-change", "process", "external"].includes(
          start.event.kind,
        )
      )
        issues.push(
          "Start event is a definition; no event listener or scheduler is connected.",
        );
    }
    const composition =
      references.length > 0 || containers.some((item) => item.parent === c.id);
    if (!composition || states.length || transitions.length) {
      if (!object) issues.push("Choose the process object.");
      if (!property) issues.push("Choose its state property.");
      if (!states.length) issues.push("Define the possible states.");
    }
    if (
      states.length &&
      !starts.some((s) => s.target) &&
      !states.some((s) => s.initial)
    )
      issues.push("Mark an initial state.");
    if (states.length && !states.some((s) => s.terminal))
      issues.push(
        "Mark a completion state, or document a continuous lifecycle in the notes.",
      );
    if (states.length > 1 && !transitions.length)
      issues.push("Define the state transitions.");
    const reached = new Set([
      ...states.filter((s) => s.initial).map((s) => s.value),
      ...starts.flatMap((s) =>
        s.target?.startsWith("state:") ? [s.target.slice(6)] : [],
      ),
      ...starts.flatMap((s) => {
        const action = transitions.find(
          (t) => `transition:${t.id}` === s.target,
        );
        return action?.from === null && action.to !== null ? [action.to] : [];
      }),
    ]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const t of transitions)
        if (
          t.from !== null &&
          t.to !== null &&
          reached.has(t.from) &&
          !reached.has(t.to)
        ) {
          reached.add(t.to);
          changed = true;
        }
    }
    for (const s of states)
      if (!reached.has(s.value))
        issues.push(
          `State “${s.label}” is not reachable from an initial state.`,
        );
    for (const t of transitions) {
      if (
        (t.from === null &&
          !starts.some((s) => s.target === `transition:${t.id}`)) ||
        t.to === null
      )
        issues.push(`Connect “${t.title}” to its input and output states.`);
      if (!t.action && t.trigger !== "external")
        issues.push(`Connect “${t.title}” to an ontology action.`);
      const action = actions.find((a) => a.id === t.action);
      if (
        action &&
        t.from !== null &&
        !action.preconditions.some(
          (p) => p.property === c.state_property && p.equals === t.from,
        )
      )
        issues.push(
          `“${t.title}” has no action precondition restricting its input state.`,
        );
      if (t.trigger === "automatic")
        issues.push(
          `“${t.title}” proposes automation; no executor is connected.`,
        );
      if (t.trigger === "external")
        issues.push(`“${t.title}” needs an external change-log source.`);
    }
    return { ...c, issues };
  });
  return { version: 1, notes: model.notes, containers: compiled };
}
