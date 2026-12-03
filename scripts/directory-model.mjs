export function compileDirectory(documents, groups) {
  const fail = (ok, d, message) => {
    if (!ok) throw new Error(`${d.source}: ${message}`);
  };
  const optionalText = (value) =>
    value === undefined || value === null || typeof value === "string";
  const people = documents
    .filter((d) => d.kind === "person")
    .map((d) => {
      fail(
        groups.some((g) => g.id === d.group),
        d,
        `unknown group reference ${d.group}`,
      );
      fail(optionalText(d.role), d, "role must be text");
      fail(optionalText(d.email), d, "email must be text");
      const email = d.email?.trim() ?? "";
      fail(
        !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
        d,
        "enter a valid email address",
      );
      return {
        id: d.id,
        title: d.title,
        summary: d.summary,
        group: d.group,
        role: d.role ?? "",
        email,
        body: d.body,
        source: d.source,
        status: d.status,
      };
    });
  const tools = documents
    .filter((d) => d.kind === "tool")
    .map((d) => {
      const resourceType = d.resource_type ?? "tool";
      fail(
        ["tool", "skill", "asset"].includes(resourceType),
        d,
        "resource_type must be tool, skill or asset",
      );
      fail(optionalText(d.url), d, "url must be text");
      const url = d.url?.trim() ?? "";
      if (url) {
        let parsed;
        try {
          parsed = new URL(url);
        } catch {
          /* Report below. */
        }
        fail(
          parsed &&
            ["http:", "https:"].includes(parsed.protocol) &&
            !parsed.username &&
            !parsed.password,
          d,
          "tool URL must be HTTP(S), without credentials",
        );
      }
      return {
        id: d.id,
        title: d.title,
        summary: d.summary,
        url,
        resourceType,
        body: d.body,
        source: d.source,
        status: d.status,
      };
    });
  return { people, tools };
}
