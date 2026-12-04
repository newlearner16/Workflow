const API_BASE_URL = "http://127.0.0.1:8000";

async function fetchJson(url, errorMessage, options) {
  const response = await fetch(url, options);
  if (!response.ok) {
    throw new Error(errorMessage);
  }
  return response.json();
}

export async function fetchProducts(searchTerm = "") {
  const query = searchTerm ? `?search=${encodeURIComponent(searchTerm)}` : "";
  return fetchJson(`${API_BASE_URL}/api/products${query}`, "Unable to load products");
}

export async function fetchProduct(productId) {
  return fetchJson(
    `${API_BASE_URL}/api/products/${productId}`,
    "Unable to load product details",
  );
}

export async function fetchLowStockProducts(threshold = 5) {
  return fetchJson(
    `${API_BASE_URL}/api/products/low-stock?threshold=${encodeURIComponent(threshold)}`,
    "Unable to load low-stock products",
  );
}

export async function updateProductStock(productId, stockQuantity) {
  return fetchJson(
    `${API_BASE_URL}/api/products/${productId}/stock`,
    "Unable to update stock",
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stock_quantity: stockQuantity }),
    },
  );
}
