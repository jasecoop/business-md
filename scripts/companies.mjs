import { fileURLToPath } from "node:url";
import { existsSync, readFileSync } from "node:fs";
import { parse } from "yaml";
import { configurationPath } from "./workspace-layout.mjs";
const registryURL = new URL("../config/companies.json", import.meta.url);
export function resolveCompanyRegistry(config, baseURL) {
  if (config?.schema_version !== 1 || !config.companies ||
      typeof config.companies !== "object" || Array.isArray(config.companies))
    throw new Error("Invalid company registry configuration.");
  return Object.freeze(Object.fromEntries(Object.entries(config.companies).map(([id, path]) => {
    if (!/^[a-z][a-z0-9-]{0,79}$/.test(id) ||
        typeof path !== "string" || !/^\.\.?\//.test(path) || path.includes("\\") || /[?#]/.test(path))
      throw new Error(`Invalid company registry entry: ${id}`);
    return [id, fileURLToPath(new URL(path, baseURL))];
  })));
}
// Paths are relative to the configuration file, never the caller's cwd.
export const companyRoots = resolveCompanyRegistry(
  JSON.parse(readFileSync(registryURL, "utf8")), registryURL,
);
export function companyRoot(id) {
  if (typeof id !== "string" || !Object.hasOwn(companyRoots, id))
    throw new Error("Choose a registered company.");
  return companyRoots[id];
}
// Registered workspaces not checked out on this machine (no manifest) are left
// out rather than failing the whole list; an invalid manifest still fails.
export function listCompanies() {
  return Object.entries(companyRoots).filter(([, root]) => existsSync(`${root}/${configurationPath(root)}`)).map(([id, root]) => {
    const raw = readFileSync(`${root}/${configurationPath(root)}`, "utf8");
    const meta = parse(raw.match(/^---\n([\s\S]*?)\n---/)[1]);
    if (meta.id !== id || typeof meta.title !== "string")
      throw new Error(`Invalid company manifest: ${id}`);
    return { id, name: meta.title };
  });
}
