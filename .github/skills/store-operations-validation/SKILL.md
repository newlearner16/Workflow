---
name: store-operations-validation
description: Validate Reliance Digital Store Operations Portal product search, product details, inventory availability, and low-stock UI using the workspace-registered Playwright MCP server; collect screenshots and logs and generate an execution report.
---

# Store Operations Validation Skill

Use this skill when asked to validate or regression-test the Store Operations Portal UI. Invoke the repository's configured `reliance-store-playwright` MCP tools for every browser action and UI observation.

## Non-negotiable browser boundary

- Never write or run Playwright code, browser scripts, Selenium/Cypress automation, or direct browser-control tools for this skill.
- Do not navigate to, inspect, click, type into, or capture screenshots from the portal except through the Playwright MCP tools listed below.
- Do not substitute another browser or automation path if the MCP server is unavailable. Report the affected validation as **Blocked**, include the exact tool/configuration error, and do not claim that it passed.
- This skill performs read-only validation. Do not update stock or otherwise mutate product data.
- The portal UI supports only its configured low-stock threshold of `5`. A different threshold is unsupported in UI validation; report it as unsupported/Blocked rather than claiming the requested threshold passed.

## Responsibilities

Run the requested applicable scenarios:

1. **Product search** — verify results for the supplied search term. Where requested and appropriate, exercise matching, case-insensitive, trimmed, no-match, empty, or whitespace input.
2. **Product details** — open a visible product and compare its displayed name, category, price, and stock against supplied expected values when available.
3. **Inventory availability** — check the visible stock quantity for a named product and compare it with an expected quantity when provided.
4. **Low-stock products** — inspect the UI low-stock list and verify all returned quantities are at or below `5`.
5. **Evidence and reporting** — retain screenshot references, gather logs when useful, and generate an execution report after every validation run.

When a request asks for a full or end-to-end validation, run all applicable scenarios and connect them into a user journey when the product/UI permits. Do not claim a scenario was covered unless its MCP tool was actually called and its result inspected.

## MCP tools

Use these tools from the configured Playwright MCP server. The server maintains browser state in a session; use the `sessionId` returned by `open_application` for every session-scoped call.

| MCP tool | Inputs | Use |
|---|---|---|
| `open_application` | Optional `waitFor`: `domcontentloaded`, `load`, or `networkidle` | Start Chromium, open the configured portal, and obtain a `sessionId`. |
| `search_product` | Required `sessionId`, `searchTerm` (maximum 200 characters) | Search through the portal UI and return displayed products, assertions, and evidence. |
| `validate_product_details` | Required `sessionId`, `productName`; optional `expectedCategory`, `expectedPrice`, `expectedStockQuantity` | Open product details in the UI and compare observed fields with expectations supplied or verified for the test. |
| `validate_inventory` | Required `sessionId`, `productName`; optional `expectedStockQuantity` | Read the visible product stock quantity and compare with the optional expectation. |
| `validate_low_stock_products` | Required `sessionId`; optional non-negative integer `threshold` (UI supports only `5`) | Open the low-stock view and check all listed quantities. |
| `take_screenshot` | Required `sessionId`; optional `label` (maximum 100 characters) | Explicitly capture a screenshot at a useful validation checkpoint. Scenario tools also return screenshot evidence. |
| `capture_logs` | Optional `sessionId`, `limit` (1–200; defaults to 50) | Retrieve structured logs, especially after failures or unexpected results. |
| `generate_execution_report` | Optional `sessionId` | Write a structured JSON report with execution outcomes and evidence references. |
| `close_application` | Required `sessionId` | Close the browser context and release its resources. |

## Validation procedure

1. Identify the requested features, product names, expected values, edge cases, and whether the user wants a focused check or a full validation.
2. Start the portal session with `open_application`. Record its `sessionId`. If startup fails, record the exact error as a blocker; do not switch to direct browser automation.
3. Invoke the appropriate scenario tools using that session:
   - Search: `search_product`.
   - Details: `validate_product_details`.
   - Availability: `validate_inventory`.
   - Low stock: `validate_low_stock_products` with threshold `5` or omit the threshold.
