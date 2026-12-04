# Reliance Store Operations Playwright MCP Server

A TypeScript MCP server that automates the Store Operations Portal with Playwright. It uses MCP over stdio and exposes reusable tools for browser validation, screenshots, logs, and execution reports.

## Requirements

- Node.js 20 or later
- npm
- The Store Operations backend and frontend running locally

## Install

Run these commands from `reliance-digital-store-portal/playwright-mcp/`:

```powershell
npm install
npx playwright install chromium
Copy-Item .env.example .env
```

By default, the MCP server connects to `http://localhost:5173`. Set `PORTAL_BASE_URL` in `.env` if the frontend uses a different address.

Open separate terminals in `reliance-digital-store-portal/` and run the portal services, following the root [README](../README.md):

```powershell
cd backend
python -m uvicorn app.main:app --reload
```

```powershell
cd frontend
npm install
npm run dev
```

## Build and run

```powershell
npm run build
npm start
```

Run those commands with the current directory set to `playwright-mcp/`.
The server uses stdio; running it directly in a terminal does not provide an interactive CLI. Configure an MCP client (such as VS Code) to launch the process.
Run `npm test` from this directory to compile the server and execute its focused tests.

For development:

```powershell
npm run dev
```

## MCP client configuration

Add a server entry to the workspace MCP configuration (for VS Code, `.vscode/mcp.json` at the workspace root). Update the path if the workspace root is the portal folder rather than its parent:

```json
{
  "servers": {
    "reliance-store-playwright": {
      "type": "stdio",
      "command": "node",
      "args": [
        "${workspaceFolder}/reliance-digital-store-portal/playwright-mcp/dist/server.js"
      ],
      "env": {
        "PORTAL_BASE_URL": "http://localhost:5173",
        "MCP_ARTIFACTS_DIR": "./artifacts"
      }
    }
  }
}
```

## Tools

| Tool | Purpose |
|---|---|
| `open_application` | Launch Chromium and open the configured portal. Returns a `sessionId`. |
| `close_application` | Close a browser session and release its resources. |
| `search_product` | Search using the portal search field and return displayed products. |
| `validate_product_details` | Open product details and optionally compare expected category, price, and stock. |
| `validate_inventory` | Read a product's stock quantity from the visible product list. |
| `validate_low_stock_products` | Open the low-stock view and verify every listed product is at or below threshold 5. |
| `take_screenshot` | Save a screenshot of the current page. |
| `capture_logs` | Return recent structured logs, optionally scoped to a session. |
| `generate_execution_report` | Write a JSON report with tool outcomes and evidence references. |

Use the `sessionId` returned by `open_application` for tools that act on a browser page. Close the MCP process to release its sessions.

## Configuration

| Variable | Default | Description |
|---|---|---|
| `PORTAL_BASE_URL` | `http://localhost:5173` | Portal origin to open. |
| `MCP_ARTIFACTS_DIR` | `./artifacts` | Screenshot and report output directory, relative to this package unless absolute. |
| `MCP_LOG_LEVEL` | `info` | Pino log level. Logs are written to stderr to keep stdout clean for MCP stdio. |
| `MCP_ACTION_TIMEOUT_MS` | `10000` | Playwright action timeout. |
| `MCP_NAVIGATION_TIMEOUT_MS` | `20000` | Playwright navigation timeout. |
| `MCP_MAX_RETRIES` | `2` | Retry count for bounded, idempotent UI waits/actions. |
| `MCP_MAX_SESSIONS` | `5` | Maximum concurrent browser sessions. |
| `MCP_SESSION_TTL_MINUTES` | `30` | Idle session lifetime before automatic browser cleanup. |

## State, failures, and evidence

- Browser contexts are isolated per `sessionId` and kept in memory for the server process lifetime.
- Use `close_application` to release a session explicitly; idle sessions are also closed after the configured TTL.
- Tools return structured results with an execution ID, status, assertions, and evidence paths.
- Failures are logged and surfaced as MCP tool errors. UI assertion failures are returned with `status: "failed"` and their assertion details.
- Screenshots are saved under `artifacts/<sessionId>/`; reports are saved in the artifacts directory.
- Retry logic is bounded. Do not retry failed assertions or add side-effecting stock updates to read-only scenarios.
- The current portal UI only offers the default low-stock threshold of 5. Other thresholds are rejected as unsupported by the UI.
- The existing backend uses in-memory product data. Keep validation read-only unless using a disposable test environment.

## Copilot readiness

Future Copilot Agents, Skills, and repository instructions can call these tools through the configured MCP server. They should use the structured `status` and assertion fields as the source of truth, include evidence paths in reports, and treat server errors or unsupported behavior as blockers—not successful validation. This package does not create or modify any agent, skill, or repository instruction files.
