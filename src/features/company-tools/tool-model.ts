// Interaction model for the frontend review. This is not an authorization boundary.
export type ToolKind = "composio" | "mcp" | "record";
export type ResourceType = "tool" | "skill" | "asset";
export const resourceLabels = {
  tool: "Tools",
  skill: "Skills",
  asset: "Assets",
};
export const resourceRoutes = {
  tool: "/tools",
  skill: "/skills",
  asset: "/assets",
};
export type CompanyTool = {
  resourceType?: ResourceType;
  id: string;
  revision?: string;
  title: string;
  summary: string;
  kind: ToolKind;
  provider?: string;
  url: string;
  endpoint: string;
  auth?: "public" | "bearer" | "oauth";
  scope?: string;
  audience: "all" | "departments";
  departments: string[];
  enabled: boolean;
  source?: string;
};
export type PreviewUser = { id: string; admin: boolean; departments: string[] };
export type ConnectionState = "connected" | "expired" | "error";
export type PreviewState = {
  version: 1;
  company: string;
  tools: CompanyTool[];
  connections: Record<string, Record<string, ConnectionState>>;
};

export const kindLabels: Record<ToolKind, string> = {
  composio: "Connected app",
  mcp: "Custom MCP",
  record: "Tool record",
};

export function availableTo(tool: CompanyTool, user: PreviewUser) {
  return (
    tool.enabled &&
    (tool.audience === "all" ||
      tool.departments.some((id) => user.departments.includes(id)))
  );
}

export function visibleTools(tools: CompanyTool[], user: PreviewUser) {
  return user.admin ? tools : tools.filter((tool) => availableTo(tool, user));
}

export function connectedTools(state: PreviewState, user: PreviewUser) {
  return state.tools.filter(
    (tool) =>
      tool.kind !== "record" &&
      availableTo(tool, user) &&
      state.connections[user.id]?.[tool.id] === "connected",
  );
}

// Reject credentials and non-HTTPS URLs even in the preview; no secrets are collected.
export function safeUrl(value: string) {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash
    );
  } catch {
    return false;
  }
}

export function validateTool(tool: CompanyTool, departmentIds: string[]) {
  if (!["tool", "skill", "asset"].includes(tool.resourceType ?? "tool"))
    return "Choose Tools, Skills or Assets.";
  if ((tool.resourceType ?? "tool") !== "tool" && tool.kind !== "record")
    return "Skills and assets cannot have app connections.";
  if (!tool.title.trim()) return "Enter a tool name.";
  if (!tool.summary.trim())
    return "Add a short description of what this tool is used for.";
  if (
    tool.audience === "departments" &&
    !tool.departments.some((id) => departmentIds.includes(id))
  )
    return "Select at least one department, or choose everyone in the company.";
  if (tool.kind === "mcp" && !safeUrl(tool.endpoint))
    return "Enter an HTTPS MCP endpoint without credentials, query parameters or a fragment.";
  if (tool.url && !safeUrl(tool.url))
    return "Enter an HTTPS website without credentials, query parameters or a fragment.";
  if (tool.kind === "composio" && !tool.provider)
    return "Choose an app from the catalogue.";
  return "";
}

export function replaceTool(
  state: PreviewState,
  tool: CompanyTool,
): PreviewState {
  const tools = state.tools.some((item) => item.id === tool.id)
    ? state.tools.map((item) => (item.id === tool.id ? tool : item))
    : [...state.tools, tool];
  return { ...state, tools };
}

export function removeTool(state: PreviewState, id: string): PreviewState {
  return {
    ...state,
    tools: state.tools.filter((tool) => tool.id !== id),
    connections: Object.fromEntries(
      Object.entries(state.connections).map(([user, connections]) => [
        user,
        Object.fromEntries(
          Object.entries(connections).filter(([tool]) => tool !== id),
        ),
      ]),
    ),
  };
}

export function previewKey(company: string) {
  return `control-station:company-tools-preview:v1:${company}`;
}

