---
name: test-workflow
description: Identify test scenarios, create positive and negative automated tests, execute and track test status, investigate failures, retest fixes, run regression tests, and produce a final testing report.
---

# Test Workflow

Use this skill for testing, test automation, failure investigation, retesting, and test reporting.

## 1. Identify test scenarios

Before creating or running tests:

- Read the relevant implementation and existing tests.
- Identify the applicable backend, frontend, integration, and build behavior.
- Group scenarios as:
  - positive or valid behavior;
  - negative or invalid behavior;
  - boundary and edge cases;
  - error and recovery behavior;
  - regression-sensitive behavior.
- Identify observable expectations such as status codes, response data, DOM behavior, network calls, state changes, and error messages.
- Use the existing test framework and repository conventions:
  - backend: pytest and FastAPI `TestClient`;
  - frontend: Node test runner and API mocks;
  - UI verification: appropriate build or browser test tooling when available.

Do not create tests that only restate implementation details. Each test should verify a measurable requirement or expected behavior.

## 2. Generate automated tests

- Add focused tests to existing test modules rather than creating a new test framework.
- Generate both positive and negative cases.
- Cover invalid values, missing values, boundaries, no-match results, not-found resources, unsuccessful responses, and state changes.
- Keep tests isolated:
  - restore backend fixture state after mutations;
  - restore frontend globals and mocks after each test;
  - avoid shared state or order dependence.
- Preserve existing response shapes and public API conventions.
- Include route-specific edge cases and assert status codes plus response bodies.
- For frontend API helpers, assert URL encoding, HTTP methods, headers, JSON payloads, and generic error handling.
- Add only enough tests to cover the identified scenarios and replace no existing behavior coverage without justification.

## 3. Track test execution

Track every test or test scenario with exactly one status:

- **Passed**: executed successfully with every assertion passing.
- **Failed**: executed but one or more assertions or checks did not pass.
- **Pending**: not executed or inconclusive because of an environment, dependency, missing capability, or blocker.

Never mark Pending or Failed as Passed without rerunning evidence.

For progress reporting, maintain a concise table or list with test name, status, and relevant result or blocker.

## 4. Execute tests

Run the smallest relevant test command first:

```powershell
cd backend
python -m pytest tests/test_products.py
python -m pytest tests/test_products.py::test_name
```

```powershell
cd frontend
npm test
npm run build
```

Record exact commands, exit status, and failures. If setup dependencies are missing, install them only after a manifest or dependency failure requires restoration.

## 5. Investigate failures

For every Failed test:

1. Identify the failing assertion or command.
2. Read the relevant implementation and test data.
3. Determine whether the defect is in implementation, test expectation, fixture setup, environment, or dependency.
4. Record the root cause and affected behavior.
5. Make the smallest complete fix in the responsible implementation or test code.
6. Do not hide the failure with broad exception handling or a success-shaped fallback.

## 6. Retest fixes

After a fix:

- Rerun the failed test directly.
- Rerun the containing test module or suite.
- If the failure affects adjacent behavior, rerun the relevant integration and regression coverage.
- Update the status from Failed to Passed only after successful execution.
- Keep Failed if the fix is incomplete or the retest is inconclusive.

## 7. Perform regression testing

Before completion, run the broadest relevant verification:

- Backend:

  ```powershell
  cd backend
  python -m pytest
  ```

- Frontend:

  ```powershell
  cd frontend
  npm test
  npm run build
  ```

Run the frontend build when frontend source or UI behavior changed. Do not claim regression success if a relevant suite or build could not run.

## 8. Produce a final testing report

Finish with a concise report containing:

1. **Scope**: components and scenarios tested.
2. **Commands**: exact test and build commands run.
3. **Execution status**:
   - Passed count and tests;
   - Failed count, root causes, and fixes;
   - Pending count and explicit blockers.
4. **Retest results**: direct failed-test reruns and containing-suite results.
5. **Regression results**: full-suite and build outcomes.
6. **Risks**: untested behavior, known limitations, and remaining defects.

Use this structure:

```markdown
# Testing Summary

## Scope
- ...

## Test Execution
| Test or scenario | Status | Result |
|---|---|---|
| ... | Passed | ... |

## Failed Tests and Fixes
- **Test name**: root cause and fix.

## Retest Results
- ...

## Regression Results
- ...

## Pending Tests and Blockers
- ...

## Remaining Risks
- ...
```
