'use strict';

// Connects to the server under test exactly the way ChatGPT and Claude do:
// MCP over Streamable HTTP, POST /mcp.

const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');

async function connectClient(baseUrl) {
  const client = new Client({ name: 'phase0-tests', version: '0.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL('/mcp', baseUrl));
  await client.connect(transport);
  return client;
}

// Returns every registered tool, following pagination if the server ever uses it.
async function listAllTools(client) {
  const tools = [];
  let cursor;
  do {
    const page = await client.listTools(cursor ? { cursor } : {});
    tools.push(...page.tools);
    cursor = page.nextCursor;
  } while (cursor);
  return tools;
}

module.exports = { connectClient, listAllTools };
