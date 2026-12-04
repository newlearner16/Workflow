# Resilient Agent Orchestration

## Purpose and current-state review

This design addresses coordinator failure without stopping independent worker tasks, losing workflow progress, or accepting duplicate side effects. It supplements the role prompts in `.github/agents/`; it does not change application APIs or product behavior.

The checked-in agent prompts currently define a primary coordinator, backend and frontend developers, testing specialist, and read-only reviewer. There is no separate inventory or documentation agent prompt in this workspace. The backend developer currently owns backend inventory behavior; documentation work is handled by the coordinator unless a documentation specialist is added. The backup coordinator prompt is added as a standby role.

**Important capability boundary:** Agent prompt files define behavior and responsibilities; they are not a process supervisor. A prompt alone cannot detect another agent's failure, start a backup, guarantee a heartbeat, or provide durable cross-session state. Automatic failover requires an external orchestrator and shared durable storage. Without those services, use the manual recovery procedure and do not claim automatic failover.

## Updated architecture

```text
                  +----------------------------------+
                  | External supervisor / scheduler |
                  | health monitor, election, queue  |
                  +---------------+------------------+
                                  |
                   atomic lease + fencing token
                       /                    \
          +-----------v---------+   +--------v-----------+
          | Primary coordinator |   | Backup coordinator |
          | active when elected |   | standby / takeover |
          +----------+----------+   +--------------------+
                     |                         ^
                     +---- durable state -----+
                           + task queue         |
                     +-----------v-------------+
                     | Shared durable workflow |
                     | store (transactional)   |
                     +--+-------+-------+------+
                        |       |       |
                    +---v--+ +--v---+ +--v-----------+
                    |Inventory| |Test | |Documentation|
                    |worker  | |worker| |worker       |
                    +--------+ +-----+ +--------------+
                        ^        ^         ^
                        +-- heartbeat / task lease --+
```

The supervisor and state store are the availability boundary. Coordinators coordinate and record decisions; workers own bounded tasks and write progress/results independently. Worker task leases are separate from the coordinator lease, so a coordinator outage does not cancel valid worker work.

### Agent responsibilities

| Role | Responsibility | Failure behavior |
|---|---|---|
| Primary coordinator | Decompose requests, assign dependency-aware tasks, integrate results, review, verify, and persist transitions. | Stop authoritative writes on lease loss; do not make a local self-election. |
| Backup coordinator | Reconcile persisted workflow state and resume orchestration only after the supervisor grants a new coordinator lease. | Remain passive before lease acquisition; use fencing token for every state mutation. |
| Inventory worker | Own bounded inventory-domain implementation and report files, tests, and blockers. In this repository, backend implementation is the nearest existing role. | Keep working under its own valid task lease; report results directly to the shared store. |
| Testing worker | Run targeted/regression tests, record evidence, and report defects; do not repair its own reported defect. | Continue independent tests and persist status/results even when coordinator is unavailable. |
| Documentation worker | Own bounded architecture, operating-procedure, and user-facing documentation changes. No separate prompt currently exists; add one if independent documentation execution is needed. | Continue independent documentation task and checkpoint output. |
| Backend/frontend/review specialists | Existing repository roles for implementation and read-only review. Assign only relevant work and avoid overlapping ownership. | Continue independent leased tasks; report outcomes in shared state. |
| External supervisor | Emit/collect heartbeats, monitor liveness and readiness, elect coordinator, issue fencing tokens, expire/reassign task leases, and run backup activation. | Its own outage is a system-level blocker; use its HA configuration/operator procedure. |
| Durable workflow store | Transactionally store task state, append-only events, leases, attempts, dependencies, and output references. | Must be replicated, backed up, and available to both coordinators and workers. |

## Persistent workflow state

Use an external transactional store as the authority, not chat history, agent memory, a single local workspace file, or an uncoordinated Git commit. A relational database with a durable queue/outbox is a practical baseline. Store event history and current state in one transactional boundary or ensure the outbox is replayable.

