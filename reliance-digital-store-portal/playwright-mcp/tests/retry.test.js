import assert from "node:assert/strict";
import test from "node:test";
import { withRetry } from "../dist/utils/retry.js";

test("withRetry returns the successful result after a transient failure", async () => {
  let attempts = 0;
  const result = await withRetry(async () => {
    attempts += 1;
    if (attempts < 3) throw new Error("temporary");
    return "ready";
  }, { retries: 2, delayMs: 0 });

  assert.equal(result, "ready");
  assert.equal(attempts, 3);
});

test("withRetry stops after the configured retry count", async () => {
  let attempts = 0;
  await assert.rejects(
    withRetry(async () => {
      attempts += 1;
      throw new Error("unavailable");
    }, { retries: 1, delayMs: 0 }),
    /unavailable/,
  );
  assert.equal(attempts, 2);
});
