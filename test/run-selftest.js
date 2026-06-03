#!/usr/bin/env node
'use strict';

/**
 * run-selftest.js
 * Self-test for mcp-doctor using a local mock MCP server fixture.
 *
 * Test matrix:
 *   1. mock-ok       — valid stdio server that completes handshake      → PASS
 *   2. bad-command   — command that doesn't exist                        → FAIL (exec check)
 *   3. missing-env   — env vars not set                                  → FAIL (env check)
 *   4. bad-url       — HTTP server on a port nothing is listening on     → FAIL (network check)
 *   5. bad-json-cfg  — config with neither command nor url               → FAIL (config check)
 */

const path = require('path');
const { diagnoseServer } = require('../src/index');
const { printBanner, printFinalSummary } = require('../src/reporter');

const MOCK_SERVER_PATH = path.resolve(__dirname, 'mock-mcp-server.js');

const testCases = [
  {
    name: 'mock-ok',
    config: {
      command: process.execPath, // node itself
      args: [MOCK_SERVER_PATH],
      env: {},
    },
    expectAllOk: true,
  },
  {
    name: 'bad-command',
    config: {
      command: 'this-command-definitely-does-not-exist-xyz',
      args: [],
    },
    expectAllOk: false,
  },
  {
    name: 'missing-env',
    config: {
      command: process.execPath,
      args: [MOCK_SERVER_PATH],
      env: {
        REQUIRED_API_KEY: '',
        ANOTHER_SECRET: '',
      },
    },
    expectAllOk: false,
  },
  {
    name: 'bad-url',
    config: {
      url: 'http://localhost:19998/mcp',
    },
    expectAllOk: false,
  },
  {
    name: 'bad-config',
    config: {
      // no command and no url
      description: 'this is invalid',
    },
    expectAllOk: false,
  },
];

async function runSelfTest() {
  printBanner();
  console.log('Running self-test with 5 test cases...\n');

  const summaryResults = [];
  let passed = 0;
  let failed = 0;

  for (const tc of testCases) {
    const result = await diagnoseServer(tc.name, tc.config, { timeoutMs: 5000 });

    const testPassed = result.allOk === tc.expectAllOk;
    const testStatus = testPassed ? '✅ TEST PASS' : '❌ TEST FAIL';
    const expectLabel = tc.expectAllOk ? 'expected PASS' : 'expected FAIL';

    console.log(`  ${testStatus}  [${tc.name}]  ${expectLabel}, got ${result.allOk ? 'PASS' : 'FAIL'}\n`);

    summaryResults.push({ ...result, allOk: testPassed });
    if (testPassed) passed++;
    else failed++;
  }

  console.log('═══════════════════════════════════════════');
  console.log(`Self-test complete: ${passed}/${testCases.length} test cases passed`);
  if (failed > 0) {
    console.log(`\n❌ ${failed} test(s) produced unexpected results.`);
    process.exit(1);
  } else {
    console.log('\n✅ All self-tests passed!');
    process.exit(0);
  }
}

runSelfTest().catch((err) => {
  console.error('Self-test fatal error:', err);
  process.exit(2);
});
