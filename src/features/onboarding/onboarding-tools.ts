// Saving the tools picked during onboarding to the company tools catalogue,
// and searching the app catalogue. Network access is passed in so the logic
// can be tested against a fixture company.
import {
  appChoices,
  type CompanyTool,
} from "../company-tools/tool-model.ts";
import type { ToolPick } from "./onboarding-model.ts";

export type CatalogueApp = {
  id: string;
  title: string;
  summary: string;
  category: string;
  url: string;
};
export type ToolsData = {
  tools: CompanyTool[];
  connections: Record<string, string>;
};
export type ToolsApi = {
  list(): Promise<ToolsData>;
  save(tool: CompanyTool): Promise<unknown>;
};

const same = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

// The catalogue entry a pick already corresponds to: the one saved for it
// before, the same app, or a tool with the same name.
export function findExisting(pick: ToolPick, tools: CompanyTool[]) {
  return (
    tools.find((t) => pick.id && t.id === pick.id) ??
    tools.find((t) => pick.provider && t.provider === pick.provider) ??
    tools.find((t) => same(t.title, pick.title))
  );
}

export function newTool(
  pick: ToolPick,
  business: string,
  kind: "composio" | "record",
): CompanyTool {
  return {
    id: `tool.${crypto.randomUUID()}`,
    resourceType: "tool",
    title: pick.title.trim(),
    // The catalogue requires a short description.
    summary:
      pick.summary.trim().slice(0, 500) ||
      `Used at ${business.trim() || "the business"}.`,
    kind,
    // Own tools are stored without a provider.
    provider: kind === "composio" ? pick.provider : undefined,
    url: pick.url ?? "",
    endpoint: "",
    audience: "all",
    departments: [],
    enabled: true,
  };
}

// Add the picks to the catalogue, reusing entries that already exist, so
// running onboarding twice never duplicates a tool. A catalogue app that
// can't be saved as an app connection (for example, without a Composio key)
// is kept as a plain tool record to connect later.
export async function saveToolPicks(
  picks: ToolPick[],
  business: string,
  api: ToolsApi,
): Promise<ToolPick[]> {
  const { tools } = await api.list();
  const saved: ToolPick[] = [];
  for (const pick of picks) {
    const existing = findExisting(pick, tools);
    if (existing) {
      saved.push({ ...pick, id: existing.id, kind: existing.kind });
      continue;
    }
    let tool = newTool(pick, business, pick.provider ? "composio" : "record");
    try {
      await api.save(tool);
    } catch (e) {
      if (tool.kind !== "composio") throw e;
      tool = newTool(pick, business, "record");
      await api.save(tool);
    }
    tools.push(tool);
    saved.push({ ...pick, id: tool.id, kind: tool.kind });
  }
  return saved;
}

// More common business apps (the ones onboarding knows the records of), so
// the offline list still finds them. IDs are Composio toolkit slugs.
const moreApps: CatalogueApp[] = [
  ["shopify", "Shopify", "Commerce", "https://www.shopify.com"],
  ["woocommerce", "WooCommerce", "Commerce", "https://woocommerce.com"],
  ["stripe", "Stripe", "Payments", "https://stripe.com"],
  ["salesforce", "Salesforce", "CRM", "https://www.salesforce.com"],
  ["pipedrive", "Pipedrive", "CRM", "https://www.pipedrive.com"],
  ["xero", "Xero", "Accounting", "https://www.xero.com"],
  ["quickbooks", "QuickBooks", "Accounting", "https://quickbooks.intuit.com"],
  ["outlook", "Outlook", "Communication", "https://outlook.office.com"],
  ["googlecalendar", "Google Calendar", "Scheduling", "https://calendar.google.com"],
  ["calendly", "Calendly", "Scheduling", "https://calendly.com"],
  ["asana", "Asana", "Projects", "https://asana.com"],
  ["trello", "Trello", "Projects", "https://trello.com"],
  ["jira", "Jira", "Projects", "https://www.atlassian.com/software/jira"],
  ["linear", "Linear", "Projects", "https://linear.app"],
  ["zendesk", "Zendesk", "Support", "https://www.zendesk.com"],
  ["intercom", "Intercom", "Support", "https://www.intercom.com"],
  ["mailchimp", "Mailchimp", "Marketing", "https://mailchimp.com"],
].map(([id, title, category, url]) => ({
  id,
  title,
  summary: "",
  category,
  url,
}));

// The static app list, used when the catalogue search is unavailable.
export function localApps(term: string): CatalogueApp[] {
  const q = term.trim().toLowerCase();
  if (!q) return [];
  return [
    ...appChoices.map(({ id, title, summary, category, url }) => ({
      id,
      title,
      summary,
      category,
      url,
    })),
    ...moreApps,
  ].filter((app) =>
    `${app.title} ${app.category}`.toLowerCase().includes(q),
  );
}

export async function searchApps(
  term: string,
  search: (term: string) => Promise<CatalogueApp[]>,
): Promise<CatalogueApp[]> {
  try {
    const found = await search(term.trim());
    return Array.isArray(found) && found.length ? found : localApps(term);
  } catch {
    return localApps(term);
  }
}

// Keyboard movement through the result list, wrapping at both ends.
export function moveActive(index: number, by: 1 | -1, count: number) {
  if (count <= 0) return -1;
  return (index + by + count) % count;
}

// A soft tinted letter avatar for a tool, stable for the same name.
const tints = [
  ["#FDECEC", "#C5221F"],
  ["#EAF5E3", "#3F7A16"],
  ["#E8F4FB", "#0369A1"],
  ["#F1ECFB", "#6D28D9"],
  ["#FEF3E2", "#B45309"],
  ["#E9F6F4", "#0F766E"],
];
export function toolTint(title: string) {
  let hash = 0;
  for (const ch of title.trim().toLowerCase())
    hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const [background, color] = tints[hash % tints.length];
  return { background, color };
}
