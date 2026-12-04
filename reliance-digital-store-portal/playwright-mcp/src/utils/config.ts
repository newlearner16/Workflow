import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function positiveInteger(value: string | undefined, fallback: number, name: string): number {
  if (value === undefined || value.trim() === "") return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }
  return parsed;
}

function nonNegativeInteger(value: string | undefined, fallback: number, name: string): number {
  if (value === undefined || value.trim() === "") return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new Error(`${name} must be a non-negative integer`);
  }
  return parsed;
}

const baseUrl = process.env.PORTAL_BASE_URL ?? "http://localhost:5173";
const parsedBaseUrl = new URL(baseUrl);
if (parsedBaseUrl.protocol !== "http:" && parsedBaseUrl.protocol !== "https:") {
  throw new Error("PORTAL_BASE_URL must use http or https");
}

const artifactSetting = process.env.MCP_ARTIFACTS_DIR ?? "./artifacts";

export const config = {
  portalBaseUrl: parsedBaseUrl.toString().replace(/\/$/, ""),
  artifactsDir: path.isAbsolute(artifactSetting)
    ? artifactSetting
    : path.resolve(packageRoot, artifactSetting),
  actionTimeoutMs: positiveInteger(
    process.env.MCP_ACTION_TIMEOUT_MS,
    10_000,
    "MCP_ACTION_TIMEOUT_MS",
  ),
  navigationTimeoutMs: positiveInteger(
    process.env.MCP_NAVIGATION_TIMEOUT_MS,
    20_000,
    "MCP_NAVIGATION_TIMEOUT_MS",
  ),
  maxRetries: nonNegativeInteger(process.env.MCP_MAX_RETRIES, 2, "MCP_MAX_RETRIES"),
  maxSessions: positiveInteger(process.env.MCP_MAX_SESSIONS, 5, "MCP_MAX_SESSIONS"),
  sessionTtlMs:
    positiveInteger(process.env.MCP_SESSION_TTL_MINUTES, 30, "MCP_SESSION_TTL_MINUTES")
    * 60_000,
};