4. Inspect the returned structured result. Use `status`, assertions, observed values, `empty`, and errors as applicable. A completed tool call is not itself proof of a passing result.
5. For a required visual checkpoint, call `take_screenshot`. Preserve screenshot paths returned by scenario tools as evidence too.
6. On any failure or unexpected behavior, call `capture_logs` for the session. Preserve the tool error, failed assertion, execution ID, and any available failure screenshot. Do not hide a failure by rerunning until it passes.
7. **Always call `generate_execution_report` after every validation run**, including partial, failed, or blocked runs. Do this before closing the session. Use the current `sessionId` when available. If application startup failed before a session existed, attempt a report without a session and report any inability to generate it.
8. Call `close_application` after report generation whenever a session exists. If closure fails because the session is already unavailable, record that cleanup issue in the handoff.
9. Summarize scenario status, assertions, observed values, blockers, report path, and screenshot/log references. Never imply success for unexecuted or blocked scenarios.

## Expected outputs

Return a concise structured test summary. Use this table or an equivalent JSON result:

| Scenario | Status | Assertions and observed result | Evidence |
|---|---|---|---|
| Product search | Passed / Failed / Blocked | Search term, visible products or confirmed empty state, assertion outcomes | Screenshot path and execution ID |
| Product details | Passed / Failed / Blocked | Observed product fields and any expected-value comparisons | Screenshot path and execution ID |
| Inventory availability | Passed / Failed / Blocked | Observed quantity and expected quantity, if supplied | Screenshot path and execution ID |
| Low-stock products | Passed / Failed / Blocked | Threshold 5 and returned product quantities, or confirmed empty state | Screenshot path and execution ID |

Also provide:

- The session ID, if one was created.
- The execution report path returned by `generate_execution_report`.
- Relevant screenshot paths and log details.
- Any assertion failure, tool error, unsupported request, or environment prerequisite.

Use **Passed** only when the scenario tool returns a passing structured status and all required assertions pass. Use **Failed** for executed behavior or assertions that do not meet expectations. Use **Blocked** when a required service/tool/environment is unavailable or the requested UI behavior is unsupported. Do not mark unrun checks as passed.

## Error handling and retry policy

- Treat MCP tool errors, portal/API alerts, browser startup failures, missing product rows, and timeouts as explicit results. Preserve the exact error and do not return a success-shaped fallback.
- If an error appears transient (for example, initial navigation or loading timeout), inspect the result and session logs, then retry the same **read-only** check at most once after the cause is understood.
- Do not retry failed assertions as a way to make them pass. If a single retry succeeds, report both the initial failure and retest outcome.
- Never replay a state-changing operation. This skill should not issue any stock update.
- For an unavailable server, do not use direct Playwright, a browser-control tool, or a handwritten script as a workaround. Mark affected scenarios Blocked and generate the report if possible.

## Evidence handling

- Preserve the report path, screenshot paths, execution IDs, status, and assertion results in the final response.
- Capture relevant session logs on failures using `capture_logs`; keep logs scoped to the session when possible.
- Use `take_screenshot` for explicit checkpoints when the request needs visual evidence. Scenario-tool screenshots and automatic failure screenshots should also be retained.
- Do not alter evidence or claim a screenshot/log/report exists unless its MCP result provides the reference.
- Avoid copying irrelevant or sensitive page data into the final response; summarize only evidence relevant to the requested validation.

## Invocation examples

Users can request this skill in natural language, for example:

- “Use the Store Operations Validation Skill to search for `Wireless Headphones`.”
- “Validate product details for `Wireless Headphones`: category Audio, price 2499, stock 4.”
- “Check inventory availability for `Android Smartphone` and expect 25 units.”
- “Validate the low-stock products in the portal and include screenshots and an execution report.”
- “Run the full Store Operations UI validation for product search, details, inventory, and low stock.”
- “Try low-stock threshold 3 in the UI.”  
  Report that the UI only supports threshold 5; do not claim that threshold 3 was validated. Recommend separate backend/API coverage if the requested behavior needs verification.
