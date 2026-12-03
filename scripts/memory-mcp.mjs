import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { companyRoot } from "./companies.mjs";
import { createMemoryService } from "./memory-service.mjs";
import { memoryMcpServer } from "./memory-mcp-server.mjs";
import { localPlan } from "./local-plan.mjs";
const [company, name] = process.argv.slice(2);
const service = createMemoryService({ companyRoot });
const server = memoryMcpServer(
  service,
  company,
  name,
  process.env.CONTROL_STATION_MEMORY_TOKEN,
  (decision, input) => localPlan.decide(decision, input),
);
await server.connect(new StdioServerTransport());
