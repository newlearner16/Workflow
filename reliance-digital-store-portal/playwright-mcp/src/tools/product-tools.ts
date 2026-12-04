import { z } from "zod";
import { config } from "../utils/config.js";
import { captureScreenshot } from "../utils/artifacts.js";
import { getSession } from "../utils/state.js";
import { withRetry } from "../utils/retry.js";
import { tracked } from "../utils/tool.js";

const sessionIdSchema = z.string().uuid();

export const searchProductInput = {
  sessionId: sessionIdSchema,
  searchTerm: z.string().max(200),
};

export const validateProductDetailsInput = {
  sessionId: sessionIdSchema,
  productName: z.string().min(1).max(200),
  expectedCategory: z.string().optional(),
  expectedPrice: z.number().positive().optional(),
  expectedStockQuantity: z.number().int().nonnegative().optional(),
};

function assertionsMatch(observed: unknown, expected: unknown): boolean {
  if (expected === undefined) return true;
  if (typeof observed === "number" && typeof expected === "number") {
    return Math.abs(observed - expected) < 0.005;
  }
  return String(observed).trim().toLowerCase() === String(expected).trim().toLowerCase();
}

async function readProductRows(page: import("playwright").Page) {
  return page.getByRole("row").evaluateAll((rows) =>
    rows.slice(1).map((row) =>
      Array.from(row.querySelectorAll("td")).slice(0, 4).map((cell) =>
        (cell.textContent ?? "").trim(),
      ),
    ),
  );
}

async function productNamesFromResponse(
  response: import("playwright").Response,
): Promise<string[]> {
  await response.finished();
  if (!response.ok()) {
    throw new Error(`Product API returned HTTP ${response.status()}`);
  }
  const body: unknown = await response.json();
  if (!Array.isArray(body) || !body.every(
    (product): product is { name: string } =>
      typeof product === "object" && product !== null
      && "name" in product && typeof product.name === "string",
  )) {
    throw new Error("Product API returned an unexpected response shape");
  }
  return body.map((product) => product.name);
}

async function waitForRenderedProductNames(
  page: import("playwright").Page,
  expectedNames: string[],
): Promise<void> {
  await page.waitForFunction((names: string[]) => {
    if (document.querySelector('[role="alert"]')) return true;
    const rows = Array.from(document.querySelectorAll("tbody tr"));
    const displayedNames = rows.map(
      (row) => row.querySelector("td:first-child button")?.textContent?.trim() ?? "",
    );
    if (names.length === 0) {
      return displayedNames.length === 0
        && document.body.innerText.includes("No products found.");
    }
    return displayedNames.length === names.length
      && displayedNames.every((name, index) => name === names[index]);
  }, expectedNames, { timeout: config.actionTimeoutMs });
}

export function searchProductTool(args: z.infer<z.ZodObject<typeof searchProductInput>>) {
  return tracked("search_product", args.sessionId, { searchTerm: args.searchTerm }, async (execution) => {
    const session = getSession(args.sessionId);
    const page = session.page;
    const search = page.getByRole("textbox", { name: "Search products" });
    let responseForCurrentView: import("playwright").Response | undefined;
    if (!(await search.isVisible().catch(() => false))) {
      const currentViewResponse = page.waitForResponse((response) =>
        new URL(response.url()).pathname === "/api/products",
      { timeout: config.navigationTimeoutMs });
      await page.getByRole("button", { name: "All products" }).click();
      responseForCurrentView = await currentViewResponse;
      await search.waitFor({ state: "visible" });
    }
    const previousValue = await search.inputValue();
    const searchResponse = previousValue === args.searchTerm
      ? undefined
      : page.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.pathname === "/api/products"
          && url.searchParams.get("search") === (args.searchTerm || null);
      }, { timeout: config.navigationTimeoutMs });
    await search.fill(args.searchTerm);
    const apiResponse = searchResponse ? await searchResponse : responseForCurrentView;
    const expectedNames = apiResponse
      ? await productNamesFromResponse(apiResponse)
      : undefined;
    if (expectedNames) {
      await waitForRenderedProductNames(page, expectedNames);
    }
    await withRetry(
      () => page.getByRole("table").waitFor({ state: "visible" }),
      { retries: config.maxRetries },
    );
    const alerts = await page.getByRole("alert").allTextContents();
    if (alerts.length > 0) {
      throw new Error(`Product search failed: ${alerts.join("; ")}`);
    }
    const empty = await page.getByText("No products found.", { exact: true }).isVisible()
      .catch(() => false);
    const products = empty ? [] : await readProductRows(page);
    const screenshot = await captureScreenshot(page, {
      sessionId: args.sessionId,
      executionId: execution.executionId,
      label: "product-search",
    });
    const matches = empty || (
      products.length > 0
      && products.every((row) => row[0]?.toLowerCase().includes(args.searchTerm.trim().toLowerCase()))
    );
    return {
      status: matches ? "passed" : "failed",
      searchTerm: args.searchTerm,
      products,
      empty,
      assertions: [{ name: "results-match-search-term", status: matches ? "passed" : "failed" }],
      evidence: [screenshot],
    };
  });
}

