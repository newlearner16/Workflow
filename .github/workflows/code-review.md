---
name: Automatic Code Review
description: Reviews changes pushed to the main branch.

on:
  push:
    branches:
      - main

engine:
  id: copilot

imports:
  - .github/agents/code-review.agent.md

permissions:
  contents: read

tools:
  bash: ["git"]
---

This personal repository uses the `COPILOT_GITHUB_TOKEN` Actions secret for Copilot authentication. Configure it with a fine-grained personal access token that has the Copilot Requests permission.

Review the changes associated with this event using the imported Store Operations Code Review instructions.

- Separately audit documentation on the `main` branch for clear, current guidance about Store Operations operations, setup, and workflows. Fetch `origin/main` before inspecting it, and cite the exact documentation files and any gaps in the report. If `main` cannot be fetched or does not exist, report the documentation audit as blocked; do not substitute the triggering branch.
- For a push, review the commits from `github.event.before` through `github.event.after`. If the before SHA is all zeroes, compare the pushed branch with the repository's default branch.
- If the event has no reviewable code changes, report that clearly.
- Include code findings with severity, file and line, evidence, impact, and a concise suggested resolution. Summarize the documentation audit separately, citing files and gaps. If there are no findings, state what was reviewed and any validation not performed.
- Do not modify files, run tests that change repository state, or create issues, pull requests, or comments. Return the review report in the workflow run output.
