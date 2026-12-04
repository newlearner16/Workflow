import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { config } from "./utils/config.js";
import {
  addLogToState,
  closeAllSessions,
  closeSession,
  getSessions,
} from "./utils/state.js";
import { log } from "./utils/logger.js";
import {
  closeApplicationInput,
  closeApplicationTool,
} from "./tools/close-application.js";
import {
  openApplicationInput,
  openApplicationTool,
} from "./tools/open-application.js";
import {
  searchProductInput,
  searchProductTool,
  validateInventoryInput,
  validateInventoryTool,
  validateProductDetailsInput,
  validateProductDetailsTool,
} from "./tools/product-tools.js";
import {
  validateLowStockInput,
  validateLowStockProductsTool,
} from "./tools/inventory-tools.js";
import {
  captureLogsInput,
  captureLogsTool,
  generateExecutionReportInput,
  generateExecutionReportTool,
  takeScreenshotInput,
  takeScreenshotTool,
} from "./tools/evidence-tools.js";

const server = new McpServer({
  name: "reliance-store-playwright",
  version: "1.0.0",
});

server.registerTool(
  "open_application",
  {
    description: "Launch Chromium and open the configured Store Operations Portal.",
    inputSchema: openApplicationInput,
  },
  openApplicationTool,
);
server.registerTool(
  "close_application",
  {
    description: "Close a browser session and release its Playwright resources.",
    inputSchema: closeApplicationInput,
  },
  closeApplicationTool,
);
server.registerTool(
  "search_product",
  {
    description: "Search products in the portal UI and return visible results and evidence.",
    inputSchema: searchProductInput,
  },
  searchProductTool,
);
server.registerTool(
  "validate_product_details",
  {
    description: "Open a product's UI details and optionally compare expected fields.",
    inputSchema: validateProductDetailsInput,
  },
  validateProductDetailsTool,
);
server.registerTool(
  "validate_inventory",
  {
    description: "Read a product's available stock from the currently displayed product table.",
    inputSchema: validateInventoryInput,
  },
  validateInventoryTool,
);
server.registerTool(
  "validate_low_stock_products",
  {
    description: "Open the low-stock UI and verify each visible stock quantity is within threshold 5.",
    inputSchema: validateLowStockInput,
  },
  validateLowStockProductsTool,
);
server.registerTool(
  "take_screenshot",
  {
    description: "Capture and store a screenshot of the current portal page.",
    inputSchema: takeScreenshotInput,
  },
  takeScreenshotTool,
);
server.registerTool(
  "capture_logs",
  {
    description: "Return recent structured execution logs, optionally filtered by session.",
    inputSchema: captureLogsInput,
  },
  captureLogsTool,
);
server.registerTool(
  "generate_execution_report",
  {
    description: "Write a JSON report containing execution outcomes and evidence references.",
    inputSchema: generateExecutionReportInput,
  },
  generateExecutionReportTool,
);

let shuttingDown = false;
let cleanupInterval: NodeJS.Timeout | undefined;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  if (cleanupInterval) clearInterval(cleanupInterval);
  addLogToState(log("info", "server.shutdown", { details: { signal } }));
  try {
    await closeAllSessions();
  } catch (error) {
    addLogToState(log("error", "server.session_cleanup_failed", {
      details: { message: error instanceof Error ? error.message : "Unknown cleanup error" },
    }));
  } finally {
    await server.close();
  }
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));

const transport = new StdioServerTransport();
await server.connect(transport);
addLogToState(log("info", "server.started", { details: { transport: "stdio" } }));

cleanupInterval = setInterval(() => {
  const now = Date.now();
  for (const session of getSessions()) {
    if (now - Date.parse(session.lastActivityAt) < config.sessionTtlMs) continue;
    void closeSession(session.sessionId)
      .then(() => addLogToState(log("info", "session.expired", {
        sessionId: session.sessionId,
      })))
      .catch((error: unknown) => addLogToState(log("error", "session.cleanup_failed", {
        sessionId: session.sessionId,
        details: { message: error instanceof Error ? error.message : "Unknown cleanup error" },
      })));
  }
}, Math.min(config.sessionTtlMs, 60_000));
cleanupInterval.unref();
