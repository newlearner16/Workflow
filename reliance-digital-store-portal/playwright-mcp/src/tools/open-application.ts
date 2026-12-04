import { chromium } from "playwright";
import { z } from "zod";
import { config } from "../utils/config.js";
import { log } from "../utils/logger.js";
import {
  addLogToState,
  addSession,
  attachExecutionToSession,
  sessionCount,
} from "../utils/state.js";
import { newSessionId, response, tracked } from "../utils/tool.js";

export const openApplicationInput = {
  waitFor: z.enum(["domcontentloaded", "load", "networkidle"]).optional(),
};

export async function openApplication(args: { waitFor?: "domcontentloaded" | "load" | "networkidle" }) {
  if (sessionCount() >= config.maxSessions) {
    throw new Error(`Maximum browser sessions reached (${config.maxSessions})`);
  }
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    page.setDefaultTimeout(config.actionTimeoutMs);
    page.setDefaultNavigationTimeout(config.navigationTimeoutMs);
    await page.goto(config.portalBaseUrl, { waitUntil: args.waitFor ?? "domcontentloaded" });
    await page.getByRole("heading", { name: /Reliance Digital/i }).waitFor();
    const sessionId = newSessionId();
    const now = new Date().toISOString();
    addSession({
      sessionId,
      browser,
      context,
      page,
      createdAt: now,
      lastActivityAt: now,
      executions: [],
      evidence: [],
    });
    addLogToState(log("info", "application.opened", { sessionId }));
    return {
      sessionId,
      status: "passed" as const,
      url: page.url(),
      title: await page.title(),
      message: "Store Operations Portal is open",
    };
  } catch (error) {
    await browser.close();
    throw error;
  }
}

export async function openApplicationTool(args: { waitFor?: "domcontentloaded" | "load" | "networkidle" }) {
  return tracked("open_application", undefined, {}, async (execution) => {
    const result = await openApplication(args);
    attachExecutionToSession(result.sessionId, execution);
    return result;
  });
}
