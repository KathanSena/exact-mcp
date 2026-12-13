#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { buildServer } from "./server.js";
import { runToolSafe, TOOL_NAMES } from "./registry.js";
import { startPlayground } from "./playground.js";

const argv = process.argv.slice(2);

async function main() {
  if (argv[0] === "--playground") {
    const port = Number(argv[1] ?? process.env.PORT ?? 8787);
    startPlayground(port);
    return;
  }
  if (argv[0] && (TOOL_NAMES as string[]).includes(argv[0])) {
    // CLI: exact <tool> '<json args>'
    const args = argv[1] ? JSON.parse(argv[1]) : {};
    const r = runToolSafe(argv[0], args);
    console.log(JSON.stringify(r.ok ? r.result : r, null, 2));
    process.exit(r.ok ? 0 : 1);
  }
  if (argv[0] === "--help" || argv[0] === "-h") {
    console.log(`exact-mcp
  exact-mcp                         run as an MCP server over stdio
  exact-mcp --playground [port]     live web playground (default port 8787)
  exact-mcp <tool> '<json>'         one-off call, e.g. exact-mcp finance '{"operation":"loan_payment","principal":"200000","annual_rate_percent":"6","months":360}'
tools: ${TOOL_NAMES.join(", ")}`);
    return;
  }
  const server = buildServer();
  await server.connect(new StdioServerTransport());
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
