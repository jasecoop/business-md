import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

// Logical names keep older installations readable while each workspace has one
// physical home for its records. config.md explicitly selects the layout.
export const folderLayoutPaths = {
  "company.md": "config.md",
  "business-map/groups": "processes/departments",
  "business-map/objects": "processes/objects",
  "business-map/properties": "processes/properties",
  "business-map/relationships": "processes/links",
  "business-map/actions": "processes/actions",
  "tools": "resources/tools",
  "_shared/agents": "resources/agents",
  "_shared/skills": "resources/skills",
};
const cache = new Map();
export function configurationPath(root) {
  return existsSync(join(root, "config.md")) ? "config.md" : "company.md";
}
export function workspaceLayout(root) {
  const file = join(root, configurationPath(root));
  if (!existsSync(file)) return { version: 1, paths: {} };
  const stat = statSync(file), stamp = `${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}`;
  if (cache.get(file)?.stamp === stamp) return cache.get(file).layout;
  const raw = readFileSync(file, "utf8");
  const data = parse(raw.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? "{}");
  const version = data?.layout_version ?? 1;
  if (![1, 2].includes(version)) throw new Error("Unsupported workspace layout version.");
  const paths = version === 2 ? { ...folderLayoutPaths } : {};
  if (configurationPath(root) === "config.md") paths["company.md"] = "config.md";
  for (const [from, to] of Object.entries(paths)) {
    if (typeof to !== "string" || !to || [from, to].some(p => p.startsWith("/") || p.includes("\\") || p.split("/").some(part => !part || part === "." || part === "..")))
      throw new Error("Workspace paths must be relative folders inside this company.");
  }
  const layout = { version, paths };
  cache.set(file, { stamp, layout });
  return layout;
}
export function workspacePath(root, path) {
  path = path.replace(/^\.\//, "");
  for (const [from, to] of Object.entries(workspaceLayout(root).paths).sort((a, b) => b[0].length - a[0].length)) {
    if (path === from || path.startsWith(from + "/")) return to + path.slice(from.length);
  }
  return path;
}
export function resourceFolder(root, type = "tool") {
  return workspaceLayout(root).version === 2
    ? `resources/${type === "skill" ? "skills" : type === "asset" ? "assets" : "tools"}`
    : "tools";
}