export function parsePreview(
  raw: string | null,
  company: string,
): PreviewState | null {
  if (!raw) return null;
  try {
    const state: unknown = JSON.parse(raw);
    if (!state || typeof state !== "object") return null;
    const value = state as PreviewState;
    if (
      value.version !== 1 ||
      value.company !== company ||
      !Array.isArray(value.tools) ||
      !value.connections ||
      typeof value.connections !== "object" ||
      Array.isArray(value.connections)
    )
      return null;
    const ids = new Set<string>();
    for (const tool of value.tools) {
      if (
        !tool ||
        typeof tool !== "object" ||
        typeof tool.id !== "string" ||
        !tool.id ||
        ids.has(tool.id)
      )
        return null;
      ids.add(tool.id);
      if (
        !["composio", "mcp", "record"].includes(tool.kind) ||
        !["all", "departments"].includes(tool.audience) ||
        typeof tool.enabled !== "boolean"
      )
        return null;
      if (
        ![tool.title, tool.summary, tool.url, tool.endpoint].every(
          (text) => typeof text === "string",
        ) ||
        !Array.isArray(tool.departments) ||
        !tool.departments.every((id) => typeof id === "string")
      )
        return null;
      if (
        (tool.provider !== undefined && typeof tool.provider !== "string") ||
        (tool.source !== undefined && typeof tool.source !== "string")
      )
        return null;
      if (
        (tool.url && !safeUrl(tool.url)) ||
        (tool.endpoint && !safeUrl(tool.endpoint))
      )
        return null;
    }
    for (const connections of Object.values(value.connections)) {
      if (
        !connections ||
        typeof connections !== "object" ||
        Array.isArray(connections) ||
        !Object.values(connections).every((status) =>
          ["connected", "expired", "error"].includes(status),
        )
      )
        return null;
    }
    return value;
  } catch {
    return null;
  }
}

// A small illustrative catalogue, not a live Composio discovery result.
export const appChoices = [
  {
    id: "gmail",
    title: "Gmail",
    summary: "Read email and prepare replies from your own mailbox.",
    category: "Communication",
    url: "https://mail.google.com",
    mark: "G",
    color: "#b74738",
  },
  {
    id: "slack",
    title: "Slack",
    summary: "Find conversations and work with your team's channels.",
    category: "Communication",
    url: "https://slack.com",
    mark: "S",
    color: "#6c4675",
  },
  {
    id: "googledrive",
    title: "Google Drive",
    summary: "Find and work with the files you have access to.",
    category: "Knowledge",
    url: "https://drive.google.com",
    mark: "D",
    color: "#36836b",
  },
  {
    id: "notion",
    title: "Notion",
    summary: "Find company knowledge, pages and project notes.",
    category: "Knowledge",
    url: "https://notion.so",
    mark: "N",
    color: "#353535",
  },
  {
    id: "hubspot",
    title: "HubSpot",
    summary: "Work with contacts, companies and sales opportunities.",
    category: "Sales",
    url: "https://hubspot.com",
    mark: "H",
    color: "#b95632",
  },
  {
    id: "github",
    title: "GitHub",
    summary: "Read repositories and manage issues and pull requests.",
    category: "Development",
    url: "https://github.com",
    mark: "GH",
    color: "#444c63",
  },
] as const;

export function seedPreview(
  company: string,
  records: {
    id: string;
    title: string;
    summary: string;
    url: string;
    source: string;
  }[],
  departmentIds: string[],
): PreviewState {
  const tools: CompanyTool[] = records.map((tool) => ({
    ...tool,
    url: safeUrl(tool.url) ? tool.url : "",
    endpoint: "",
    kind: "record",
    audience: "all",
    departments: [],
    enabled: true,
  }));
  // Sample connections are confined to the labelled review state; source records are untouched.
  for (const [index, app] of appChoices.slice(0, 3).entries()) {
    const existing = tools.find(
      (tool) => tool.title.toLowerCase() === app.title.toLowerCase(),
    );
    const sample: CompanyTool = {
      id: existing?.id ?? `preview.${app.id}`,
      title: app.title,
      summary: existing?.summary || app.summary,
      url: app.url,
      endpoint: "",
      provider: app.id,
      kind: "composio",
      audience: index === 1 && departmentIds.length ? "departments" : "all",
      departments: index === 1 ? departmentIds.slice(0, 1) : [],
      enabled: true,
      source: existing?.source,
    };
    if (existing) tools[tools.indexOf(existing)] = sample;
    else tools.push(sample);
  }
  return { version: 1, company, tools, connections: {} };
}
