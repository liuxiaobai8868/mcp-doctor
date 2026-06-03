'use strict';

/**
 * checks.js
 * Individual diagnostic checks for MCP servers.
 * Each check returns a CheckResult: { ok: boolean, label: string, detail: string, fix?: string }
 */

const { execFileSync } = require('child_process');
const { spawn } = require('child_process');
const net = require('net');
const fs = require('fs');
const path = require('path');
const os = require('os');

const DEFAULT_TIMEOUT_MS = 8000;

// ─── Utilities ───────────────────────────────────────────────────────────────

function isWindows() {
  return os.platform() === 'win32';
}

/**
 * Resolve a command to its full path using where (Windows) or which (Unix).
 * Returns the resolved path string, or null if not found.
 */
function resolveCommand(cmd) {
  if (!cmd) return null;

  // Absolute path given
  if (path.isAbsolute(cmd)) {
    try {
      fs.accessSync(cmd, fs.constants.X_OK);
      return cmd;
    } catch {
      // On Windows, .exe/.cmd etc may be implied
      for (const ext of ['.exe', '.cmd', '.bat']) {
        const withExt = cmd + ext;
        try {
          fs.accessSync(withExt, fs.constants.X_OK);
          return withExt;
        } catch { /* continue */ }
      }
      return null;
    }
  }

  // Search PATH
  try {
    const finder = isWindows() ? 'where' : 'which';
    const result = execFileSync(finder, [cmd], {
      encoding: 'utf8',
      timeout: 3000,
      windowsHide: true,
    }).trim().split(/\r?\n/)[0];
    return result || null;
  } catch {
    return null;
  }
}

/**
 * Determine server type: 'stdio' | 'http' | 'sse' | 'unknown'
 */
function serverType(serverConfig) {
  if (serverConfig.url) {
    const u = serverConfig.url.toLowerCase();
    if (u.includes('/sse') || serverConfig.type === 'sse') return 'sse';
    return 'http';
  }
  if (serverConfig.command) return 'stdio';
  return 'unknown';
}

// ─── Check 1: Config validity ─────────────────────────────────────────────────

function checkConfigValid(name, serverConfig) {
  const label = 'Config JSON valid';
  const type = serverType(serverConfig);

  if (type === 'unknown') {
    return {
      ok: false,
      label,
      detail: 'Server entry has neither "command" (stdio) nor "url" (http/sse). Cannot determine type.',
      fix: 'Add either "command": "<executable>" for stdio servers or "url": "http://..." for HTTP/SSE servers.',
    };
  }

  if (type === 'stdio') {
    if (typeof serverConfig.command !== 'string' || !serverConfig.command.trim()) {
      return {
        ok: false,
        label,
        detail: '"command" must be a non-empty string.',
        fix: 'Set "command" to the executable name or path, e.g. "node" or "/usr/bin/python3".',
      };
    }
    if (serverConfig.args !== undefined && !Array.isArray(serverConfig.args)) {
      return {
        ok: false,
        label,
        detail: '"args" must be an array if provided.',
        fix: 'Change "args" to an array: "args": ["--flag", "value"]',
      };
    }
  }

  if (type === 'http' || type === 'sse') {
    try {
      new URL(serverConfig.url);
    } catch {
      return {
        ok: false,
        label,
        detail: `"url" is not a valid URL: ${serverConfig.url}`,
        fix: 'Provide a valid URL, e.g. "http://localhost:3000/mcp".',
      };
    }
  }

  return { ok: true, label, detail: `Type: ${type}` };
}

// ─── Check 2: Executable exists (stdio only) ─────────────────────────────────

function checkExecutableExists(serverConfig) {
  const label = 'Executable found on PATH';

  if (serverType(serverConfig) !== 'stdio') {
    return { ok: true, label, detail: 'N/A (not a stdio server)', skipped: true };
  }

  const resolved = resolveCommand(serverConfig.command);
  if (!resolved) {
    return {
      ok: false,
      label,
      detail: `Command "${serverConfig.command}" not found on PATH.`,
      fix: `Install the tool or verify PATH. E.g.: npm install -g @modelcontextprotocol/server-everything`,
    };
  }

  return { ok: true, label, detail: `Found at: ${resolved}` };
}

