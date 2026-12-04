# Copilot instructions for the Reliance Digital Store Operations Portal

## Repository shape

This is a two-process application rooted at `reliance-digital-store-portal/`.

- `backend/` is a Python 3.11+ FastAPI service.
- `frontend/` is a React 18 application built with Vite.
- The backend is the source of product data and exposes JSON endpoints; the frontend is a browser client that calls it over HTTP.

Run backend and frontend commands from their respective directories unless a command explicitly says otherwise.

## Build, test, and lint

### Backend setup and run

```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload
```

- API: `http://127.0.0.1:8000`
- Interactive API documentation: `http://127.0.0.1:8000/docs`

### Backend tests

The test suite uses pytest and FastAPI's `TestClient`.

```powershell
cd backend
python -m pytest
```

Run one test module:

```powershell
cd backend
python -m pytest tests/test_products.py
```

Run one test by name:

```powershell
cd backend
python -m pytest tests/test_products.py::test_search_products
```

### Frontend setup, run, and build

```powershell
cd frontend
npm install
npm run dev
npm run build
```

- `npm run dev` starts the Vite development server, normally at `http://localhost:5173`.
- `npm run build` performs a production build.
- `npm run preview` serves the production build locally.

The frontend package has a Node test script (`npm test`) and no lint script configured.

## Testing workflow

Before starting a testing task, identify the applicable backend, frontend, and integration behavior. Keep test coverage aligned with the existing pytest and Node test suites.

- Track every test case with exactly one status: **Passed**, **Failed**, **Pending**, or **Blocked**. Do not mark a test Passed unless it has been executed and all assertions succeeded.
- Generate both **positive test cases** for valid behavior and **negative test cases** for invalid, missing, boundary, or error behavior.
- Cover relevant API status codes and response JSON in backend tests, and relevant request URLs, methods, payloads, and error handling in frontend API tests.
- Preserve test isolation. Restore mutated product state after backend tests and restore mocked globals after frontend tests.
- Investigate every Failed test: identify the root cause, document the finding, and change the smallest responsible implementation or test code.
- After a fix, rerun the failed test first. Retest it until it passes, then rerun its containing test module or suite.
- Perform regression testing before completion:
  - Backend: `cd backend && python -m pytest`
  - Frontend: `cd frontend && npm test`
  - Frontend build, when UI or frontend code changed: `cd frontend && npm run build`
- If a test cannot be executed because it is inconclusive or not yet attempted, leave it as **Pending** and state the reason. Use **Blocked** when an external prerequisite prevents execution. Never silently convert Pending, Blocked, or Failed into Passed.
- Finish with a final testing summary containing:
  - test scope and commands run;
  - counts or individual results grouped as Passed, Failed, Pending, and Blocked;
  - root causes and fixes for Failed tests;
  - retest and regression results;
  - remaining risks or blockers.

## Architecture

### Backend request flow

- `backend/app/main.py` creates the FastAPI app, configures CORS, and defines HTTP routes.
- Route functions in `main.py` translate HTTP parameters and status codes. Keep reusable product lookup/filtering behavior in `app/services/product_service.py`.
- `backend/app/models.py` defines Pydantic API models. FastAPI uses `Product` as a response model for product routes.
- `backend/app/services/product_service.py` owns the in-memory `_PRODUCTS` collection. There is no database or persistence layer in the current implementation.
- Product listing filters out inactive products. `get_product` currently resolves by ID across `_PRODUCTS`, while `list_low_stock_products` includes active products whose stock is at or below the supplied threshold.

API routes:

- `GET /health`
- `GET /api/products`
- `GET /api/products/low-stock`
- `GET /api/products/{product_id}`

The low-stock route is declared before the dynamic product-ID route. Preserve static-route-before-parameter-route ordering when adding similarly named routes.

The frontend is permitted by CORS only for `http://localhost:5173` in the current configuration.

### Frontend request flow

- `frontend/src/main.jsx` mounts `App` into `#root`.
- `frontend/src/App.jsx` owns the page state: product results, search text, loading state, and request errors.
- `frontend/src/api.js` centralizes HTTP calls. `fetchProducts` sends a URL-encoded `search` query parameter to the FastAPI service and throws a generic user-facing error for unsuccessful responses.
- The API base URL is currently hard-coded to `http://127.0.0.1:8000`.
- Product searches retrigger loading from `App`'s `searchTerm` effect. The effect guard prevents state updates after the component is unmounted.

