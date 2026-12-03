// Intelligence → Sources: where AI finds each Business Map object.
// Each object's sources live in intelligence/sources/<object>.md.
export type SourceEntry = { tool: string; reads: string };
export type Suggestion = SourceEntry & {
  role: "primary" | "also";
  reason: string;
};
export type ObjectSources = {
  id: string;
  object: string;
  primary: SourceEntry | null;
  also: SourceEntry[];
  suggested: Suggestion[];
  notes: string;
  source: string;
};
export type SourceFields = {
  title: string;
  summary: string;
  object: string;
  primary: SourceEntry | null;
  also: SourceEntry[];
  suggested: Suggestion[];
  body: string;
};
type ObjectLike = { id: string; name: string; group: string };
type GroupLike = { id: string; name: string };

export function emptySources(object: string): ObjectSources {
  return {
    id: `source.${object}`,
    object,
    primary: null,
    also: [],
    suggested: [],
    notes: "",
    source: `intelligence/sources/${object}.md`,
  };
}

export function departmentRows(
  groups: GroupLike[],
  objects: ObjectLike[],
  sources: ObjectSources[],
) {
  return groups
    .map((group) => {
      const rows = objects
        .filter((o) => o.group === group.id)
        .map((object) => ({
          object,
          sources:
            sources.find((s) => s.object === object.id) ??
            emptySources(object.id),
        }));
      const missing = rows.filter((r) => !r.sources.primary).length;
      const suggestions = rows.reduce(
        (n, r) => n + r.sources.suggested.length,
        0,
      );
      return { group, rows, missing, suggestions };
    })
    .filter((d) => d.rows.length);
}

const knownNames: Record<string, string> = {
  shopify: "Shopify",
  hubspot: "HubSpot",
  ga4: "GA4",
  google_analytics: "Google Analytics",
  googleanalytics: "Google Analytics",
  posthog: "PostHog",
  xero: "Xero",
  stripe: "Stripe",
  klaviyo: "Klaviyo",
  quickbooks: "QuickBooks",
  notion: "Notion",
  airtable: "Airtable",
  gorgias: "Gorgias",
  zendesk: "Zendesk",
  salesforce: "Salesforce",
  slack: "Slack",
};
export function toolName(id: string, titles: Record<string, string> = {}) {
  return (
    titles[id] ??
    knownNames[id.toLowerCase()] ??
    id.replace(/[-_.]+/g, " ").replace(/^\w/, (c) => c.toUpperCase())
  );
}

// A neutral, stable colour per tool so badges are recognisable without logos.
const palette = [
  "#4d7c3a",
  "#c2410c",
  "#b45309",
  "#1d4ed8",
  "#0e7490",
  "#7c3aed",
  "#be185d",
  "#475569",
];
export function toolColor(id: string) {
  let hash = 0;
  for (const c of id) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
  return palette[hash % palette.length];
}

export function withPrimary(
  current: ObjectSources,
  entry: SourceEntry | null,
): ObjectSources {
  return {
    ...current,
    primary: entry,
    also: entry
      ? current.also.filter((e) => e.tool !== entry.tool)
      : current.also,
  };
}
export function withAlso(
  current: ObjectSources,
  entry: SourceEntry,
  replacing?: string,
): ObjectSources {
  if (current.primary?.tool === entry.tool)
    throw new Error("That tool is already the primary source.");
  const others = current.also.filter(
    (e) => e.tool !== entry.tool && e.tool !== replacing,
  );
  const at = current.also.findIndex((e) => e.tool === (replacing ?? entry.tool));
  const also = [...others];
  also.splice(at === -1 ? also.length : at, 0, entry);
  return { ...current, also };
}
export function withoutAlso(current: ObjectSources, tool: string) {
  return { ...current, also: current.also.filter((e) => e.tool !== tool) };
}
export function accept(current: ObjectSources, index: number) {
  const suggestion = current.suggested[index];
  const rest = {
    ...current,
    suggested: current.suggested.filter((_, i) => i !== index),
  };
  const entry = { tool: suggestion.tool, reads: suggestion.reads };
  return suggestion.role === "primary"
    ? withPrimary(rest, entry)
    : withAlso(rest, entry);
}
export function dismiss(current: ObjectSources, index: number) {
  return {
    ...current,
    suggested: current.suggested.filter((_, i) => i !== index),
  };
}

export function sourceFields(
  sources: ObjectSources,
  objectName: string,
): SourceFields {
  return {
    title: objectName,
    summary: `Where AI finds ${objectName.toLowerCase()} records.`,
    object: sources.object,
    primary: sources.primary,
    also: sources.also,
    suggested: sources.suggested,
    body: sources.notes,
  };
}
