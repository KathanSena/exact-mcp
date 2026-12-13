import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { buildServer } from "../dist/server.js";

// Stateless remote MCP endpoint (Streamable HTTP). Add https://<host>/mcp to any MCP client.
async function handle(request) {
  if (request.method === "GET") {
    return new Response(JSON.stringify({ name: "exact-mcp", transport: "streamable-http", endpoint: "POST /mcp" }), {
      status: 200, headers: { "content-type": "application/json" },
    });
  }
  const server = buildServer();
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(request);
}
export default { fetch: handle };
