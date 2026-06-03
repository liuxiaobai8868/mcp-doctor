#!/usr/bin/env node
'use strict';

/**
 * cli.js
 * Command-line entry point for mcp-doctor.
 *
 * Usage:
 *   mcp-doctor                         # auto-discover config
 *   mcp-doctor --config <path>         # explicit config path
 *   mcp-doctor --timeout <ms>          # per-check timeout (default 8000)
 *   mcp-doctor --server <name>         # only check one server
 *   mcp-doctor --help
 */

const { loadFromPath, autoDiscover } = require('./config-loader');
const { diagnoseAll } = require('./index');
const {
  printBanner,
  printConfigInfo,
  printFinalSummary,
  printNotFound,
  printParseError,
} = require('./reporter');

// ─── Arg parsing ─────────────────────────────────────────────────────────────

function parseArgs(argv) {
  const args = argv.slice(2);
  const opts = {
    configPath: null,
    timeoutMs: 8000,
    serverFilter: null,
    help: false,
  };

  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case '--help':
      case '-h':
        opts.help = true;
        break;
      case '--config':
      case '-c':
        opts.configPath = args[++i];
        break;
      case '--timeout':
      case '-t':
        opts.timeoutMs = parseInt(args[++i], 10) || 8000;
        break;
      case '--server':
      case '-s':
        opts.serverFilter = args[++i];
        break;
      default:
        // Positional arg: treat as config path
        if (!args[i].startsWith('-') && !opts.configPath) {
          opts.configPath = args[i];
        }
    }
  }

  return opts;
}

function printHelp() {
  console.log(`
mcp-doctor — diagnose MCP server connection issues

Usage:
  mcp-doctor [options]
  mcp-doctor --config <path> [options]

Options:
  -c, --config <path>    Path to MCP config file (.mcp.json or claude_desktop_config.json)
  -t, --timeout <ms>     Per-check timeout in milliseconds (default: 8000)
  -s, --server <name>    Only diagnose a specific server by name
  -h, --help             Show this help

Config format (.mcp.json):
  {
    "mcpServers": {
      "my-server": {
        "command": "node",
        "args": ["/path/to/server.js"],
        "env": { "API_KEY": "..." }
      },
      "remote-server": {
        "url": "http://localhost:3000/mcp"
      }
    }
  }

Auto-discovered locations (in order):
  ./.mcp.json
  ~/Library/Application Support/Claude/claude_desktop_config.json  (macOS)
  ~/AppData/Roaming/Claude/claude_desktop_config.json              (Windows)
  ~/.config/Claude/claude_desktop_config.json                      (Linux)
  ~/.mcp.json
`);
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  const opts = parseArgs(process.argv);

  printBanner();

  if (opts.help) {
    printHelp();
    process.exit(0);
  }

  // Load config
  let loadResult;
  if (opts.configPath) {
    loadResult = loadFromPath(opts.configPath);
  } else {
    loadResult = autoDiscover();
  }

  // Handle not found
  if (loadResult.notFound) {
    printNotFound(loadResult.searched || []);
    process.exit(1);
  }

  // Handle parse error
  if (loadResult.parseError) {
    printParseError(loadResult.filePath || opts.configPath, loadResult.parseError);
    process.exit(1);
  }

  let servers = loadResult.servers;

  // Apply server filter
  if (opts.serverFilter) {
    if (!servers[opts.serverFilter]) {
      console.error(`\nNo server named "${opts.serverFilter}" found in config.\n`);
      console.error('Available servers:', Object.keys(servers).join(', '));
      process.exit(1);
    }
    servers = { [opts.serverFilter]: servers[opts.serverFilter] };
  }

  const serverCount = Object.keys(servers).length;
  if (serverCount === 0) {
    console.log('No servers found in config. Add entries under "mcpServers".\n');
    process.exit(1);
  }

  printConfigInfo(loadResult.filePath, serverCount);

  // Run diagnostics
  const results = await diagnoseAll(servers, { timeoutMs: opts.timeoutMs });

  printFinalSummary(results);

  const anyFailed = results.some((r) => !r.allOk);
  process.exit(anyFailed ? 1 : 0);
}

main().catch((err) => {
  console.error('\nUnexpected fatal error:', err.message);
  process.exit(2);
});