Each workflow should persist at least:

| Field | Purpose |
|---|---|
| `workflow_id`, `request_ref`, `created_at`, `updated_at` | Stable identity and traceability to the originating issue/PR/request. |
| `status`, `requirements`, `acceptance_criteria` | Overall lifecycle and recoverable task intent. |
| `task_id`, `parent_task_id`, `depends_on`, `owner` | Decomposition, dependency graph, and current assignment. |
| `task_status`, `attempt`, `idempotency_key`, `lease_expires_at` | Safe claiming, retries, and duplicate-side-effect protection. |
| `coordinator_owner`, `coordinator_lease_expires_at`, `fencing_token` | Single active coordinator and rejection of stale writes. |
| `last_heartbeat_at`, `health`, `session_ref` | Agent liveness/readiness and session correlation. |
| `checkpoint`, `result_ref`, `changed_files`, `test_evidence`, `failure_reason` | Resume point and verifiable handoff. |
| append-only event ID, event type, actor, timestamp, payload | Audit trail, replay, and diagnosis. |

Use explicit task transitions such as `pending -> leased -> running -> completed`; allow `blocked`, `failed`, and `needs_review` with an owner and reason. Persist a task assignment and its dispatch intent atomically (transactional outbox) before dispatching it. On restart, replay unacknowledged outbox entries using the task idempotency key.

Do not store secrets in workflow events or agent prompts. Store only secret references and redact logs.

## Health checks and heartbeats

The supervisor—not the language prompt—must emit a heartbeat on behalf of each active agent session. Track **liveness** (session/process is responsive) separately from **readiness** (can accept or continue work). Suggested initial policy, configurable after measuring actual agent turn latency:

- Send heartbeat every 15 seconds from the host wrapper while a session is active.
- Mark an agent suspect after 45 seconds without a heartbeat; confirm unavailable only after a second independent check or 60 seconds without heartbeat.
- Renew coordinator and worker leases every 20 seconds with a 60-second TTL.
- Include agent ID, session ID, workflow/task ID, observed state, timestamp, and monotonic lease generation in each heartbeat.
- Report `READY`, `BUSY`, `DEGRADED`, or `UNREACHABLE`; do not classify a long model response as dead based only on inactivity if the host can still confirm the request is in flight.
- Probe supervisor-to-store connectivity and queue health too. If the lease service is unreachable, coordinators fail closed and do not dispatch or commit authoritative transitions.

These are starting values, not guarantees. Tune thresholds to observed response duration and provider limits to avoid false failovers.

## Failover workflow

1. The supervisor detects missed primary heartbeats, confirms the primary lease is expired, and checks store/queue health.
2. In one atomic transaction, it advances the coordinator fencing token and grants the lease to the designated backup. A competing backup cannot acquire the same lease.
3. The backup loads the latest snapshot and replays later events, validating task dependencies, leases, and idempotency keys.
4. The backup records its takeover using the new token and becomes the only coordinator allowed to mutate workflow-level state.
5. Unclaimed `pending` work is automatically assigned by dependency readiness and worker capacity. Tasks with valid worker leases remain with those workers.
6. Expired worker leases are eligible for reassignment only after inspecting the last checkpoint and side-effect status. If the outcome is uncertain, mark `needs_review`; do not blindly retry.
7. Workers continue independent tasks and persist results directly. The backup integrates completed results when dependencies are satisfied.
8. Every state-changing operation validates the current fencing token. Reject stale coordinator/worker writes, even if an old session resumes.

### Duplicate-execution guarantee

Do not claim exactly-once agent execution: a process can complete an external action and fail before recording completion. Use **at-least-once dispatch with idempotent effects and at-most-one accepted lease owner**:

- Unique idempotency key per workflow task and side effect.
- Compare-and-swap lease acquisition and monotonic fencing tokens.
- Reject writes from expired lease generations.
- Use idempotent APIs or deduplicating operation keys for external actions.
- For Git operations, use isolated task branches/worktrees and guarded pushes; before merge, re-check current workflow/task state and branch base.
- Detect already-created PRs/comments/releases by stable request/task key before retrying.
- Put ambiguous, non-idempotent operations in `needs_review` for reconciliation.

