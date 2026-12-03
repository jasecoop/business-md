export type Role = "admin" | "member";
export type Account = { email: string; displayName: string };
export type Business = {
  id: string;
  name: string;
  revision: string;
  role: Role;
  owned?: boolean;
};
export type Member = {
  id: string;
  email: string;
  displayName: string;
  role: Role;
  owner: boolean;
  pending: boolean;
  you: boolean;
};

export class SignedOut extends Error {}

async function call<T>(
  path: string,
  init?: { method?: string; body?: unknown },
): Promise<T> {
  const response = await fetch(path, {
    method: init?.method ?? "GET",
    headers:
      init?.body === undefined
        ? undefined
        : { "content-type": "application/json" },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
  });
  if (response.status === 401)
    throw new SignedOut("Your session has ended. Sign in again to continue.");
  const type = response.headers.get("content-type") ?? "";
  const data = type.includes("application/json") ? await response.json() : null;
  if (!response.ok || !data)
    throw new Error(data?.error ?? "Control Station did not respond. Retry.");
  return data as T;
}

export const api = {
  account: () => call<Account>("/api/account"),
  saveName: (displayName: string) =>
    call<Account>("/api/account", { method: "PUT", body: { displayName } }),
  businesses: () => call<Business[]>("/api/companies"),
  members: (company: string) =>
    call<{ members: Member[] }>(
      "/api/members?company=" + encodeURIComponent(company),
    ),
  invite: (company: string, email: string, role: Role) =>
    call<{ members: Member[] }>("/api/members", {
      method: "POST",
      body: { company, email, role },
    }),
  setRole: (company: string, person: string, role: Role) =>
    call<{ members: Member[] }>("/api/members", {
      method: "PATCH",
      body: { company, person, role },
    }),
  remove: (company: string, person: string) =>
    call<{ members: Member[] }>("/api/members", {
      method: "DELETE",
      body: { company, person },
    }),
};

export const signOutUrl = "/cdn-cgi/access/logout";

export function initials(name: string, email: string) {
  const source = name.trim() || email.split("@")[0];
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  return (
    (parts[0]?.[0] ?? "") + (parts.length > 1 ? parts.at(-1)![0] : "")
  ).toUpperCase();
}
