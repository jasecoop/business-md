export function compileOverview(doc, processes, people) {
  if (!doc) return null;
  const check = (ok, message) => {
    if (!ok) throw new Error(`${doc.source}: ${message}`);
  };
  const text = (v) => typeof v === "string" && v.trim().length > 0;
  const count = (v) => Number.isInteger(v) && v >= 0;
  const date = (v) => typeof v === "string" && Number.isFinite(Date.parse(v));
  check(
    doc.data_mode === "illustrative",
    "overview must identify illustrative data",
  );
  check(date(doc.as_of), "overview needs an as_of date");
  check(
    Array.isArray(doc.sales_weeks) && doc.sales_weeks.length > 0,
    "sales_weeks must be a nonempty list",
  );
  let previous = 0;
  for (const week of doc.sales_weeks) {
    check(
      date(week.start) &&
        date(week.end) &&
        Date.parse(week.start) <= Date.parse(week.end) &&
        Date.parse(week.end) <= Date.parse(doc.as_of),
      "invalid sales week dates",
    );
    check(
      Date.parse(week.start) > previous,
      "sales weeks must be ordered and non-overlapping",
    );
    previous = Date.parse(week.end);
    check(
      text(week.label) && [week.leads, week.won, week.lost].every(count),
      "sales week needs a label and nonnegative integer counts",
    );
  }
  check(
    Array.isArray(doc.opportunity_stages),
    "opportunity_stages must be a list",
  );
  check(
    doc.opportunity_stages.every((s) => text(s.title) && count(s.count)),
    "invalid opportunity stage",
  );
  check(Array.isArray(doc.tasks), "tasks must be a list");
  const ids = new Set();
  for (const task of doc.tasks) {
    check(text(task.id) && !ids.has(task.id), "duplicate or missing task ID");
    ids.add(task.id);
    check(
      text(task.title) && text(task.details) && text(task.actor),
      "task needs title, details and actor",
    );
    check(
      ["needs-input", "in-progress", "queued", "completed"].includes(
        task.status,
      ),
      "invalid task status",
    );
    check(
      date(task.time) && Date.parse(task.time) <= Date.parse(doc.as_of),
      "invalid task time",
    );
    check(
      Array.isArray(task.assigned_to) &&
        task.assigned_to.every((id) =>
          people.some((person) => person.id === id),
        ),
      "unknown task assignee",
    );
    const process = processes.find((p) => p.id === task.workflow);
    check(process, "unknown task workflow");
    check(
      !task.step || process.steps.some((s) => s.id === task.step),
      "unknown task step",
    );
    if (task.status === "needs-input")
      check(
        task.assigned_to.length > 0 && text(task.flag_reason),
        "flagged tasks need an assignee and reason",
      );
  }
  return {
    data_mode: doc.data_mode,
    as_of: doc.as_of,
    sales_weeks: doc.sales_weeks,
    opportunity_stages: doc.opportunity_stages,
    tasks: [...doc.tasks].sort(
      (a, b) => Date.parse(b.time) - Date.parse(a.time),
    ),
    source: doc.source,
  };
}
