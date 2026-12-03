import { validateProcessReferences } from "./process-references.mjs";
import { compileLifecycle } from "./process-lifecycle.mjs";
import { compileDiscovery } from "./process-discovery.mjs";
export function compileProcesses(
  documents,
  objects,
  actions,
  tools = [],
  people = [],
) {
  const fail = (ok, doc, message) => {
    if (!ok) throw new Error(`${doc.source}: ${message}`);
  };
  const text = (value) => typeof value === "string" && value.trim().length > 0;
  const steps = documents.filter((d) => d.kind === "process-step");
  const byId = new Map(steps.map((s) => [s.id, s]));
  const claimed = new Set();
  const object = (id) => objects.find((o) => o.id === id);
  const array = (value, doc, name) => {
    fail(Array.isArray(value), doc, `${name} must be a list`);
    return value;
  };
  const unique = (values, doc, name) =>
    fail(new Set(values).size === values.length, doc, `duplicate ${name}`);
  const processDocs = documents.filter((d) => d.kind === "process");
  validateProcessReferences(processDocs);
  const processes = documents
    .filter((d) => d.kind === "process")
    .map((p) => {
      fail(
        p.group == null ||
          documents.some((d) => d.kind === "group" && d.id === p.group),
        p,
        `unknown responsible group ${p.group}`,
      );
      fail(
        p.definition_stage === undefined ||
          ["discovery", "mapped"].includes(p.definition_stage),
        p,
        "invalid definition_stage",
      );
      if (p.definition_stage === "discovery")
        return {
          ...compileDiscovery(p, objects, tools, people),
          process_role: p.process_role ?? "process",
          group: p.group ?? null,
          lifecycle: compileLifecycle(p, objects, actions, processDocs, tools),
        };
      fail(object(p.object), p, `unknown process object ${p.object}`);
      fail(
        object(p.object).properties.some(
          (prop) => prop.id === p.state_property,
        ),
        p,
        `unknown state property ${p.state_property}`,
      );
      for (const id of array(p.related_objects, p, "related_objects"))
        fail(object(id), p, `unknown related object ${id}`);
      for (const key of ["purpose", "prerequisites", "exceptions", "controls"])
        fail(p[key] === undefined || typeof p[key] === "string", p, `${key} must be text`);
      fail(
        p.trigger?.kind === "manual" && text(p.trigger.description),
        p,
        "trigger must describe a manual entry point",
      );
      if (p.clarification !== undefined)
        fail(
          typeof p.clarification === "string",
          p,
          "clarification must be text",
        );
      const toolIds = array(p.tools ?? [], p, "tools");
      const personIds = array(p.people ?? [], p, "people");
      unique(personIds, p, "person reference");
      for (const id of personIds)
        fail(
          people.some((person) => person.id === id),
          p,
          `unknown person reference ${id}`,
        );
      fail(
        p.example === undefined || typeof p.example === "boolean",
        p,
        "example must be boolean",
      );
      unique(toolIds, p, "tool reference");
      for (const id of toolIds)
        fail(
          tools.some((t) => t.id === id),
          p,
          `unknown tool reference ${id}`,
        );
      const ids = array(p.steps, p, "steps");
      unique(ids, p, "step reference");
      fail(ids.length > 0, p, "process needs steps");
      for (const id of ids) {
        fail(byId.has(id), p, `unknown step ${id}`);
        fail(
          !claimed.has(id),
          p,
          `step ${id} already belongs to another process`,
        );
        claimed.add(id);
      }
      fail(ids.includes(p.entry), p, "entry must reference a process step");
      const sipoc = {};
      const cardIds = [];
      for (const kind of ["suppliers", "inputs", "outputs", "customers"]) {
        sipoc[kind] = array(p.sipoc?.[kind], p, `sipoc.${kind}`).map((card) => {
          fail(
            text(card.id) && text(card.title),
            p,
            `${kind} card needs id and title`,
          );
          cardIds.push(card.id);
          if (card.object !== null && card.object !== undefined)
            fail(object(card.object), p, `unknown SIPOC object ${card.object}`);
          return { ...card, object: card.object ?? null };
        });
      }
      unique(cardIds, p, "SIPOC card ID");
      for (const [kind, refKey, target] of [
        ["inputs", "supplied_by", "suppliers"],
        ["outputs", "received_by", "customers"],
      ])
        for (const card of sipoc[kind]) {
          const refs = array(card[refKey], p, `${card.id}.${refKey}`);
          unique(refs, p, `${card.id} association`);
          fail(refs.length > 0, p, `${card.id} needs a ${refKey} association`);
          for (const ref of refs)
            fail(
              sipoc[target].some((c) => c.id === ref),
              p,
              `unknown ${target} reference ${ref}`,
            );
        }
      const resolved = ids.map((id) => {
        const s = byId.get(id);
        fail(
          [
            "task",
            "decision",
            "action",
            "human-input",
            "automation-proposal",
            "automation",
          ].includes(s.step_type),
          s,
          "invalid step_type",
        );
        fail(text(s.responsible), s, "responsible role needs text");
        fail(text(s.body), s, "instructions cannot be empty");
        const stepTools = array(s.tools ?? [], s, "tools");
        unique(stepTools, s, "tool reference");
        for (const id of stepTools)
          fail(
            toolIds.includes(id),
            s,
            `step tool ${id} must be declared on its process`,
          );
        fail(
          s.approval_required === undefined ||
            typeof s.approval_required === "boolean",
          s,
          "approval_required must be boolean",
        );
        if (s.approval_required)
          fail(
            s.step_type === "human-input",
            s,
            "approval requires a human-input step",
          );
        if (s.step_type === "automation")
          fail(
            p.example === true && s.automation?.mode === "demo",
            s,
            "automated steps currently require an example process and demo definition",
          );
        if (s.automation !== undefined) {
          fail(
            ["automation", "automation-proposal"].includes(s.step_type),
            s,
            "automation definition requires an automation step",
          );
          fail(
            s.automation.mode === "demo",
            s,
            "only demo automation definitions are supported",
          );
          for (const key of ["trigger", "operation", "result", "on_failure"])
            fail(text(s.automation[key]), s, `automation.${key} needs text`);
        }
        for (const [field, kind] of [
          ["inputs", "inputs"],
          ["outputs", "outputs"],
        ]) {
          const refs = array(s[field], s, field);
          unique(refs, s, `${field} reference`);
          for (const ref of refs)
            fail(
              sipoc[kind].some((c) => c.id === ref),
              s,
              `unknown ${field} reference ${ref}`,
            );
        }
        const outcomes = array(s.outcomes, s, "outcomes");
        unique(outcomes, s, "outcome");
        fail(outcomes.every(text), s, "outcomes need names");
        if (["decision", "human-input"].includes(s.step_type))
          fail(outcomes.length > 0, s, "decision/input step needs outcomes");
        if (s.step_type === "action") {
          const a = actions.find((a) => a.id === s.action);
          fail(
            a && a.object === p.object,
            s,
            "action must reference an action on the process object",
          );
        } else
          fail(
            s.action === null || s.action === undefined,
            s,
            "only action steps can bind an action",
          );
        const evidence = array(s.evidence, s, "evidence");
        unique(
          evidence.map((e) => e.id),
          s,
          "evidence ID",
        );
        fail(
          evidence.every(
            (e) =>
              text(e.id) &&
              text(e.title) &&
              ["text", "number", "boolean"].includes(e.type) &&
              typeof e.required === "boolean",
          ),
          s,
          "invalid evidence requirement",
        );
        return {
          id: s.id,
          title: s.title,
          summary: s.summary,
          step_type: s.step_type,
          responsible: s.responsible,
          inputs: s.inputs,
          outputs: s.outputs,
          outcomes,
          evidence,
          action: s.action ?? null,
          body: s.body,
          source: s.source,
          status: s.status,
          tools: stepTools,
          approval_required: s.approval_required ?? false,
          automation: s.automation ?? null,
        };
      });
      const transitions = array(p.transitions, p, "transitions");
      const routes = new Set();
      for (const edge of transitions) {
        fail(
          ids.includes(edge.from) && ids.includes(edge.to),
          p,
          "transition refers to a missing step",
        );
        fail(edge.from !== edge.to, p, "a transition cannot point to itself");
        fail(
          resolved
            .find((s) => s.id === edge.from)
            .outcomes.includes(edge.outcome),
          p,
          `unknown outcome ${edge.outcome} on ${edge.from}`,
        );
        const key = `${edge.from}/${edge.outcome}`;
        fail(!routes.has(key), p, `ambiguous route ${key}`);
        routes.add(key);
      }
      for (const s of resolved)
        for (const outcome of s.outcomes)
          fail(
            routes.has(`${s.id}/${outcome}`),
            s,
            `missing route for ${outcome}`,
          );
      const visited = new Set(),
        ordered = [];
      function visit(id) {
        if (visited.has(id)) return;
        visited.add(id);
        ordered.push(resolved.find((s) => s.id === id));
        for (const e of transitions.filter((e) => e.from === id)) visit(e.to);
      }
      visit(p.entry);
      fail(visited.size === ids.length, p, "unreachable process step");
      const terminals = resolved
        .filter((s) => !s.outcomes.length)
        .map((s) => s.id);
      fail(terminals.length > 0, p, "process needs an end step");
      const canEnd = new Set(terminals);
      let changed = true;
      while (changed) {
        changed = false;
        for (const e of transitions)
          if (canEnd.has(e.to) && !canEnd.has(e.from)) {
            canEnd.add(e.from);
            changed = true;
          }
      }
      fail(canEnd.size === ids.length, p, "a step has no route to an end");
      for (const output of sipoc.outputs)
        fail(
          resolved.some((s) => s.outputs.includes(output.id)),
          p,
          `output ${output.id} has no producing step`,
        );
      return {
        process_role: p.process_role ?? "process",
        group: p.group ?? null,
        lifecycle: compileLifecycle(p, objects, actions, processDocs, tools),
        id: p.id,
        title: p.title,
        summary: p.summary,
        owner: p.owner,
        status: p.status,
        source: p.source,
        body: p.body,
        object: p.object,
        state_property: p.state_property,
        related_objects: p.related_objects,
        purpose: p.purpose,
        trigger: p.trigger,
        prerequisites: p.prerequisites,
        exceptions: p.exceptions,
        controls: p.controls,
        clarification: p.clarification ?? "",
        tools: toolIds,
        people: personIds,
        example: p.example ?? false,
        definition_stage: "mapped",
        entry: p.entry,
        sipoc,
        steps: ordered,
        transitions,
        terminals,
      };
    });
  for (const step of steps)
    fail(claimed.has(step.id), step, "step does not belong to a process");
  return processes;
}
