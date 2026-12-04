import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  fetchLowStockProducts,
  fetchProduct,
  fetchProducts,
  updateProductStock,
} from "../src/api.js";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

test("fetchProducts encodes search terms and returns the response body", async () => {
  const products = [{ id: 102, name: "Wireless Headphones" }];
  let requestedUrl;
  globalThis.fetch = async (url) => {
    requestedUrl = url;
    return { ok: true, json: async () => products };
  };

  const result = await fetchProducts("wireless & headphones");

  assert.equal(
    requestedUrl,
    "http://127.0.0.1:8000/api/products?search=wireless%20%26%20headphones",
  );
  assert.deepEqual(result, products);
});

test("fetchProducts omits the query string when search is empty", async () => {
  let requestedUrl;
  globalThis.fetch = async (url) => {
    requestedUrl = url;
    return { ok: true, json: async () => [] };
  };

  await fetchProducts();

  assert.equal(requestedUrl, "http://127.0.0.1:8000/api/products");
});

test("fetchProduct requests the selected product details", async () => {
  let requestedUrl;
  globalThis.fetch = async (url) => {
    requestedUrl = url;
    return { ok: true, json: async () => ({ id: 101 }) };
  };

  const result = await fetchProduct(101);

  assert.equal(requestedUrl, "http://127.0.0.1:8000/api/products/101");
  assert.deepEqual(result, { id: 101 });
});

test("fetchLowStockProducts requests the default threshold", async () => {
  let requestedUrl;
  globalThis.fetch = async (url) => {
    requestedUrl = url;
    return { ok: true, json: async () => [] };
  };

  await fetchLowStockProducts();

  assert.equal(
    requestedUrl,
    "http://127.0.0.1:8000/api/products/low-stock?threshold=5",
  );
});

test("fetchLowStockProducts encodes a custom threshold", async () => {
  let requestedUrl;
  globalThis.fetch = async (url) => {
    requestedUrl = url;
    return { ok: true, json: async () => [] };
  };

  await fetchLowStockProducts(0);

  assert.equal(
    requestedUrl,
    "http://127.0.0.1:8000/api/products/low-stock?threshold=0",
  );
});

test("updateProductStock sends the stock quantity as JSON", async () => {
  let requestedUrl;
  let requestOptions;
  globalThis.fetch = async (url, options) => {
    requestedUrl = url;
    requestOptions = options;
    return { ok: true, json: async () => ({ id: 102, stock_quantity: 8 }) };
  };

  const result = await updateProductStock(102, 8);

  assert.equal(
    requestedUrl,
    "http://127.0.0.1:8000/api/products/102/stock",
  );
  assert.equal(requestOptions.method, "PATCH");
  assert.equal(requestOptions.headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(requestOptions.body), { stock_quantity: 8 });
  assert.deepEqual(result, { id: 102, stock_quantity: 8 });
});

test("API helpers surface errors for unsuccessful responses", async (context) => {
  const cases = [
    [() => fetchProducts(), "Unable to load products"],
    [() => fetchProduct(999), "Unable to load product details"],
    [() => fetchLowStockProducts(), "Unable to load low-stock products"],
    [() => updateProductStock(102, 8), "Unable to update stock"],
  ];

  for (const [request, expectedMessage] of cases) {
    await context.test(expectedMessage, async () => {
      globalThis.fetch = async () => ({ ok: false });

      await assert.rejects(request, { message: expectedMessage });
    });
  }
});