## Recovery and primary return

1. When the primary session returns, it is a standby; it must not reclaim ownership based on local state or its former role.
2. The supervisor reports the current owner, fencing token, and workflow version. The recovered primary refreshes from the authoritative store and discards stale local checkpoints.
3. The active coordinator reviews recovered findings and in-flight work, validates worker lease freshness, and records reconciliation events.
4. If primary restoration is desired, perform an explicit handoff: active backup checkpoints state, atomically relinquishes its lease, and the supervisor grants the next token to the primary. Otherwise, leave the backup active until workflow completion.
5. Reassign stale tasks only using the duplicate-prevention rules. Preserve completed task evidence and avoid repeating verified work.
6. After completion, persist final status, test/review evidence, and recovery incidents; release leases and alert on recurring failures.

If the store or supervisor is unavailable, freeze new dispatch and authoritative writes. Independent workers may finish already leased work, but must buffer results durably if supported; otherwise stop before irreversible side effects and report a blocker. An operator restores the service and triggers reconciliation.

## Sequence diagram: normal operation

```mermaid
sequenceDiagram
    actor User
    participant S as Supervisor
    participant P as Primary coordinator
    participant DB as Durable workflow store
    participant W as Independent workers
    participant B as Backup coordinator
    User->>S: Submit workflow
    S->>DB: Create workflow and pending tasks
    S->>P: Grant coordinator lease + fencing token
    P->>DB: Claim ready tasks; persist dispatch intent
    P->>W: Dispatch tasks with task leases
    loop While sessions are active
        S->>DB: Record heartbeats and renew leases
        W->>DB: Persist checkpoints and task results
        P->>DB: Integrate results and update task state
    end
    B-->>S: Remain standby; no lease
    P->>DB: Persist verification and final summary
    S->>DB: Release workflow leases
```

## Sequence diagram: primary coordinator failure

```mermaid
sequenceDiagram
    participant S as Supervisor
    participant P as Primary coordinator
    participant DB as Durable workflow store
    participant B as Backup coordinator
    participant W as Independent workers
    S-xP: Primary heartbeat stops
    W->>DB: Continue leased independent work; save checkpoints
    S->>DB: Confirm lease expiry; atomically increment fencing token
    S->>B: Activate with new coordinator lease/token
    B->>DB: Load snapshot and replay events
    B->>DB: Reconcile task leases and pending work
    B->>W: Reassign only eligible expired/pending tasks
    P-->>DB: Late write with stale token
    DB-->>P: Reject stale write
    W->>DB: Persist results under valid task lease
    B->>DB: Integrate results and continue workflow
    Note over B,DB: Ambiguous side effects become needs_review, not blind retries
```

## Implementation recommendations for GitHub Copilot Agent mode

1. Keep role prompts in `.github/agents/` focused on responsibilities, guardrails, input/output format, and recovery behavior. The backup prompt must require a granted lease; it must not self-elect.
2. Run a supervisor outside the interactive Copilot chat/VS Code agent lifecycle. Suitable options include a small HA orchestration service with a transactional database/queue, or a durable workflow platform. GitHub Actions can trigger bounded runs, but it should not be treated as a durable lease database or a real-time heartbeat monitor.
3. Expose narrow tools/MCP operations for `heartbeat`, `claim_coordinator_lease`, `claim_task`, `checkpoint`, `complete_task`, and `append_event`. Enforce authorization, lease generation, idempotency, and schema validation in the service, not in natural-language instructions.
4. Define a shared JSON Schema/API contract for task and event records, and add versioned migrations. Include workflow/task IDs and acceptance criteria in each agent invocation.
5. Dispatch only tasks whose dependencies are satisfied. Use per-task leases so unrelated inventory, test, and documentation tasks can proceed concurrently.
6. Use transactional outbox dispatch, retry with bounded exponential backoff, dead-letter/`needs_review` handling, and operator alerts for repeated or ambiguous failures.
7. Run failure-injection tests: primary termination before/after checkpoint, worker termination, stale heartbeat, store outage, simultaneous backup claims, late stale writes, and retry after an external side effect.
8. Pilot with non-production workflows. Measure false failover rate, recovery time, duplicate side effects, and lost checkpoints before enabling automatic production reassignment.

