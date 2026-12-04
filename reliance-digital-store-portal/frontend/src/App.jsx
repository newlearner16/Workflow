import { useEffect, useState } from "react";
import {
  fetchLowStockProducts,
  fetchProduct,
  fetchProducts,
  updateProductStock,
} from "./api.js";

const LOW_STOCK_THRESHOLD = 5;

export default function App() {
  const [products, setProducts] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [stockDrafts, setStockDrafts] = useState({});
  const [updatingProductId, setUpdatingProductId] = useState(null);
  const [view, setView] = useState("products");
  const [selectedProductId, setSelectedProductId] = useState(null);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [detailsError, setDetailsError] = useState("");
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);

  useEffect(() => {
    let isMounted = true;

    async function loadProducts() {
      try {
        setIsLoading(true);
        setErrorMessage("");
        const result =
          view === "low-stock"
            ? await fetchLowStockProducts(LOW_STOCK_THRESHOLD)
            : await fetchProducts(searchTerm);
        if (isMounted) {
          setProducts(result);
        }
      } catch (error) {
        if (isMounted) {
          setErrorMessage(error.message);
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    loadProducts();
    return () => {
      isMounted = false;
    };
  }, [searchTerm, view]);

  useEffect(() => {
    if (selectedProductId === null) {
      setSelectedProduct(null);
      setDetailsError("");
      return undefined;
    }

    let isMounted = true;

    async function loadProductDetails() {
      try {
        setIsLoadingDetails(true);
        setDetailsError("");
        const result = await fetchProduct(selectedProductId);
        if (isMounted) {
          setSelectedProduct(result);
        }
      } catch (error) {
        if (isMounted) {
          setDetailsError(error.message);
        }
      } finally {
        if (isMounted) {
          setIsLoadingDetails(false);
        }
      }
    }

    loadProductDetails();
    return () => {
      isMounted = false;
    };
  }, [selectedProductId]);

  function handleViewChange(nextView) {
    setView(nextView);
    setSelectedProductId(null);
    setErrorMessage("");
  }

  async function handleStockUpdate(productId) {
    const rawQuantity =
      stockDrafts[productId] ??
      String(products.find((product) => product.id === productId)?.stock_quantity ?? "");
    const stockQuantity = Number(rawQuantity);
    if (
      rawQuantity.trim() === "" ||
      !Number.isSafeInteger(stockQuantity) ||
      stockQuantity < 0
    ) {
      setErrorMessage("Stock quantity must be a non-negative integer");
      return;
    }

    try {
      setUpdatingProductId(productId);
      const updatedProduct = await updateProductStock(productId, stockQuantity);
      setProducts((current) =>
        current.filter(
          (product) =>
            product.id !== updatedProduct.id ||
            view !== "low-stock" ||
            updatedProduct.stock_quantity <= LOW_STOCK_THRESHOLD,
        ).map((product) =>
          product.id === updatedProduct.id ? updatedProduct : product,
        ),
      );
      setSelectedProduct((current) =>
        current?.id === updatedProduct.id ? updatedProduct : current,
      );
      setErrorMessage("");
    } catch (error) {
      setErrorMessage(error.message);
    } finally {
      setUpdatingProductId(null);
    }
  }

  return (
    <main
      style={{
        fontFamily: "Arial, sans-serif",
        margin: "2rem auto",
        maxWidth: 900,
        padding: "0 1rem",
      }}
    >
      <h1>Reliance Digital – Store Operations</h1>
      <p>Product catalogue and inventory overview</p>

      <nav aria-label="Product views" style={{ marginBottom: "1.5rem" }}>
        <button
          type="button"
          aria-pressed={view === "products"}
          onClick={() => handleViewChange("products")}
        >
          All products
        </button>
        <button
          type="button"
          aria-pressed={view === "low-stock"}
          onClick={() => handleViewChange("low-stock")}
          style={{ marginLeft: "0.5rem" }}
        >
          Low stock (≤{LOW_STOCK_THRESHOLD})
        </button>
      </nav>

      {view === "products" && (
        <>
          <label htmlFor="product-search">Search products</label>
          <input
            id="product-search"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Search by product name"
            style={{
              display: "block",
              margin: "0.5rem 0 1.5rem",
              padding: "0.6rem",
              width: "min(100%, 360px)",
            }}
          />
        </>
      )}

      {errorMessage && <p role="alert">{errorMessage}</p>}
      {isLoading && <p>Loading products...</p>}

      {selectedProductId !== null && (
        <section aria-labelledby="product-details-heading">
          <h2 id="product-details-heading">Product details</h2>
          {isLoadingDetails && <p>Loading product details...</p>}
          {detailsError && <p role="alert">{detailsError}</p>}
          {selectedProduct && (
            <dl>
              <dt>Name</dt>
              <dd>{selectedProduct.name}</dd>
              <dt>Category</dt>
              <dd>{selectedProduct.category}</dd>
              <dt>Price (INR)</dt>
              <dd>{selectedProduct.price.toLocaleString("en-IN")}</dd>
              <dt>Available stock</dt>
              <dd>{selectedProduct.stock_quantity}</dd>
            </dl>
          )}
          <button type="button" onClick={() => setSelectedProductId(null)}>
            Close details
          </button>
        </section>
      )}

      {!isLoading && (
        <table
          cellPadding="10"
          style={{ borderCollapse: "collapse", width: "100%" }}
        >
          <thead>
            <tr>
              <th align="left">Product</th>
              <th align="left">Category</th>
              <th align="right">Price (INR)</th>
              <th align="right">Available stock</th>
              {view === "products" && <th align="left">Update stock</th>}
            </tr>
          </thead>
          <tbody>
            {products.map((product) => (
              <tr key={product.id} style={{ borderTop: "1px solid #ddd" }}>
                <td>
                  <button
                    type="button"
                    aria-label={`View details for ${product.name}`}
                    onClick={() => setSelectedProductId(product.id)}
                  >
                    {product.name}
                  </button>
                </td>
                <td>{product.category}</td>
                <td align="right">{product.price.toLocaleString("en-IN")}</td>
                <td align="right">{product.stock_quantity}</td>
                {view === "products" && (
                  <td>
                    <input
                      aria-label={`Stock quantity for ${product.name}`}
                      type="number"
                      min="0"
                      step="1"
                      value={
                        stockDrafts[product.id] ?? product.stock_quantity
                      }
                      onChange={(event) =>
                        setStockDrafts((current) => ({
                          ...current,
                          [product.id]: event.target.value,
                        }))
                      }
                      style={{ width: 80, marginRight: "0.5rem" }}
                    />
                    <button
                      type="button"
                      disabled={updatingProductId === product.id}
                      onClick={() => handleStockUpdate(product.id)}
                    >
                      {updatingProductId === product.id ? "Updating..." : "Update"}
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {!isLoading && !errorMessage && products.length === 0 && (
        <p>
          {view === "low-stock"
            ? "No low-stock products found."
            : "No products found."}
        </p>
      )}
    </main>
  );
}
