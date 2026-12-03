import { fetchWithoutRedirects } from "./upstream-fetch.mjs";
import catalog from "../shared/tool-catalog.json" with { type: "json" };
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const json = (value, status = 200) =>
  Response.json(value, { status, headers: { "cache-control": "no-store" } });
const encoder = new TextEncoder();
function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}
export function endpointFor(value, origin) {
  let url;
  try {
    url = new URL(value);
  } catch {
    fail("Enter a public HTTPS MCP endpoint.");
  }
  const host = url.hostname;
  if (
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(host) ||
    /\.(localhost|local|internal|arpa|test|invalid)$/.test(host) ||
    url.origin === origin ||
    url.href.length > 2048
  )
    fail(
      "Use a public HTTPS endpoint on port 443 without credentials, query parameters or fragments.",
    );
  return url.href;
}
async function credentialKey(secret) {
  if (!secret)
    fail(
      "Bearer credentials require the operator to configure CONNECTOR_KEY.",
      503,
    );
  return crypto.subtle.importKey(
    "raw",
    Uint8Array.from(atob(secret), (c) => c.charCodeAt(0)),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
}
function base64(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}
export async function seal(key, token, scope) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: encoder.encode(scope) },
    await credentialKey(key),
    encoder.encode(token),
  );
  return base64(iv) + "." + base64(bytes);
}
export async function open(key, value, scope) {
  const [iv, data] = value
    .split(".")
    .map((part) => Uint8Array.from(atob(part), (c) => c.charCodeAt(0)));
  return new TextDecoder().decode(
    await crypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData: encoder.encode(scope) },
      await credentialKey(key),
      data,
    ),
  );
}
export function googleCredential(endpoint, key) {
  if (
    !catalog.some((t) => t.auth === "google-key" && t.endpoint === endpoint) ||
    typeof key !== "string" ||
    !key.trim() ||
    key.length > 4096 ||
    /[\r\n]/.test(key)
  )
    fail("Enter a valid Google API key for the Google MCP endpoint.");
  return { apiKey: key.trim() };
}
export async function withClient(endpoint, token, fetcher, action) {
  const deadline = AbortSignal.timeout(20000);
  let remainingBytes = 4 * 1024 * 1024;
  const transport = new StreamableHTTPClientTransport(new URL(endpoint), {
    fetch: async (url, init) => {
      if (new URL(url).href !== endpoint)
        throw Error("Unexpected MCP endpoint");
      const headers = new Headers(init?.headers);
      if (typeof token === "object" && token)
        headers.set(
          "X-Goog-Api-Key",
          googleCredential(endpoint, token.apiKey).apiKey,
        );
      else if (token) headers.set("Authorization", "Bearer " + token);
      const response = await fetchWithoutRedirects(fetcher, url, {
        ...init,
        headers,
        signal: init?.signal
          ? AbortSignal.any([deadline, init.signal])
          : deadline,
      });
      if (!response.body) return response;
      const bounded = response.body.pipeThrough(
        new TransformStream({
          transform(chunk, controller) {
            remainingBytes -= chunk.byteLength;
            if (remainingBytes < 0)
              throw Error("Upstream response exceeds connector limit");
            controller.enqueue(chunk);
          },
        }),
      );
      return new Response(bounded, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      });
    },
  });
  const client = new Client({
    name: "control-station-connectors",
    version: "1",
  });
  try {
    await client.connect(transport, { signal: deadline });
    return await action(client, deadline);
  } catch (error) {
    if (error.status === 400) throw error;
    fail(
      "The MCP endpoint did not complete the request. Check its URL, credential and availability.",
      502,
    );
  } finally {
    if (transport.sessionId) await transport.terminateSession().catch(() => {});
    await client.close();
  }
}
export async function discover(endpoint, token, fetcher) {
  return withClient(endpoint, token, fetcher, async (client, signal) => {
    const tools = [];
    let cursor;
    const cursors = new Set();
    do {
      const page = await client.listTools(cursor ? { cursor } : {}, { signal });
      tools.push(...page.tools);
      cursor = page.nextCursor;
      if (
        tools.length > 500 ||
        cursors.size > 50 ||
        (cursor && cursors.has(cursor))
      )
        fail("Upstream tool catalogue exceeds discovery limits.");
      cursors.add(cursor);
    } while (cursor);
    return tools;
  });
}
export function connectedTools(env, owner, provision, fetcher = fetch) {
  const db = env.DB;
  const list = async () =>
    (
      await db
        .prepare(
          "SELECT name,endpoint,upstream,definition FROM connected_tools WHERE owner=? ORDER BY name",
        )
        .bind(owner)
        .all()
    ).results;
  return {
    async definitions() {
      return (await list()).map((row) => ({
        ...JSON.parse(row.definition),
        name: row.name,
      }));
    },
    async call(name, args) {
      const row = await db
        .prepare(
          "SELECT endpoint,upstream,credential FROM connected_tools WHERE name=? AND owner=?",
        )
        .bind(name, owner)
        .first();
      if (!row)
        return {
          isError: true,
          content: [{ type: "text", text: "Connected tool unavailable." }],
        };
      try {
        const isKey = row.credential?.startsWith("gkey:");
        const decrypted =
          row.credential &&
          (await open(
            env.CONNECTOR_KEY,
            isKey ? row.credential.slice(5) : row.credential,
            owner + "|" + name + (isKey ? "|google-key" : ""),
          ));
        const token = isKey
          ? googleCredential(row.endpoint, decrypted)
          : decrypted;
        return await withClient(
          row.endpoint,
          token,
          fetcher,
          (client, signal) =>
            client.callTool(
              { name: row.upstream, arguments: args },
              undefined,
              { signal },
            ),
        );
      } catch {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: "Upstream tool call failed. Check the endpoint and credential before retrying.",
            },
          ],
        };
      }
    },
    async manage(request) {
      try {
        const { pathname, origin } = new URL(request.url);
        if (pathname === "/api/connectors" && request.method === "GET")
          return json(
            (await list()).map(({ name, endpoint, upstream }) => ({
              name,
              endpoint,
              upstream,
            })),
          );
        if (
          pathname.startsWith("/api/connectors/") &&
          request.method === "DELETE"
        ) {
          const name = pathname.slice("/api/connectors/".length);
          const deleted = await db
            .prepare("DELETE FROM connected_tools WHERE owner=? AND name=?")
            .bind(owner, name)
            .run();
          return deleted.meta.changes
            ? json({ removed: true })
            : json({ error: "Connected tool unavailable." }, 404);
        }
        if (
          !["/api/connectors", "/api/connectors/discover"].includes(pathname) ||
          request.method !== "POST"
        )
          return json({ error: "Unsupported connector operation." }, 405);
        if (
          request.headers.get("content-type")?.split(";")[0] !==
          "application/json"
        )
          return json({ error: "Expected JSON." }, 415);
        const body = await request.json();
        const endpoint = endpointFor(body?.endpoint, origin);
        const token = body.token ?? "";
        if (
          typeof token !== "string" ||
          token.length > 4096 ||
          /[\r\n]/.test(token)
        )
          fail("Invalid bearer token.");
        const credential =
          body.apiKey !== undefined
            ? googleCredential(endpoint, body.apiKey)
            : token;
        if (credential) await credentialKey(env.CONNECTOR_KEY);
        const tools = await discover(endpoint, credential, fetcher);
        if (pathname.endsWith("/discover"))
          return json(
            tools.map(({ name, description }) => ({ name, description })),
          );
        const tool = tools.find((tool) => tool.name === body.tool);
        if (!tool) fail("Choose a tool currently advertised by the endpoint.");
        const name =
          "ext_" +
          tool.name.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 35) +
          "_" +
          crypto.randomUUID().replaceAll("-", "").slice(0, 20);
        const definition = JSON.stringify({
          description: tool.description,
          inputSchema: tool.inputSchema,
          outputSchema: tool.outputSchema,
        });
        if (encoder.encode(definition).length > 65536)
          fail("Tool schema exceeds 64 KiB.");
        const encrypted =
          body.apiKey !== undefined
            ? "gkey:" +
              (await seal(
                env.CONNECTOR_KEY,
                credential.apiKey,
                owner + "|" + name + "|google-key",
              ))
            : token
              ? await seal(env.CONNECTOR_KEY, token, owner + "|" + name)
              : null;
        const [, insert] = await db.batch([
          provision(),
          db
            .prepare(
              "INSERT INTO connected_tools(owner,name,endpoint,upstream,definition,credential) SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM connected_tools WHERE owner=?) < 64 ON CONFLICT(owner,endpoint,upstream) DO NOTHING",
            )
            .bind(
              owner,
              name,
              endpoint,
              tool.name,
              definition,
              encrypted,
              owner,
            ),
        ]);
        return insert.meta.changes
          ? json({ name }, 201)
          : json(
              {
                error:
                  "Tool already enabled or the 64-tool account limit was reached.",
              },
              409,
            );
      } catch (error) {
        return json(
          {
            error: error.status
              ? error.message
              : error instanceof SyntaxError
                ? "Invalid JSON."
                : "Connector operation failed.",
          },
          error.status ?? (error instanceof SyntaxError ? 400 : 500),
        );
      }
    },
  };
}
