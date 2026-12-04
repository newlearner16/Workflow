import { randomUUID } from "node:crypto";
import { captureScreenshot } from "./artifacts.js";
import { log } from "./logger.js";
import {
  addLogToState,
  createExecution,
  getSession,
  type ExecutionRecord,
} from "./state.js";

export type ToolResponse = {
  content: Array<{ type: "text"; text: string }>;
  structuredContent: Record<string, unknown>;
  isError?: boolean;
};

export function response(
  value: Record<string, unknown>,
  isError = false,
): ToolResponse {
  return {
    content: [{ type: "text", text: JSON.stringify(value, null, 2) }],
    structuredContent: value,
    ...(isError ? { isError: true } : {}),
  };
}

function recordLog(
  level: "info" | "warn" | "error",
  event: string,
  fields: Parameters<typeof log>[2],
): void {
  addLogToState(log(level, event, fields));
}

export async function tracked<T extends Record<string, unknown>>(
  tool: string,
  sessionId: string | undefined,
  input: Record<string, unknown>,
  operation: (execution: ExecutionRecord) => Promise<T>,
): Promise<ToolResponse> {
  const execution = createExecution(tool, sessionId, input);
  recordLog("info", "tool.started", {
    tool,
    executionId: execution.executionId,
    sessionId,
  });
  try {
    const result = await operation(execution);
    execution.status = result.status === "failed" ? "failed" : "passed";
    execution.result = result;
    execution.finishedAt = new Date().toISOString();
    recordLog(execution.status === "failed" ? "warn" : "info", "tool.completed", {
      tool,
      executionId: execution.executionId,
      sessionId,
      details: { status: execution.status },
    });
    return response({ executionId: execution.executionId, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected tool failure";
    execution.status = "failed";
    execution.error = message;
    execution.finishedAt = new Date().toISOString();
    if (sessionId) {
      try {
        const session = getSession(sessionId);
        await captureScreenshot(session.page, {
          sessionId,
          executionId: execution.executionId,
          label: `${tool}-failure`,
        });
      } catch (screenshotError) {
        const screenshotMessage = screenshotError instanceof Error
          ? screenshotError.message
          : "Unknown screenshot failure";
        recordLog("warn", "failure.screenshot_unavailable", {
          tool,
          executionId: execution.executionId,
          sessionId,
          details: { message: screenshotMessage },
        });
      }
    }
    recordLog("error", "tool.failed", {
      tool,
      executionId: execution.executionId,
      sessionId,
      details: { message },
    });
    return response(
      { executionId: execution.executionId, status: "failed", error: message },
      true,
    );
  }
}

export function newSessionId(): string {
  return randomUUID();
}