export function validateProductDetailsTool(
  args: z.infer<z.ZodObject<typeof validateProductDetailsInput>>,
) {
  return tracked(
    "validate_product_details",
    args.sessionId,
    { productName: args.productName },
    async (execution) => {
      const session = getSession(args.sessionId);
      await session.page.getByRole("button", { name: `View details for ${args.productName}` }).click();
      const details = session.page.getByRole("region", { name: "Product details" });
      await details.waitFor({ state: "visible" });
      const observed = await details.locator("dl").evaluate((dl) => {
        const terms = Array.from(dl.querySelectorAll("dt"));
        const definitions = Array.from(dl.querySelectorAll("dd"));
        return Object.fromEntries(terms.map((term, index) => [
          (term.textContent ?? "").trim(),
          (definitions[index]?.textContent ?? "").trim(),
        ]));
      });
      const priceText = String(observed["Price (INR)"] ?? "").replace(/[^\d.]/g, "");
      const price = Number(priceText);
      const stockQuantity = Number(observed["Available stock"]);
      const assertions = [
        { name: "product-name", expected: args.productName, observed: observed.Name,
          status: assertionsMatch(observed.Name, args.productName) ? "passed" : "failed" },
        ...(args.expectedCategory === undefined ? [] : [{
          name: "category", expected: args.expectedCategory, observed: observed.Category,
          status: assertionsMatch(observed.Category, args.expectedCategory) ? "passed" : "failed",
        }]),
        ...(args.expectedPrice === undefined ? [] : [{
          name: "price", expected: args.expectedPrice, observed: price,
          status: assertionsMatch(price, args.expectedPrice) ? "passed" : "failed",
        }]),
        ...(args.expectedStockQuantity === undefined ? [] : [{
          name: "stock-quantity", expected: args.expectedStockQuantity, observed: stockQuantity,
          status: assertionsMatch(stockQuantity, args.expectedStockQuantity) ? "passed" : "failed",
        }]),
      ];
      const screenshot = await captureScreenshot(session.page, {
        sessionId: args.sessionId,
        executionId: execution.executionId,
        label: "product-details",
      });
      return {
        status: assertions.every((item) => item.status === "passed") ? "passed" : "failed",
        product: { ...observed, price, stockQuantity },
        assertions,
        evidence: [screenshot],
      };
    },
  );
}

export const validateInventoryInput = {
  sessionId: sessionIdSchema,
  productName: z.string().min(1).max(200),
  expectedStockQuantity: z.number().int().nonnegative().optional(),
};

export function validateInventoryTool(args: z.infer<z.ZodObject<typeof validateInventoryInput>>) {
  return tracked(
    "validate_inventory",
    args.sessionId,
    { productName: args.productName },
    async (execution) => {
      const session = getSession(args.sessionId);
      const row = session.page.getByRole("row").filter({
        has: session.page.getByRole("button", { name: `View details for ${args.productName}` }),
      });
      await row.waitFor({ state: "visible" });
      const cells = await row.getByRole("cell").allTextContents();
      const observedStock = Number(cells[3]?.trim());
      const matches = args.expectedStockQuantity === undefined
        || observedStock === args.expectedStockQuantity;
      const screenshot = await captureScreenshot(session.page, {
        sessionId: args.sessionId,
        executionId: execution.executionId,
        label: "inventory",
      });
      return {
        status: matches ? "passed" : "failed",
        productName: args.productName,
        availableStock: observedStock,
        expectedStock: args.expectedStockQuantity,
        assertions: [{ name: "stock-quantity", status: matches ? "passed" : "failed" }],
        evidence: [screenshot],
      };
    },
  );
}