## Implementation steps

| Step | Work | Acceptance evidence |
|---|---|---|
| 1. Inventory agents and workflows | Confirm actual roles, task boundaries, dependencies, external side effects, and required recovery objectives. Reconcile the missing inventory/documentation prompts with the current backend/frontend roles. | Approved role map, workflow state diagram, recovery-time and recovery-point objectives. |
| 2. Define state contract | Specify workflow/task/event schemas, transitions, idempotency-key derivation, lease rules, token validation, and retention. | Schema review and transition/duplicate test cases. |
| 3. Provision shared state and queue | Implement HA transactional storage, backups, access controls, and transactional dispatch/outbox. | Restore test; atomic competing-claim test; audit/log redaction check. |
| 4. Implement supervisor | Add heartbeat collection, readiness tracking, lease renewal/expiry, coordinator election, fencing token issuance, and pending-task assignment. | Health and failure-injection tests demonstrate one accepted coordinator token and no lost pending task. |
| 5. Integrate Copilot workers | Add authenticated narrow MCP/tool interfaces; pass task IDs and lease tokens; persist checkpoints/results from host wrapper. | Worker can complete/recover a task across session restart; stale writes are rejected. |
| 6. Enable backup coordinator | Use `.github/agents/backup-coordinator.agent.md`; only invoke after supervisor election; test primary recovery/handoff. | Primary-loss drill resumes from durable state with no duplicate accepted side effect. |
| 7. Observe and operate | Add metrics, alerts, dashboards, operator runbook, retention policy, and disaster-recovery drills. | Documented on-call procedure and successful restore/failover exercise. |
| 8. Roll out gradually | Start manual failover, then automatic failover for idempotent task classes; keep ambiguous operations gated. | Agreed SLOs met in pilot; rollback path verified. |

## Trade-offs and limitations

- **Availability versus coordination consistency:** strict leases and fencing prevent split-brain but can pause dispatch during store/network partitions. Allowing both coordinators to proceed improves apparent availability but risks conflicting changes; this design fails closed for authoritative writes.
- **At-least-once execution:** agent invocations may repeat after crashes. Idempotency and fencing prevent duplicate accepted effects, but exactly-once execution across arbitrary GitHub/provider APIs is not generally achievable.
- **False positives:** slow model responses or host pauses can look like failures. Grace windows and host-level in-flight signals reduce, but do not eliminate, unnecessary takeover.
- **External dependencies:** a highly available supervisor, transactional store, queue, and credential management add cost and operational complexity and themselves need monitoring/backups.
- **Copilot lifecycle limits:** `.agent.md` files cannot launch a backup, guarantee heartbeats, persist state across sessions, or control a disconnected agent. VS Code Agent mode and GitHub-hosted agents have different lifetimes and capabilities; validate the chosen host/runtime before designing automation around them.
- **Worktree/Git conflicts:** parallel coding agents may edit overlapping files or push competing branches. Keep ownership disjoint, isolate worktrees/branches, and require coordinator integration plus review.
- **Confidentiality:** shared workflow state can expose prompts, diffs, and outputs. Minimize stored content, use references where possible, enforce least privilege, redact secrets, and define retention.
- **Recovery point:** work after the most recent durable checkpoint can be lost. Checkpoint before irreversible operations and choose checkpoint frequency based on acceptable recovery-point objective.
- **Human judgment:** test failures, conflicting requirements, and uncertain external side effects still require investigation; automatic reassignment is appropriate only for safe, bounded tasks.