## Key conventions

- Preserve the `/api/products` URL family and snake_case JSON field names such as `stock_quantity`; Pydantic response models expose these names directly to the React client.
- Keep FastAPI route definitions in `main.py`, Pydantic schemas in `models.py`, and product-domain operations in `product_service.py`.
- Use Pydantic field constraints for data invariants: product prices must be greater than zero and stock quantities must be non-negative.
- Search behavior is case-insensitive and trims the search term. Maintain that behavior for product-name filtering.
- The low-stock threshold is an integer with a minimum of `0` at the API boundary and defaults to `5` in the route and service.
- Add or update FastAPI coverage in `backend/tests/test_products.py` using `TestClient`; assert status codes and response JSON, including route-specific edge cases.
- Use React functional components and hooks. Search state changes should continue to flow through `App` into `fetchProducts` rather than bypassing `api.js`.
- Use encoded query parameters in frontend API calls and surface failed requests through the existing `role="alert"` error state.
- Frontend styling is currently colocated in JSX as inline styles; do not introduce a styling framework for a localized change.

## Copilot agent behavior and organizational coding standards

- Treat the user's requested scope and acceptance criteria as authoritative. Inspect relevant implementation, tests, configuration, and documentation before proposing or making code changes.
- Make precise, minimal changes that solve the root cause. Preserve public APIs, routes, JSON shapes, user-visible behavior, and established patterns unless the request explicitly authorizes a change.
- Keep backend routes, domain services, Pydantic models, frontend components, and API helpers in their established layers. Update directly related documentation and call sites with behavior changes.
- Prefer clear, typed, testable implementations. Validate external and user inputs; surface errors explicitly. Avoid broad exception catches, silent fallbacks, secrets in source, and unrelated refactoring.
- Use the existing package managers, tests, and project tooling. Do not add a framework or dependency unless it is needed for the requested change.
- If requirements conflict, a necessary prerequisite is missing, or an external tool is unavailable, state the conflict or blocker rather than silently changing scope or claiming success.
- Do not create or modify agents, skills, or other instruction files unless the user specifically requests them.

## UI automation and Playwright MCP requirements

The repository's Playwright MCP server is the sole supported browser automation and UI validation interface.

- All UI testing, portal navigation, browser interaction, visual validation, and screenshot capture MUST use the configured `reliance-store-playwright` MCP tools.
- Prefer the MCP tools over custom browser automation. Do not write or run Playwright scripts, browser-driving code, Selenium/Cypress automation, or use direct browser-control tools for portal UI work.
- Use backend `TestClient` tests and frontend Node API-helper tests for non-UI behavior; this restriction applies to browser/UI validation and does not replace those test suites.
- Never switch to a different automation route when the MCP server is unavailable or a tool fails. Report the UI validation as Blocked with the exact prerequisite or tool error, and continue only with independent non-UI checks that remain in scope.
- Use only the configured portal through the MCP server. Keep validations read-only; do not submit stock updates or otherwise mutate inventory unless the user explicitly requests a safe, isolated data change.
- The MCP low-stock UI is configured to threshold `5`. Do not claim a custom threshold was validated through the UI. Use backend/API tests for custom threshold behavior.

### MCP tool workflow

For coordinated multi-scenario runs, invoke the workspace-level `store-operations-validation` Skill at `.github/skills/store-operations-validation/SKILL.md` first. This file remains authoritative for portal-specific standards and behavior.

1. Call `open_application` to launch the portal. It accepts optional `waitFor` (`domcontentloaded`, `load`, or `networkidle`) and returns a `sessionId`.
2. Pass that `sessionId` to every browser-scoped MCP tool:
   - `search_product`: `{ sessionId, searchTerm }`; `searchTerm` is required and at most 200 characters.
   - `validate_product_details`: `{ sessionId, productName, expectedCategory?, expectedPrice?, expectedStockQuantity? }`.
   - `validate_inventory`: `{ sessionId, productName, expectedStockQuantity? }`.
   - `validate_low_stock_products`: `{ sessionId, threshold? }`; the UI supports only `5`.
   - `take_screenshot`: `{ sessionId, label? }`.
   - `capture_logs`: `{ sessionId?, limit? }`; limit is 1–200 and defaults to 50.
   - `generate_execution_report`: `{ sessionId? }`.
   - `close_application`: `{ sessionId }`.
