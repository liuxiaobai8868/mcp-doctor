'use strict';

/**
 * reporter.js
 * Formats and prints diagnostic results to stdout.
 */

// ANSI color codes (fallback to plain text when NO_COLOR is set or not a TTY)
const useColor = process.stdout.isTTY && !process.env.NO_COLOR;

const c = {
  reset: useColor ? '\x1b[0m' : '',
  bold: useColor ? '\x1b[1m' : '',
  dim: useColor ? '\x1b[2m' : '',
  green: useColor ? '\x1b[32m' : '',
  red: useColor ? '\x1b[31m' : '',
  yellow: useColor ? '\x1b[33m' : '',
  cyan: useColor ? '\x1b[36m' : '',
  gray: useColor ? '\x1b[90m' : '',
};

function ok(text) { return `${c.green}✅ ${text}${c.reset}`; }
function fail(text) { return `${c.red}❌ ${text}${c.reset}`; }
function skip(text) { return `${c.gray}⏭  ${text}${c.reset}`; }
function warn(text) { return `${c.yellow}⚠️  ${text}${c.reset}`; }
function info(text) { return `${c.cyan}ℹ  ${text}${c.reset}`; }

function printBanner() {
  console.log('');
  console.log(`${c.bold}╔══════════════════════════════════════════╗${c.reset}`);
  console.log(`${c.bold}║          🩺  MCP Doctor  v1.0.0          ║${c.reset}`);
  console.log(`${c.bold}╚══════════════════════════════════════════╝${c.reset}`);
  console.log('');
}

function printConfigInfo(filePath, serverCount) {
  if (filePath) {
    console.log(`${c.dim}Config: ${filePath}${c.reset}`);
  }
  console.log(`${c.dim}Servers found: ${serverCount}${c.reset}`);
  console.log('');
}

function printServerHeader(name, type) {
  console.log(`${c.bold}${c.cyan}── Server: ${name}${c.reset}  ${c.dim}[${type}]${c.reset}`);
}

function printCheckResult(result) {
  const symbol = result.skipped
    ? skip(result.label)
    : result.ok
      ? ok(result.label)
      : fail(result.label);

  console.log(`  ${symbol}`);

  if (result.detail) {
    console.log(`     ${c.dim}${result.detail}${c.reset}`);
  }

  if (!result.ok && result.stderr) {
    console.log(`     ${c.dim}stderr: ${result.stderr}${c.reset}`);
  }

  if (!result.ok && result.fix) {
    // Indent each line of multi-line fix messages
    const fixLines = result.fix.split('\n');
    console.log(`     ${c.yellow}Fix: ${fixLines[0]}${c.reset}`);
    for (let i = 1; i < fixLines.length; i++) {
      console.log(`          ${c.yellow}${fixLines[i]}${c.reset}`);
    }
  }
}

function printServerSummary(name, passed, total) {
  const allOk = passed === total;
  const status = allOk
    ? `${c.green}${c.bold}PASS${c.reset}`
    : `${c.red}${c.bold}FAIL${c.reset}`;
  console.log(`  ${c.dim}─────────────────────────────────────────${c.reset}`);
  console.log(`  Result: ${status}  ${c.dim}(${passed}/${total} checks passed)${c.reset}`);
  console.log('');
}

function printFinalSummary(results) {
  const total = results.length;
  const passed = results.filter((r) => r.allOk).length;
  const failed = total - passed;

  console.log(`${c.bold}══════════════════════════════════════════${c.reset}`);
  console.log(`${c.bold}Summary: ${passed}/${total} servers healthy${c.reset}`);

  if (failed === 0) {
    console.log(ok('All servers passed diagnostics!'));
  } else {
    console.log(fail(`${failed} server(s) have issues — see details above.`));
  }
  console.log('');
}

function printNotFound(searched) {
  console.log(warn('No MCP config found in standard locations.'));
  console.log('');
  console.log('Searched:');
  for (const loc of searched) {
    console.log(`  ${c.dim}${loc}${c.reset}`);
  }
  console.log('');
  console.log(`Use ${c.bold}--config <path>${c.reset} to specify your config file.`);
  console.log(`Example: ${c.cyan}mcp-doctor --config ~/.mcp.json${c.reset}`);
  console.log('');
}

function printParseError(filePath, error) {
  console.log(fail(`Failed to parse config: ${filePath}`));
  console.log(`  ${c.red}${error}${c.reset}`);
  console.log('');
}

module.exports = {
  printBanner,
  printConfigInfo,
  printServerHeader,
  printCheckResult,
  printServerSummary,
  printFinalSummary,
  printNotFound,
  printParseError,
};
