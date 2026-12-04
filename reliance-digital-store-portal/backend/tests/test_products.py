import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services.product_service import _PRODUCTS

client = TestClient(app)


@pytest.fixture(autouse=True)
def restore_products():
    original_state = {
        product.id: (product.stock_quantity, product.active)
        for product in _PRODUCTS
    }
    yield
    for product in _PRODUCTS:
        product.stock_quantity, product.active = original_state[product.id]


def test_health_check():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_list_products():
    response = client.get("/api/products")
    assert response.status_code == 200
    assert len(response.json()) == 4


def test_list_products_is_consistent_across_requests():
    first_response = client.get("/api/products")
    second_response = client.get("/api/products")

    assert first_response.status_code == 200
    assert second_response.status_code == 200
    assert second_response.json() == first_response.json()


def test_list_products_returns_product_fields_and_excludes_inactive_products():
    _PRODUCTS[2].active = False

    response = client.get("/api/products")

    assert response.status_code == 200
    products = response.json()
    assert {product["id"] for product in products} == {101, 102, 104}
    assert {
        "id",
        "name",
        "category",
        "price",
        "stock_quantity",
        "active",
    }.issubset(products[0])


def test_search_products():
    response = client.get("/api/products?search=headphones")
    assert response.status_code == 200
    assert len(response.json()) == 1
    assert response.json()[0]["id"] == 102


@pytest.mark.parametrize(
    ("search", "expected_ids"),
    [
        ("  WiReLeSs  ", {102}),
        ("not-a-product", set()),
        ("", {101, 102, 103, 104}),
        ("   ", {101, 102, 103, 104}),
    ],
)
def test_search_products_handles_case_whitespace_and_no_matches(search, expected_ids):
    response = client.get("/api/products", params={"search": search})

    assert response.status_code == 200
    assert {product["id"] for product in response.json()} == expected_ids


def test_get_product_by_id():
    response = client.get("/api/products/101")

    assert response.status_code == 200
    assert response.json()["id"] == 101
    assert response.json()["name"] == "4K Smart Television"


def test_product_not_found():
    response = client.get("/api/products/999")
    assert response.status_code == 404


def test_product_id_must_be_an_integer():
    response = client.get("/api/products/not-an-id")

    assert response.status_code == 422


def test_negative_product_id_is_not_found():
    response = client.get("/api/products/-1")

    assert response.status_code == 404


def test_low_stock_products():
    response = client.get("/api/products/low-stock?threshold=5")
    assert response.status_code == 200
    assert {item["id"] for item in response.json()} == {102, 103}


def test_low_stock_products_uses_default_threshold():
    response = client.get("/api/products/low-stock")

    assert response.status_code == 200
    assert {item["id"] for item in response.json()} == {102, 103}


def test_low_stock_products_with_zero_threshold_returns_only_zero_stock():
    response = client.get("/api/products/low-stock", params={"threshold": 0})

    assert response.status_code == 200
    assert {item["id"] for item in response.json()} == {103}


def test_low_stock_threshold_boundary_is_inclusive():
    _PRODUCTS[0].stock_quantity = 5

    at_boundary = client.get("/api/products/low-stock", params={"threshold": 5})
    below_boundary = client.get("/api/products/low-stock", params={"threshold": 4})

    assert 101 in {product["id"] for product in at_boundary.json()}
    assert 101 not in {product["id"] for product in below_boundary.json()}


def test_low_stock_products_excludes_inactive_products():
    _PRODUCTS[1].active = False

    response = client.get("/api/products/low-stock")

    assert response.status_code == 200
    assert {item["id"] for item in response.json()} == {103}


@pytest.mark.parametrize("threshold", [-1, "not-an-integer", 1.5])
def test_low_stock_rejects_invalid_threshold(threshold):
    response = client.get(
        "/api/products/low-stock",
        params={"threshold": threshold},
    )

    assert response.status_code == 422


def test_successful_stock_update():
    response = client.patch(
        "/api/products/102/stock",
        json={"stock_quantity": 8},
    )
    assert response.status_code == 200
    assert response.json()["id"] == 102
    assert response.json()["stock_quantity"] == 8

    updated = client.get("/api/products/102")
    assert updated.status_code == 200
    assert updated.json()["stock_quantity"] == 8


def test_stock_update_product_not_found():
    response = client.patch(
        "/api/products/999/stock",
        json={"stock_quantity": 5},
    )
    assert response.status_code == 404
    assert response.json() == {"detail": "Product not found"}


@pytest.mark.parametrize("invalid_quantity", ["high", None, 3.5])
def test_stock_update_rejects_invalid_quantity(invalid_quantity):
    response = client.patch(
        "/api/products/102/stock",
        json={"stock_quantity": invalid_quantity},
    )
    assert response.status_code == 422


def test_stock_update_rejects_negative_quantity():
    response = client.patch(
        "/api/products/102/stock",
        json={"stock_quantity": -1},
    )
    assert response.status_code == 422


def test_stock_update_rejects_missing_quantity():
    response = client.patch(
        "/api/products/102/stock",
        json={},
    )

    assert response.status_code == 422


def test_stock_update_is_reflected_by_listing_search_and_low_stock():
    update = client.patch(
        "/api/products/102/stock",
        json={"stock_quantity": 6},
    )
    assert update.status_code == 200
    assert update.json()["stock_quantity"] == 6

    listing = client.get("/api/products")
    listed_product = next(
        product for product in listing.json() if product["id"] == 102
    )
    assert listed_product["stock_quantity"] == 6

    search = client.get("/api/products?search=headphones")
    assert search.status_code == 200
    assert search.json()[0]["stock_quantity"] == 6

    low_stock = client.get("/api/products/low-stock?threshold=5")
    low_stock_ids = {product["id"] for product in low_stock.json()}
    assert 102 not in low_stock_ids
