import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
const origin = new URL(process.argv[2]),
  company = process.argv[3];
if (
  origin.protocol !== "http:" ||
  !["127.0.0.1", "localhost"].includes(origin.hostname) ||
  origin.pathname !== "/" ||
  origin.search ||
  origin.hash ||
  origin.username ||
  origin.password ||
  !company
)
  throw Error("Supply the local Control Station origin and company.");
const endpoint = new URL(
    "/mcp/stations/" + encodeURIComponent(company),
    origin,
  ),
  info = { name: "control-station-local-tools", version: "1.0.0" };
const remote = new Client(info);
await remote.connect(
  new StreamableHTTPClientTransport(endpoint, {
    fetch: async (url, init) => {
      if (new URL(url).href !== endpoint.href)
        throw Error("Unexpected MCP endpoint.");
      const headers = new Headers(init?.headers);
      headers.set(
        "Authorization",
        "Bearer " +
          readFileSync(
            resolve(import.meta.dirname, "../.local-tools/mcp-token"),
            "utf8",
          ).trim(),
      );
      return fetch(endpoint, { ...init, headers, redirect: "error" });
    },
  }),
);
const local = new Server(info, {
  capabilities: { tools: {} },
  instructions: remote.getInstructions(),
});
local.setRequestHandler(ListToolsRequestSchema, (req, extra) =>
  remote.listTools(req.params, { signal: extra.signal }),
);
local.setRequestHandler(CallToolRequestSchema, (req, extra) =>
  remote.callTool(req.params, undefined, { signal: extra.signal }),
);
process.stdin.once("end", () => Promise.all([remote.close(), local.close()]));
await local.connect(new StdioServerTransport());