3. Use the tool result's structured `status`, assertions, observed values, and errors as evidence. Do not infer success from a tool call merely completing; require a passing result and required assertions.
4. After **every validation run**, including partially failed or blocked runs, invoke `generate_execution_report` for its session before closing it. The report is required for every UI validation run, not only release or end-to-end runs.
5. After report generation, call `close_application` for the session. If the session is already unavailable, report the cleanup issue and include it in the final outcome.

### UI validation coverage

Choose scenarios applicable to the change and use MCP tool outputs to validate the rendered portal behavior:

- **Product Search:** matching products, case-insensitive and trimmed queries where relevant, no-match results, and empty/whitespace input.
- **Product Details:** open a visible product and verify its displayed name, category, price, and stock; supply expected values when known.
- **Inventory Availability:** verify the visible stock quantity for the selected product and compare with an expected quantity when provided.
- **Low Stock Products:** validate the low-stock view and confirm every returned product is at or below threshold `5`; an empty result is valid only when the UI explicitly reports no low-stock products.
- For an end-to-end change, validate the connected search → details → inventory → low-stock journey where applicable. Do not report a scenario as covered if the corresponding MCP tool did not run successfully.

## Testing standards

- Identify positive, negative, boundary, error, and regression cases from the acceptance criteria. Keep tests focused on observable requirements rather than implementation details.
- Use pytest and FastAPI `TestClient` for backend behavior; use the existing Node test runner for frontend API-helper behavior; use the Playwright MCP server exclusively for portal UI behavior.
- Run the narrowest applicable tests first. After a fix, rerun the failing test, its containing module, and relevant regression checks. Run the frontend build whenever frontend code or UI behavior changes.
- Track each test/validation result accurately as Passed, Failed, Pending, or Blocked. Never report a test as Passed without execution evidence. Explain any unrun checks and blockers.
- Preserve test isolation, restore mutated backend fixture state and mocked frontend globals, and avoid using shared in-memory inventory as persistent test data.
- For every MCP validation run, save the `generate_execution_report` result and retain its report path and associated screenshot/log evidence in the final handoff.

## Defect reporting standards

For each defect found during implementation or validation, report:

- The affected feature and a concise, reproducible scenario.
- Expected behavior and actual behavior, including the MCP tool, test name, or command that observed it.
- The result status and relevant structured assertion/error details; distinguish product defects from environment, dependency, and configuration blockers.
- Impact/severity in terms of user or operational effect, without overstating certainty.
- Root cause when verified; otherwise label it as unconfirmed.
- The responsible implementation area or owner and a concrete next action.
- Retest evidence after a correction. Keep unresolved failures and blockers visible; do not silently suppress or reinterpret them as passed.

## Evidence, logs, retries, and recovery

- Each UI validation run MUST end with `generate_execution_report`, whether checks pass, fail, or become blocked. Do not close the session before requesting its report.
- Include report paths, screenshot references, relevant MCP execution IDs, and assertion outcomes in the final testing summary. Use `take_screenshot` when a checkpoint needs explicit visual evidence; validation tools also return screenshot evidence.
- When a tool fails, capture relevant `capture_logs` output for the session and retain any failure screenshot/evidence available from the tool. Do not replace structured evidence with an unsupported textual success claim.
- Retry only transient navigation, loading, or tool-availability failures, and keep retries bounded. Do not retry failed assertions as a way to make them pass, and never replay a state-changing operation automatically.
- After a transient failure, inspect the tool result and logs, retry the same read-only MCP validation once the cause is understood, and record both the failure and successful retest in the report. If the same issue persists, stop retrying and report it as Failed or Blocked as appropriate.
- If the server, browser, portal, or backend is unavailable, preserve the exact error, mark impacted UI scenarios Blocked, generate a report for the session if one exists, and close the session if possible. Do not substitute direct browser automation.
- At completion, provide a concise testing summary with scope, exact checks/commands, per-scenario status, defects and blockers, retest/regression evidence, report path, and remaining risks.
