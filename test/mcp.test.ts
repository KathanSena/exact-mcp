import { describe, it, expect } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

describe("MCP over stdio", () => {
  it("lists tools and answers a call end to end", async () => {
    const transport = new StdioClientTransport({ command: "npx", args: ["tsx", "src/index.ts"], cwd: process.cwd() });
    const client = new Client({ name: "test", version: "0" });
    await client.connect(transport);
    const tools = await client.listTools();
    expect(tools.tools.map((t) => t.name).sort()).toEqual(["convert", "dates", "finance", "list_units", "money"]);
    const r = (await client.callTool({ name: "finance", arguments: { operation: "loan_payment", principal: "200000", annual_rate_percent: "6", months: 360 } })) as { content: Array<{ text: string }>; isError?: boolean };
    const body = JSON.parse(r.content[0].text);
    expect(body.value).toBe("1199.10");
    expect(body.engines.agree).toBe(true);
    const bad = (await client.callTool({ name: "convert", arguments: { value: 1, from: "kg", to: "m" } })) as { isError?: boolean };
    expect(bad.isError).toBe(true);
    await client.close();
  }, 60000);
});
