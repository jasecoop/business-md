import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

const origin = new URL(process.argv[2]);
if (origin.protocol !== "https:" || origin.href !== origin.origin + "/")
  throw Error("Supply the HTTPS origin of your Control Station.");
const station = process.argv[3];
const endpoint = new URL(
  station ? "/mcp/stations/" + encodeURIComponent(station) : "/mcp",
  origin,
);
const run = promisify(execFile);
const info = { name: "control-station-stdio", version: "1.0.0" };
const remote = new Client(info);
const transport = new StreamableHTTPClientTransport(endpoint, {
  fetch: async (url, init) => {
    if (new URL(url).href !== endpoint.href)
      throw Error("Unexpected MCP endpoint");
    let token = process.env.CF_ACCESS_JWT;
    if (!token) {
      try {
        token = (
          await run(
            "cloudflared",
            ["access", "token", "--app", origin.origin],
            { timeout: 15000 },
          )
        ).stdout.trim();
      } catch {
        throw Error("Sign in with cloudflared access login " + origin.origin);
      }
    }
    const headers = new Headers(init?.headers);
    headers.set("Cookie", "CF_Authorization=" + token);
    const response = await fetch(endpoint, {
      ...init,
      headers,
      redirect: "manual",
    });
    if ([301, 302, 303, 307, 308, 401, 403].includes(response.status)) {
      await response.body?.cancel();
      throw Error(
        "Renew your Control Station Access session for " + origin.origin,
      );
    }
    return response;
  },
});
await remote.connect(transport);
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
