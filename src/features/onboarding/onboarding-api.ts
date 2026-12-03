import { companyId } from "@/lib/brain";
import type { CompanyTool } from "../company-tools/tool-model";
import type { CatalogueApp, ToolsApi, ToolsData } from "./onboarding-tools";
import type { MapperApi, MapperSession } from "./onboarding-brief";
import type { Profile } from "./onboarding-model";

export type { CatalogueApp, ToolsData };

export async function json<T>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(
    url,
    body === undefined
      ? undefined
      : {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  if (!response.headers.get("content-type")?.includes("application/json"))
    throw new Error(
      "Control Station’s service isn’t running. Restart it and try again.",
    );
  const value = await response.json();
  if (!response.ok)
    throw Object.assign(
      new Error(value.error ?? "Something went wrong. Try again."),
      { status: response.status },
    );
  return value;
}
export const toolsUrl = (search?: string) =>
  `/api/company-tools?company=${encodeURIComponent(companyId)}` +
  (search === undefined ? "" : `&search=${encodeURIComponent(search)}`);
export const mapperUrl = (operation: string) =>
  `/api/business-mapper?company=${encodeURIComponent(companyId)}&operation=${operation}`;
export const toolsApi: ToolsApi = {
  list: () => json<ToolsData>(toolsUrl()),
  save: (tool: CompanyTool) => json(toolsUrl(), { action: "save", tool }),
};
export const searchCatalogue = (term: string) =>
  json<CatalogueApp[]>(toolsUrl(term));

// The onboarding profile Claude Code writes. This page may only add the
// email and hand over (status in-control-station or ready-to-build).
export const profileUrl = () =>
  `/api/onboarding-profile?company=${encodeURIComponent(companyId)}`;
export const profileApi = {
  // An empty object means there is no profile yet.
  get: async (): Promise<Profile | null> => {
    const profile = await json<Profile>(profileUrl());
    return profile && Object.keys(profile).length ? profile : null;
  },
  save: (
    patch: { email: string } | { status: "in-control-station" | "ready-to-build" },
  ) => json<Profile>(profileUrl(), patch),
};
export const mapperApi: MapperApi = {
  get: () => json<MapperSession>(mapperUrl("get")),
  save: (body) => json<MapperSession>(mapperUrl("save"), body),
};
