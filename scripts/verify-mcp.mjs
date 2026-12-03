import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

export async function verifyPassage(client, company, path, phrase) {
  async function call(name, args) {
    const response = await client.callTool({ name, arguments: args });
    assert.ok(!response.isError, name + " failed");
    return JSON.parse(response.content[0].text);
  }
  const { tools } = await client.listTools();
  for (const name of [
    "list_companies",
    "list_documents",
    "search_documents",
    "read_document_lines",
  ])
    assert.ok(
      tools.some((tool) => tool.name === name),
      "Missing MCP tool " + name,
    );
  assert.ok(
    (await call("list_companies", {})).some((item) => item.id === company),
    "Station unavailable",
  );
  assert.ok(
    (await call("list_documents", { company })).includes(path),
    "Document unavailable",
  );
  let offset = 0;
  let hit;
  do {
    const page = await call("search_documents", {
      company,
      query: phrase,
      offset,
    });
    hit = page.matches.find((item) => item.path === path);
    offset = page.nextOffset;
  } while (!hit && offset !== null);
  assert.ok(hit, "Search did not return the expected document");
  let text = "";
  let line = hit.line;
  let column = 1;
  do {
    const passage = await call("read_document_lines", {
      company,
      path,
      startLine: line,
      startColumn: column,
      limit: 1,
    });
    assert.equal(passage.path, path);
    text += passage.text;
    line = passage.nextLine;
    column = passage.nextColumn;
  } while (line === hit.line);
  assert.ok(
    text.toLowerCase().includes(phrase.toLowerCase()),
    "Cited line did not contain the expected phrase",
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [origin, company, path, phrase] = process.argv.slice(2);
  if (!origin || !company || !path || !phrase?.trim())
    throw Error(
      "Usage: node scripts/verify-mcp.mjs <https-origin> <station-id> <document-path> <phrase-from-document>",
    );

  const client = new Client({
    name: "control-station-verification",
    version: "1",
  });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL("./mcp-stdio.mjs", import.meta.url)), origin],
    env: {
      ...(process.env.CF_ACCESS_JWT && {
        CF_ACCESS_JWT: process.env.CF_ACCESS_JWT,
      }),
    },
  });
  try {
    await client.connect(transport);
    await verifyPassage(client, company, path, phrase);
    console.log(
      "Verified station discovery, Markdown search and cited source retrieval.",
    );
  } finally {
    await client.close();
  }
}
