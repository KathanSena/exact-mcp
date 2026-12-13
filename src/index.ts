import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const server = new McpServer({ name: "exact-mcp", version: "0.1.0" });

server.tool(
  "percent_change",
  "Percentage change from old to new, with derivation steps.",
  { oldValue: z.number(), newValue: z.number() },
  async ({ oldValue, newValue }) => {
    const diff = newValue - oldValue;
    const pct = (diff / oldValue) * 100;
    const result = { value: pct, unit: "%", steps: [`diff = ${newValue} - ${oldValue} = ${diff}`, `pct = diff / ${oldValue} * 100 = ${pct}`] };
    return { content: [{ type: "text", text: JSON.stringify(result) }] };
  }
);

await server.connect(new StdioServerTransport());
