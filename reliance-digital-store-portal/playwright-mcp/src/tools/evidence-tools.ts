import { z } from "zod";
import { writeReport } from "../utils/artifacts.js";
import { captureScreenshot } from "../utils/artifacts.js";
import {
  addEvidence,
  getEvidence,
  getExecutionHistory,
  getSession,
  getStoredLogs,
  type Evidence,
} from "../utils/state.js";
import { response, tracked } from "../utils/tool.js";

export const takeScreenshotInput = {
  sessionId: z.string().uuid(),
  label: z.string().max(100).optional(),
};

export function takeScreenshotTool(args: z.infer<z.ZodObject<typeof takeScreenshotInput>>) {
  return tracked("take_screenshot", args.sessionId, { label: args.label }, async (execution) => {
    const session = getSession(args.sessionId);
    const evidence = await captureScreenshot(session.page, {
      sessionId: args.sessionId,
      executionId: execution.executionId,
      label: args.label ?? "manual-capture",
    });
    return { status: "passed", evidence };
  });
}

export const captureLogsInput = {
  sessionId: z.string().uuid().optional(),
  limit: z.number().int().min(1).max(200).default(50),
};

export function captureLogsTool(args: z.infer<z.ZodObject<typeof captureLogsInput>>) {
  const logs = getStoredLogs(args.sessionId, args.limit);
  return response({ status: "passed", count: logs.length, logs });
}

export const generateExecutionReportInput = {
  sessionId: z.string().uuid().optional(),
};

export async function generateExecutionReportTool(
  args: z.infer<z.ZodObject<typeof generateExecutionReportInput>>,
) {
  return tracked(
    "generate_execution_report",
    args.sessionId,
    {},
    async (execution) => {
      const executions = getExecutionHistory(args.sessionId)
        .filter((item) => item.executionId !== execution.executionId);
      const evidence = getEvidence(args.sessionId);
      const report = {
        generatedAt: new Date().toISOString(),
        sessionId: args.sessionId,
        totals: {
          executions: executions.length,
          passed: executions.filter((item) => item.status === "passed").length,
          failed: executions.filter((item) => item.status === "failed").length,
          evidence: evidence.length,
        },
        executions,
        evidence,
        logs: getStoredLogs(args.sessionId, 200),
      };
      const reportPath = await writeReport(
        `execution-report-${args.sessionId ?? "all"}-${execution.executionId}`,
        report,
      );
      const reportEvidence: Evidence = {
        type: "report",
        path: reportPath,
        createdAt: new Date().toISOString(),
        description: "Structured MCP execution report",
      };
      addEvidence(reportEvidence, args.sessionId, execution.executionId);
      return { status: "passed", reportPath, report };
    },
  );
}