// ─── Check 3: Network reachability (http/sse only) ───────────────────────────

function checkNetworkReachable(serverConfig, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const label = 'Network host reachable';
  const type = serverType(serverConfig);

  if (type !== 'http' && type !== 'sse') {
    return Promise.resolve({ ok: true, label, detail: 'N/A (not an HTTP/SSE server)', skipped: true });
  }

  let parsed;
  try {
    parsed = new URL(serverConfig.url);
  } catch {
    return Promise.resolve({
      ok: false,
      label,
      detail: 'Cannot parse URL for network check.',
      fix: 'Fix the URL in your config.',
    });
  }

  const host = parsed.hostname;
  const port = parseInt(parsed.port, 10) || (parsed.protocol === 'https:' ? 443 : 80);

  return new Promise((resolve) => {
    const socket = new net.Socket();
    const timer = setTimeout(() => {
      socket.destroy();
      resolve({
        ok: false,
        label,
        detail: `Connection to ${host}:${port} timed out after ${timeoutMs}ms.`,
        fix: `Make sure the server is running at ${host}:${port}. Check firewall rules.`,
      });
    }, timeoutMs);

    socket.connect(port, host, () => {
      clearTimeout(timer);
      socket.destroy();
      resolve({ ok: true, label, detail: `${host}:${port} is reachable.` });
    });

    socket.on('error', (err) => {
      clearTimeout(timer);
      socket.destroy();
      resolve({
        ok: false,
        label,
        detail: `Cannot connect to ${host}:${port}: ${err.message}`,
        fix: `Start the MCP server at ${host}:${port} before connecting.`,
      });
    });
  });
}

// ─── Check 4: Environment variables present ───────────────────────────────────

function checkEnvVars(serverConfig) {
  const label = 'Environment variables set';
  const env = serverConfig.env;

  if (!env || typeof env !== 'object' || Object.keys(env).length === 0) {
    return { ok: true, label, detail: 'No env vars required.' };
  }

  const missing = [];
  const empty = [];

  for (const [key, value] of Object.entries(env)) {
    // If config value is empty/null, check the actual process env
    const configVal = value ?? '';
    const processVal = process.env[key] ?? '';
    const effective = configVal || processVal;

    if (!effective) {
      missing.push(key);
    } else if (effective.trim() === '') {
      empty.push(key);
    }
  }

  if (missing.length > 0 || empty.length > 0) {
    const problems = [...missing, ...empty];
    return {
      ok: false,
      label,
      detail: `Missing or empty env vars: ${problems.join(', ')}`,
      fix: `Set these environment variables before running MCP Doctor:\n  macOS/Linux:  export ${problems[0]}=<your_value>\n  Windows CMD:  set ${problems[0]}=<your_value>\n  PowerShell:   $env:${problems[0]}="<your_value>"`,
    };
  }

  const keys = Object.keys(env);
  return { ok: true, label, detail: `All ${keys.length} required var(s) present: ${keys.join(', ')}` };
}

// ─── Check 5: MCP initialize handshake (stdio only) ──────────────────────────

/**
 * Attempt to spawn the stdio server and complete an MCP JSON-RPC initialize handshake.
 * Sends: initialize request
 * Expects: a JSON-RPC response with result.serverInfo or result.capabilities
 *
 * Returns a CheckResult (resolved Promise).
 */
