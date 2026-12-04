import { randomUUID } from "node:crypto";
import type { Browser, BrowserContext, Page } from "playwright";
import type { LogEntry } from "./logger.js";

export interface Evidence {
  type: "screenshot" | "report";
  path: string;
  createdAt: string;
  description: string;
}

export interface ExecutionRecord {
  executionId: string;
  tool: string;
  sessionId?: string;
  startedAt: string;
  finishedAt?: string;
  status: "running" | "passed" | "failed";
  input: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: string;
  evidence: Evidence[];
}

export interface BrowserSession {
  sessionId: string;
  browser: Browser;
  context: BrowserContext;
  page: Page;
  createdAt: string;
  lastActivityAt: string;
  executions: ExecutionRecord[];
  evidence: Evidence[];
}

const sessions = new Map<string, BrowserSession>();
const allExecutions: ExecutionRecord[] = [];
const allEvidence: Evidence[] = [];
const allLogs: LogEntry[] = [];
const maxExecutions = 1000;
const maxSessionExecutions = 500;
const maxEvidence = 1000;
const maxSessionEvidence = 500;

export function createExecution(
  tool: string,
  sessionId: string | undefined,
  input: Record<string, unknown>,
): ExecutionRecord {
  const execution: ExecutionRecord = {
    executionId: randomUUID(),
    tool,
    sessionId,
    startedAt: new Date().toISOString(),
    status: "running",
    input,
    evidence: [],
  };
  allExecutions.push(execution);
  if (allExecutions.length > maxExecutions) {
    allExecutions.splice(0, allExecutions.length - maxExecutions);
  }
  const session = sessions.get(sessionId ?? "");
  if (session) {
    session.executions.push(execution);
    if (session.executions.length > maxSessionExecutions) {
      session.executions.splice(0, session.executions.length - maxSessionExecutions);
    }
  }
  return execution;
}

export function addEvidence(
  evidence: Evidence,
  sessionId?: string,
  executionId?: string,
): void {
  allEvidence.push(evidence);
  if (allEvidence.length > maxEvidence) {
    allEvidence.splice(0, allEvidence.length - maxEvidence);
  }
  const session = sessions.get(sessionId ?? "");
  if (session) {
    session.evidence.push(evidence);
    if (session.evidence.length > maxSessionEvidence) {
      session.evidence.splice(0, session.evidence.length - maxSessionEvidence);
    }
  }
  if (executionId) {
    const execution = allExecutions.find((entry) => entry.executionId === executionId);
    execution?.evidence.push(evidence);
  }
}

export function getExecutionHistory(sessionId?: string): ExecutionRecord[] {
  return allExecutions.filter((entry) => !sessionId || entry.sessionId === sessionId);
}

export function getEvidence(sessionId?: string): Evidence[] {
  return sessionId
    ? (sessions.get(sessionId)?.evidence ?? [])
    : [...allEvidence];
}

export function addLogToState(entry: LogEntry): void {
  allLogs.push(entry);
  if (allLogs.length > 1000) allLogs.splice(0, allLogs.length - 1000);
}

export function getStoredLogs(sessionId?: string, limit = 100): LogEntry[] {
  return allLogs
    .filter((entry) => !sessionId || entry.sessionId === sessionId)
    .slice(-limit);
}

export function addSession(session: BrowserSession): void {
  sessions.set(session.sessionId, session);
}

export function attachExecutionToSession(
  sessionId: string,
  execution: ExecutionRecord,
): void {
  const session = sessions.get(sessionId);
  if (session && !session.executions.includes(execution)) {
    execution.sessionId = sessionId;
    session.executions.push(execution);
    if (session.executions.length > maxSessionExecutions) {
      session.executions.splice(0, session.executions.length - maxSessionExecutions);
    }
  }
}

export function sessionCount(): number {
  return sessions.size;
}

export function getSession(sessionId: string): BrowserSession {
  const session = sessions.get(sessionId);
  if (!session) throw new Error(`Unknown or expired browser session: ${sessionId}`);
  session.lastActivityAt = new Date().toISOString();
  return session;
}

export function getSessions(): BrowserSession[] {
  return [...sessions.values()];
}

export async function closeSession(sessionId: string): Promise<void> {
  const session = sessions.get(sessionId);
  if (!session) throw new Error(`Unknown or expired browser session: ${sessionId}`);
  sessions.delete(sessionId);
  try {
    await session.context.close();
  } finally {
    await session.browser.close();
  }
}

export async function closeAllSessions(): Promise<void> {
  const open = getSessions();
  sessions.clear();
  const outcomes = await Promise.allSettled(
    open.map(async (session) => {
      try {
        await session.context.close();
      } finally {
        await session.browser.close();
      }
    }),
  );
  const failures = outcomes.filter(
    (outcome): outcome is PromiseRejectedResult => outcome.status === "rejected",
  );
  if (failures.length > 0) {
    throw new AggregateError(
      failures.map((failure) => failure.reason),
      `Failed to close ${failures.length} browser session(s)`,
    );
  }
}
