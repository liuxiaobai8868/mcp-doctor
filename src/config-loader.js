'use strict';

/**
 * config-loader.js
 * Finds and parses MCP server configurations from various common locations.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');

// Well-known config file locations to probe (in priority order)
const KNOWN_LOCATIONS = [
  // Explicit CWD check
  () => path.join(process.cwd(), '.mcp.json'),
  // Claude Desktop on macOS
  () => path.join(os.homedir(), 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json'),
  // Claude Desktop on Windows
  () => path.join(os.homedir(), 'AppData', 'Roaming', 'Claude', 'claude_desktop_config.json'),
  // Claude Desktop on Linux
  () => path.join(os.homedir(), '.config', 'Claude', 'claude_desktop_config.json'),
  // Zed editor
  () => path.join(os.homedir(), '.config', 'zed', 'settings.json'),
  // Generic fallback
  () => path.join(os.homedir(), '.mcp.json'),
];

/**
 * Attempt to read and parse JSON from a file path.
 * Returns { ok: true, data, filePath } or { ok: false, error, filePath }.
 */
function tryReadJSON(filePath) {
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const data = JSON.parse(raw);
    return { ok: true, data, filePath };
  } catch (err) {
    if (err.code === 'ENOENT') {
      return { ok: false, error: 'File not found', filePath };
    }
    if (err instanceof SyntaxError) {
      return { ok: false, error: `JSON parse error: ${err.message}`, filePath };
    }
    return { ok: false, error: err.message, filePath };
  }
}

/**
 * Extract mcpServers map from parsed config data.
 * Handles both top-level { mcpServers: {...} } and plain { serverName: {...} } formats.
 */
function extractServers(data) {
  if (data && typeof data === 'object') {
    // Standard MCP config: { mcpServers: { ... } }
    if (data.mcpServers && typeof data.mcpServers === 'object') {
      return data.mcpServers;
    }
    // Claude Desktop config nesting
    if (data.claude && data.claude.mcpServers) {
      return data.claude.mcpServers;
    }
    // Plain map of servers
    const keys = Object.keys(data);
    if (keys.length > 0) {
      const first = data[keys[0]];
      if (first && (first.command || first.url)) {
        return data;
      }
    }
  }
  return null;
}

/**
 * Load config from a specific path (user-supplied).
 * Returns { filePath, servers, parseError }
 */
function loadFromPath(configPath) {
  const absPath = path.resolve(configPath);
  const result = tryReadJSON(absPath);

  if (!result.ok) {
    return { filePath: absPath, servers: {}, parseError: result.error };
  }

  const servers = extractServers(result.data);
  if (!servers) {
    return {
      filePath: absPath,
      servers: {},
      parseError: 'Could not find mcpServers in config. Expected { mcpServers: { ... } } or a plain server map.',
    };
  }

  return { filePath: absPath, servers, parseError: null };
}

/**
 * Auto-discover config from known locations.
 * Returns { filePath, servers, parseError, searched }
 */
function autoDiscover() {
  const searched = [];

  for (const locFn of KNOWN_LOCATIONS) {
    const loc = locFn();
    searched.push(loc);

    if (!fs.existsSync(loc)) continue;

    const result = tryReadJSON(loc);
    if (!result.ok) {
      return { filePath: loc, servers: {}, parseError: result.error, searched };
    }

    const servers = extractServers(result.data);
    if (servers && Object.keys(servers).length > 0) {
      return { filePath: loc, servers, parseError: null, searched };
    }
  }

  return {
    filePath: null,
    servers: {},
    parseError: null,
    searched,
    notFound: true,
  };
}

module.exports = { loadFromPath, autoDiscover };