function checkMCPHandshake(serverConfig, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const label = 'MCP initialize handshake';
  const type = serverType(serverConfig);

  if (type !== 'stdio') {
    return Promise.resolve({ ok: true, label, detail: 'N/A (handshake only checked for stdio servers)', skipped: true });
  }

  const resolved = resolveCommand(serverConfig.command);
  if (!resolved) {
    return Promise.resolve({
      ok: false,
      label,
      detail: 'Skipped — executable not found (see check above).',
    });
  }

  return new Promise((resolve) => {
    const mergedEnv = Object.assign({}, process.env, serverConfig.env || {});
    const args = Array.isArray(serverConfig.args) ? serverConfig.args : [];

    let child;
    try {
      // On Windows, bare commands like "npx" need shell:true to find .cmd shims.
      // But shell:true breaks paths with spaces (e.g. "C:\Program Files\nodejs\node.exe").
      // Solution: use shell:true only for non-absolute commands on Windows.
      const useShell = isWindows() && !path.isAbsolute(serverConfig.command);
      child = spawn(serverConfig.command, args, {
        env: mergedEnv,
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
        shell: useShell,
      });
    } catch (spawnErr) {
      return resolve({
        ok: false,
        label,
        detail: `Failed to spawn process: ${spawnErr.message}`,
        fix: 'Verify the command and arguments are correct.',
      });
    }

    let stdout = '';
    let stderr = '';
    let settled = false;

    function cleanup(result) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      // Kill child and wait briefly for cleanup
      try { child.kill('SIGTERM'); } catch { /* ignore */ }
      setTimeout(() => {
        try { child.kill('SIGKILL'); } catch { /* ignore */ }
      }, 500);
      resolve(result);
    }

    const timer = setTimeout(() => {
      cleanup({
        ok: false,
        label,
        detail: `Process spawned but no MCP response within ${timeoutMs}ms.`,
        fix: 'The server may be starting up too slowly, crashing immediately, or not speaking MCP JSON-RPC. Check stderr output.',
        stderr: stderr.slice(0, 500) || '(none)',
      });
    }, timeoutMs);

    child.stderr.on('data', (d) => {
      stderr += d.toString();
    });

    child.stdout.on('data', (d) => {
      stdout += d.toString();
      // Try to parse each newline-delimited JSON message
      const lines = stdout.split('\n');
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const msg = JSON.parse(trimmed);
          // Valid MCP response: has jsonrpc field and either result or error
          if (msg.jsonrpc === '2.0') {
            if (msg.result !== undefined) {
              const serverName = (msg.result.serverInfo && msg.result.serverInfo.name) || 'unknown';
              const version = (msg.result.serverInfo && msg.result.serverInfo.version) || '?';
              cleanup({
                ok: true,
                label,
                detail: `Handshake succeeded. Server: "${serverName}" v${version}`,
              });
              return;
            }
            if (msg.error) {
              cleanup({
                ok: false,
                label,
                detail: `Server responded with JSON-RPC error: ${JSON.stringify(msg.error)}`,
                fix: 'The server understands MCP but returned an error during initialization. Check server logs.',
              });
              return;
            }
          }
        } catch {
          // Not JSON yet — might be partial; keep accumulating
        }
      }
    });

    child.on('error', (err) => {
      cleanup({
        ok: false,
        label,
        detail: `Process error: ${err.message}`,
        fix: 'Make sure the command exists and is executable.',
      });
    });

    child.on('close', (code) => {
      if (!settled) {
        cleanup({
          ok: false,
          label,
          detail: `Process exited with code ${code} before completing handshake.`,
          fix: 'The server crashed on startup. Check stderr for error details.',
          stderr: stderr.slice(0, 500) || '(none)',
        });
      }
    });

    // Send MCP initialize request (JSON-RPC 2.0)
    const initRequest = JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'mcp-doctor', version: '1.0.0' },
      },
    }) + '\n';

    try {
      child.stdin.write(initRequest);
    } catch (writeErr) {
      cleanup({
        ok: false,
        label,
        detail: `Failed to write to process stdin: ${writeErr.message}`,
        fix: 'The process may have exited immediately. Check stderr for startup errors.',
      });
    }
  });
}

module.exports = {
  serverType,
  checkConfigValid,
  checkExecutableExists,
  checkNetworkReachable,
  checkEnvVars,
  checkMCPHandshake,
};
