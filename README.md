# mcp-doctor

**Diagnose why your MCP (Model Context Protocol) server won't connect.**

A zero-dependency CLI that inspects every layer — config syntax, executable presence, network reachability, environment variables, and a live JSON-RPC handshake — and tells you exactly what's wrong and how to fix it.

```
╔══════════════════════════════════════════╗
║          🩺  MCP Doctor  v1.0.0          ║
╚══════════════════════════════════════════╝

Config: /Users/you/.mcp.json
Servers found: 2

── Server: my-server  [stdio]
  ✅ Config JSON valid
  ✅ Executable found on PATH
     Found at: /usr/local/bin/node
  ⏭  Network host reachable    (N/A)
  ✅ Environment variables set
  ✅ MCP initialize handshake
     Handshake succeeded. Server: "my-mcp-server" v1.2.0
  ─────────────────────────────────────────
  Result: PASS  (4/4 checks passed)
```

---

## Install

No install required — run directly with `npx`:

```bash
npx mcp-doctor
```

Or install globally:

```bash
npm install -g mcp-doctor
```

Requires **Node.js 18+**. Zero npm dependencies.

---

## Usage

```bash
# Auto-discover config from standard locations
mcp-doctor

# Point at a specific config file
mcp-doctor --config /path/to/.mcp.json

# Only check one server
mcp-doctor --server my-server-name

# Custom timeout per check (default: 8000ms)
mcp-doctor --timeout 15000

# Help
mcp-doctor --help
```

---

## What it checks

For each server in your config, mcp-doctor runs up to 5 checks:

| # | Check | Applies to |
|---|-------|-----------|
| 1 | **Config JSON valid** — required fields present, correct types | all |
| 2 | **Executable found on PATH** — `command` resolves via `which`/`where` | stdio |
| 3 | **Network host reachable** — TCP connect test to host:port | http / sse |
| 4 | **Environment variables set** — all `env` entries have non-empty values | all |
| 5 | **MCP initialize handshake** — spawns the process, sends a real JSON-RPC `initialize` request, verifies the response | stdio |

Check 5 is the most valuable: it catches servers that exist on disk but crash on startup, print wrong output, or speak a different protocol.

---

## Config format

mcp-doctor reads the `mcpServers` block from any of these locations (in order):

| Platform | Path |
|----------|------|
| Any | `./.mcp.json` (current directory) |
| macOS | `~/Library/Application Support/Claude/claude_desktop_config.json` |
| Windows | `%APPDATA%\Claude\claude_desktop_config.json` |
| Linux | `~/.config/Claude/claude_desktop_config.json` |
| Any | `~/.mcp.json` |

Or pass `--config <path>` for any custom location.

### stdio server

```json
{
  "mcpServers": {
    "my-server": {
      "command": "node",
      "args": ["/path/to/server.js"],
      "env": {
        "API_KEY": "sk-...",
        "DATABASE_URL": "postgres://..."
      }
    }
  }
}
```

### HTTP / SSE server

```json
{
  "mcpServers": {
    "remote": {
      "url": "http://localhost:3000/mcp"
    }
  }
}
```

See `examples/.mcp.json` for a working example with both passing and failing servers.

---

## Self-test

```bash
npm test
```

Runs 5 scenarios against a local mock MCP server (included in the repo) with no external dependencies.

Expected output:

```
Self-test complete: 5/5 test cases passed
✅ All self-tests passed!
```

---

## Exit codes

| Code | Meaning |
|------|---------|
| `0` | All servers healthy |
| `1` | One or more servers have issues (or config not found) |
| `2` | Unexpected fatal error |

---

## Project structure

```
mcp-doctor/
├── src/
│   ├── cli.js           # CLI entry point & arg parsing
│   ├── index.js         # Diagnostic orchestrator
│   ├── checks.js        # Individual check implementations
│   ├── config-loader.js # Config discovery & parsing
│   └── reporter.js      # Terminal output formatting
├── test/
│   ├── mock-mcp-server.js   # Minimal MCP server fixture
│   └── run-selftest.js      # Self-test runner
├── examples/
│   └── .mcp.json        # Sample config (1 good, 3 broken)
├── package.json
├── LICENSE
└── README.md
```

---

## License

MIT © 2026 liuxiaobai

---

---

# mcp-doctor（中文）

**诊断你的 MCP (Model Context Protocol) Server 为什么连不上。**

零依赖 CLI，逐层检查每个 MCP Server：配置语法、可执行文件是否存在、网络是否可达、环境变量是否齐全，以及真实的 JSON-RPC 握手——并给出清晰的结论和修复建议。

## 安装

无需安装，直接用 npx：

```bash
npx mcp-doctor
```

或全局安装：

```bash
npm install -g mcp-doctor
```

需要 Node.js 18+，零 npm 依赖。

## 使用

```bash
# 自动发现配置文件
mcp-doctor

# 指定配置文件路径
mcp-doctor --config /path/to/.mcp.json

# 只检查某一个 server
mcp-doctor --server my-server-name

# 自定义超时（默认 8000ms）
mcp-doctor --timeout 15000
```

## 检查项目

| # | 检查项 | 适用范围 |
|---|--------|---------|
| 1 | 配置 JSON 合法性 | 所有 |
| 2 | 可执行文件存在且可找到 | stdio |
| 3 | 网络主机端口可达（TCP 连通测试） | http/sse |
| 4 | 环境变量全部有值 | 所有 |
| 5 | MCP initialize 握手（真实 JSON-RPC 测试） | stdio |

## 配置文件格式

支持 `.mcp.json` 或 Claude Desktop 的 `claude_desktop_config.json`，结构如下：

```json
{
  "mcpServers": {
    "my-server": {
      "command": "node",
      "args": ["/path/to/server.js"],
      "env": { "API_KEY": "sk-..." }
    }
  }
}
```

## 自测

```bash
npm test
```

## 退出码

- `0` — 所有 server 健康
- `1` — 有 server 存在问题
- `2` — 意外错误

## License

MIT © 2026 liuxiaobai
