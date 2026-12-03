// Start events describe entry points, not active subscriptions or scheduled jobs.
export function validateStarts(
  starts,
  {
    check,
    position,
    states,
    transitions,
    nodeIds,
    objects,
    processes,
    processId,
  },
) {
  check(Array.isArray(starts), "starts must be a list");
  check(
    new Set(starts.map((s) => s.id)).size === starts.length,
    "duplicate start ID",
  );
  const text = (value) => typeof value === "string" && value.trim().length > 0;
  const targets = new Set([
    ...nodeIds,
    ...states.map((s) => `state:${s.value}`),
    ...transitions.map((t) => `transition:${t.id}`),
  ]);
  for (const start of starts) {
    check(
      text(start.id) && /^[a-z][a-z0-9.-]*$/.test(start.id),
      "start needs a stable ID",
    );
    position(start);
    check(
      start.target === null || targets.has(start.target),
      "start target must be a state, action or process in this map",
    );
    if (start.handles !== undefined)
      check(
        Array.isArray(start.handles) &&
          start.handles.length === 2 &&
          start.handles.every((s) =>
            ["left", "right", "top", "bottom"].includes(s),
          ),
        "invalid start connection handles",
      );
    const event = start.event;
    check(
      event &&
        [
          "manual",
          "parent",
          "schedule",
          "object-change",
          "process",
          "external",
        ].includes(event.kind),
      "invalid start event kind",
    );
    if (event.kind === "schedule") {
      check(
        ["daily", "weekly", "monthly"].includes(event.frequency),
        "invalid start schedule frequency",
      );
      check(
        typeof event.time === "string" &&
          /^([01]\d|2[0-3]):[0-5]\d$/.test(event.time),
        "start schedule needs a valid time",
      );
      let zone = false;
      try {
        if (text(event.timezone)) {
          new Intl.DateTimeFormat("en", { timeZone: event.timezone });
          zone = true;
        }
      } catch {
        /* invalid zone */
      }
      check(zone, "start schedule needs a valid timezone");
      check(
        Number.isInteger(event.weekday) &&
          event.weekday >= 0 &&
          event.weekday <= 6,
        "invalid schedule weekday",
      );
      check(
        Number.isInteger(event.day) && event.day >= 1 && event.day <= 28,
        "monthly schedule day must be 1–28",
      );
    }
    if (event.kind === "object-change") {
      const object = objects.find((o) => o.id === event.object);
      check(object, "unknown start object");
      const property = object.properties.find((p) => p.id === event.property);
      check(
        property && ["text", "enum"].includes(property.type),
        "start property must be a text or enum property of its object",
      );
      check(
        event.value === null || text(event.value),
        "start change value must be text or null",
      );
      if (property.type === "enum" && event.value !== null)
        check(
          property.options.includes(event.value),
          "start value is not an allowed property value",
        );
    }
    if (event.kind === "process") {
      check(
        event.process !== processId &&
          processes.some((p) => p.id === event.process),
        "unknown or self-referencing start process",
      );
      check(
        ["completed", "handoff"].includes(event.signal),
        "invalid start process signal",
      );
    }
    if (event.kind === "external")
      check(
        text(event.source) && text(event.event),
        "external start needs a source and event name",
      );
  }
}
