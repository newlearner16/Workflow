import { z } from "zod";
import { config } from "../utils/config.js";
import { captureScreenshot } from "../utils/artifacts.js";
import { getSession } from "../utils/state.js";
import { withRetry } from "../utils/retry.js";
import { tracked } from "../utils/tool.js";

export const validateLowStockInput = {
  sessionId: z.string().uuid(),
  threshold: z.number().int().nonnegative().default(5),
};

async function lowStockNamesFromResponse(
  response: import("playwright").Response,
): Promise<string[]> {
  await response.finished();
  if (!response.ok()) {
    throw new Error(`Low-stock API returned HTTP ${response.status()}`);
  }
  const body: unknown = await response.json();
  if (!Array.isArray(body) || !body.every(
    (product): product is { name: string } =>
      typeof product === "object" && product !== null
      && "name" in product && typeof product.name === "string",
  )) {
    throw new Error("Low-stock API returned an unexpected response shape");
  }
  return body.map((product) => product.name);
}

export function validateLowStockProductsTool(
  args: z.infer<z.ZodObject<typeof validateLowStockInput>>,
) {
  return tracked(
    "validate_low_stock_products",
    args.sessionId,
    { threshold: args.threshold },
    async (execution) => {
      if (args.threshold !== 5) {
        throw new Error(
          "The portal UI currently supports only its configured low-stock threshold of 5.",
        );
      }
      const session = getSession(args.sessionId);
      const page = session.page;
      const lowStockButton = page.getByRole("button", { name: /Low stock/ });
      let apiResponse: import("playwright").Response | undefined;
      if (await lowStockButton.getAttribute("aria-pressed") !== "true") {
        const apiResponsePromise = page.waitForResponse((response) => {
          const url = new URL(response.url());
          return url.pathname === "/api/products/low-stock"
            && url.searchParams.get("threshold") === String(args.threshold);
        }, { timeout: config.navigationTimeoutMs });
        await lowStockButton.click();
        apiResponse = await apiResponsePromise;
      }
      const expectedNames = apiResponse
        ? await lowStockNamesFromResponse(apiResponse)
        : undefined;
      await page.waitForFunction((expected: { names?: string[]; threshold: number }) => {
        if (document.querySelector('[role="alert"]')) return true;
        const rows = Array.from(document.querySelectorAll("tbody tr"));
        const displayedNames = rows.map(
          (row) => row.querySelector("td:first-child button")?.textContent?.trim() ?? "",
        );
        if (expected.names) {
          if (expected.names.length === 0) {
            return displayedNames.length === 0
              && document.body.innerText.includes("No low-stock products found.");
          }
          return displayedNames.length === expected.names.length
            && displayedNames.every((name, index) => name === expected.names?.[index]);
        }
        if (document.body.innerText.includes("No low-stock products found.")) return true;
        const cells = rows.map((row) => row.querySelector("td:nth-child(4)"));
        return cells.length > 0 && cells.every((cell) => {
          if (!cell) return false;
          const quantity = Number((cell.textContent ?? "").trim());
          return Number.isFinite(quantity) && quantity <= expected.threshold;
        });
      }, { names: expectedNames, threshold: args.threshold }, { timeout: config.actionTimeoutMs });
      await withRetry(
        () => page.getByRole("table").waitFor({ state: "visible" }),
        { retries: config.maxRetries },
      );
      const alerts = await page.getByRole("alert").allTextContents();
      if (alerts.length > 0) {
        throw new Error(`Low-stock product load failed: ${alerts.join("; ")}`);
      }
      const empty = await page
        .getByText("No low-stock products found.", { exact: true })
        .isVisible()
        .catch(() => false);
      const rows = empty ? [] : await page.getByRole("row").evaluateAll((items) =>
        items.slice(1).map((row) => {
          const cells = Array.from(row.querySelectorAll("td"));
          return {
            name: cells[0]?.textContent?.trim() ?? "",
            category: cells[1]?.textContent?.trim() ?? "",
            price: cells[2]?.textContent?.trim() ?? "",
            stockQuantity: Number(cells[3]?.textContent?.trim()),
          };
        }),
      );
      const compliant = rows.every((product) =>
        Number.isFinite(product.stockQuantity) && product.stockQuantity <= args.threshold,
      );
      const screenshot = await captureScreenshot(page, {
        sessionId: args.sessionId,
        executionId: execution.executionId,
        label: "low-stock-products",
      });
      return {
        status: compliant ? "passed" : "failed",
        threshold: args.threshold,
        products: rows,
        empty,
        assertions: [{
          name: "all-products-at-or-below-threshold",
          status: compliant ? "passed" : "failed",
        }],
        evidence: [screenshot],
      };
    },
  );
}
