import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { config } from "./config.js";
import { addEvidence, type Evidence } from "./state.js";

function safeSegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80) || "evidence";
}

export async function captureScreenshot(
  page: import("playwright").Page,
  options: { sessionId: string; executionId: string; label?: string },
): Promise<Evidence> {
  const folder = path.join(config.artifactsDir, safeSegment(options.sessionId));
  await mkdir(folder, { recursive: true });
  const filename = `${Date.now()}-${safeSegment(options.label ?? "page")}.png`;
  const outputPath = path.join(folder, filename);
  await page.screenshot({ path: outputPath, fullPage: true });
  const evidence: Evidence = {
    type: "screenshot",
    path: outputPath,
    createdAt: new Date().toISOString(),
    description: options.label ?? "Browser screenshot",
  };
  addEvidence(evidence, options.sessionId, options.executionId);
  return evidence;
}

export async function writeReport(
  filename: string,
  report: Record<string, unknown>,
): Promise<string> {
  await mkdir(config.artifactsDir, { recursive: true });
  const outputPath = path.join(config.artifactsDir, `${safeSegment(filename)}.json`);
  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  return outputPath;
}
