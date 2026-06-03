'use strict';

/**
 * index.js
 * Main diagnostic engine — runs all checks for a server map and returns results.
 */

const {
  serverType,
  checkConfigValid,
  checkExecutableExists,
  checkNetworkReachable,
  checkEnvVars,
  checkMCPHandshake,
} = require('./checks');

const { printServerHeader, printCheckResult, printServerSummary } = require('./reporter');

/**
 * Run all diagnostics for a single server entry.
 * @param {string} name
 * @param {object} serverConfig
 * @param {object} options  { timeoutMs, verbose }
 * @returns {Promise<{ name, type, checks, allOk }>}
 */
async function diagnoseServer(name, serverConfig, options = {}) {
  const timeoutMs = options.timeoutMs || 8000;
  const type = serverType(serverConfig);

  printServerHeader(name, type);

  const checks = [];

  // Run checks sequentially so we can short-circuit on early failures
  // Check 1: Config validity
  const c1 = checkConfigValid(name, serverConfig);
  checks.push(c1);
  printCheckResult(c1);

  if (!c1.ok) {
    // Config is invalid — skip remaining checks
    const result = { name, type, checks, allOk: false };
    const passed = checks.filter((c) => c.ok || c.skipped).length;
    printServerSummary(name, checks.filter((c) => c.ok).length, checks.length - checks.filter((c) => c.skipped).length);
    return result;
  }

  // Check 2: Executable (stdio only)
  const c2 = checkExecutableExists(serverConfig);
  checks.push(c2);
  printCheckResult(c2);

  // Check 3: Network reachability (http/sse only)
  const c3 = await checkNetworkReachable(serverConfig, timeoutMs);
  checks.push(c3);
  printCheckResult(c3);

  // Check 4: Env vars
  const c4 = checkEnvVars(serverConfig);
  checks.push(c4);
  printCheckResult(c4);

  // Check 5: MCP handshake (stdio only, only if executable was found)
  let c5;
  if (type === 'stdio' && !c2.ok) {
    c5 = {
      ok: false,
      label: 'MCP initialize handshake',
      detail: 'Skipped — executable not found.',
      skipped: false,
    };
  } else {
    c5 = await checkMCPHandshake(serverConfig, timeoutMs);
  }
  checks.push(c5);
  printCheckResult(c5);

  const nonSkipped = checks.filter((c) => !c.skipped);
  const passed = nonSkipped.filter((c) => c.ok).length;
  const allOk = passed === nonSkipped.length;

  printServerSummary(name, passed, nonSkipped.length);

  return { name, type, checks, allOk };
}

/**
 * Run diagnostics for all servers in the map.
 * @param {object} servers  { serverName: serverConfig, ... }
 * @param {object} options  { timeoutMs }
 * @returns {Promise<Array<{ name, type, checks, allOk }>>}
 */
async function diagnoseAll(servers, options = {}) {
  const results = [];

  for (const [name, config] of Object.entries(servers)) {
    // Run each server independently — failure doesn't block others
    try {
      const result = await diagnoseServer(name, config, options);
      results.push(result);
    } catch (err) {
      results.push({
        name,
        type: 'unknown',
        checks: [{
          ok: false,
          label: 'Unexpected error',
          detail: err.message,
        }],
        allOk: false,
      });
    }
  }

  return results;
}

module.exports = { diagnoseServer, diagnoseAll };
