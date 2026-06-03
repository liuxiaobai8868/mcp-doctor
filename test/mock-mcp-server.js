#!/usr/bin/env node
'use strict';

/**
 * mock-mcp-server.js
 * A minimal stdio MCP server fixture for self-testing.
 *
 * Behavior:
 *   - Reads newline-delimited JSON-RPC from stdin
 *   - Responds to "initialize" with a valid MCP result
 *   - Responds to "notifications/initialized" silently (no reply needed)
 *   - Exits cleanly on stdin close
 *
 * Run: node test/mock-mcp-server.js
 */

let buffer = '';

process.stdin.setEncoding('utf8');

process.stdin.on('data', (chunk) => {
  buffer += chunk;
  const lines = buffer.split('\n');
  buffer = lines.pop(); // keep incomplete last line

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch {
      continue;
    }

    if (msg.method === 'initialize') {
      const response = {
        jsonrpc: '2.0',
        id: msg.id,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: {
            tools: {},
            resources: {},
          },
          serverInfo: {
            name: 'mock-mcp-server',
            version: '1.0.0',
          },
        },
      };
      process.stdout.write(JSON.stringify(response) + '\n');
    }
    // Other methods: silently ignore for the fixture
  }
});

process.stdin.on('end', () => {
  process.exit(0);
});

// Exit on SIGTERM from parent
process.on('SIGTERM', () => process.exit(0));
