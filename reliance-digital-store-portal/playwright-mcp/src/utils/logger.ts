import pino from "pino";

export type LogLevel = "info" | "warn" | "error";

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  event: string;
  tool?: string;
  executionId?: string;
  sessionId?: string;
  details?: Record<string, unknown>;
}

const output = pino(
  { level: process.env.MCP_LOG_LEVEL ?? "info" },
  pino.destination({ dest: 2, sync: false }),
);

export function log(
  level: LogLevel,
  event: string,
  fields: Omit<LogEntry, "timestamp" | "level" | "event"> = {},
): LogEntry {
  const entry: LogEntry = { timestamp: new Date().toISOString(), level, event, ...fields };
  output[level]({ ...fields, event }, event);
  return entry;
}
