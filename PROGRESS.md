# AgentSphere Implementation Progress

> Project 09 — Multi-Tenant AI Agent, Knowledge & Workflow Automation Platform  
> Budget target: ₹0 | No paid subscriptions or live provider calls are enabled by default.

## Log

- **2026-12-19 — Workspace initialization (pre-existing)**
  - Root npm workspace, environment examples, Prisma database package, large normalized schema, synthetic seed script, CODEOWNERS and PR template are present.
  - Existing .env is local and must remain untracked. No evidence yet of database migration, seed execution, or service connectivity.
- **2026-12-19 — Initial service skeleton**
  - Added Express API health/version routes, correlation IDs, baseline workflow JSON validation, FastAPI mock/Ollama gateway adapter, and TXT/Markdown/CSV ingestion CLI with size checks and deterministic chunking.
  - Added README entry points. These are initial scaffolds; tenant auth, persistence-backed handlers, retrieval, durable orchestration, and UI are not implemented by these additions.
  - No tests, builds, Docker execution, deployment, GitHub publication, or real model inference have been run or claimed.

## Legacy engineering workstream tracker (not handbook numbering)

| # | Assessment Area | Status | Evidence / Remaining work |
|---|---|---|---|
| 1 | Project Isolation & Monorepo Architecture | Partial | Dedicated folder and npm workspace exist; isolation controls and clean initial commit remain unverified |
| 2 | Multi-Tenant PostgreSQL + pgvector Schema | Partial | Prisma schema and repeatable-seed implementation exist; schema validation/migration/seed not verified |
| 3 | Auth, Tenant Security & Encrypted Secrets | Not Implemented | Schema has related models; no verified auth/security implementation |
| 4 | Express API, OpenAPI & RBAC | Partial | Basic API and graph validation added; no persisted tenant-aware endpoints or accurate full OpenAPI |
| 5 | Python Document Ingestion Pipeline | Partial | CLI supports TXT/Markdown/CSV; PDF/DOCX, durable jobs and automated checks remain |
| 6 | Persistent Vector Retrieval & RAG | Not Implemented | No verified retrieval implementation |
| 7 | FastAPI Model Gateway | Partial | Mock and opt-in Ollama adapter scaffold; neither smoke-tested nor authenticated/streaming |
| 8 | Visual Workflow Builder & Orchestration | Not Implemented | API graph validation scaffold only; no UI or durable executor |
| 9 | Tool Registry & Human Approval Engine | Not Implemented | Schema/seed artifacts only; no verified enforcement |
| 10 | Usage Limits, Budget Reservations & Billing Sim | Not Implemented | Schema/seed artifacts only; no verified transactional enforcement |
| 11 | AI Safety & Capstone Challenge | Not Implemented | No adversarial evidence recorded |
| 12 | Redis, BullMQ & Outbox Reliability | Not Implemented | No worker or recovery verification |
| 13 | Docker Infrastructure & CI/CD | Not Implemented | Docker engine was reported stopped during initialization; compose/CI verification remains |
| 14 | 5 Role Dashboards, Playground & E2E Tests | Not Implemented | No frontend or E2E evidence |
| 15 | Deployment, Backup/Restore & Documentation | Partial | Progress and README exist; no deployment, restore, PDF, or full documentation evidence |

## Current blockers

- Docker engine was reported stopped in the initial environment inspection; isolated containers have not been started.
- Repository publication, cloud quotas, hosted CI, deployment URLs, and live model availability are unverified.
- Treat every status above as evidence-limited. Never use seeded demo records as proof of successful runtime behavior.

## Verified foundation follow-up — 2026-12-19

- Installed npm workspace dependencies (230 packages audited; npm reported 10 advisories: 2 moderate, 6 high, 2 critical; online audit details were unavailable because registry DNS failed).
- Fixed the embedding composite uniqueness error and ESM crypto import in the database package.
- `npx prisma validate` passes; Prisma created and applied versioned migration `20261219131714_initial_schema` to the isolated PostgreSQL instance.
- Started AgentSphere-specific PostgreSQL/pgvector and Redis containers on ports 5439/6389, with project-only volumes and an explicit private subnet after Docker's automatic pool was exhausted.
- Ran the synthetic seed twice successfully; both reported the same expected counts (3 tenants, 20 users, 12 agents, 10 workflows, 30 documents). This is evidence the script reruns without errors; table-by-table count equality has not yet been queried independently.
- `npm run build` passed for shared contracts, database, API, and production Next.js frontend before the final seed-only crypto fix; rerun the build after the fix is still required.
- The API remains a minimal scaffold, and the homepage is a product landing page, not the requested five-role application. Authentication/RBAC, persistent APIs, vector retrieval, workflow execution, ingestion formats beyond TXT/Markdown/CSV, tests, security review, and deployment are not complete.

## API/security checkpoint — 2026-12-19

- Replaced the API scaffold with dotenv-backed Express routes for JWT login, short-lived access tokens, rotating refresh tokens with reuse detection, `/auth/me`, tenant-scoped agents/workflows/approvals/dashboard, and role checks for owner, builder, operator, and auditor actions.
- Added explicit tenant-boundary middleware. A seeded demo token can access its own tenant and receives HTTP 403 for a different tenant identifier.
- Added `/readyz` with a real PostgreSQL probe and fixed runtime environment loading by resolving the existing root `.env` explicitly. Verified on loopback test port 45678: `/healthz` returned `{"status":"ok"}`, `/readyz` returned `{"status":"ready","database":"ok"}`, seeded demo login succeeded, and the tenant agent query returned 4 records.
- Added Vitest + Supertest API tests: 4 tests pass for liveness, unauthenticated access, valid graph validation, and unreachable graph rejection. Root `npm test` now completes; web has a pass-with-no-tests placeholder and remains without frontend test cases.
- Full build remains passing after the API changes. npm still reports 10 advisories (2 moderate, 6 high, 2 critical); registry audit details were not available from the environment.
- Remaining mandatory work is substantial: full resource APIs, encrypted secrets, persistent RAG, PDF/DOCX ingestion, orchestration workers, budget reservation enforcement, complete dashboards, E2E/security suites, deployment, GitHub publication, screenshots, and PDF submission.
- Added a responsive `/dashboard` route with role selector for all five roles, tenant sidebar, metric cards, execution activity, approval visibility, and a workflow canvas preview. Next.js production build now includes `/dashboard` and passes with only standard CSS autoprefixer warnings.
- Published to `https://github.com/priyanshudangi011/agentsphere`. Commits `eb60739` (application) and `f4f30c2`/`8303844`/`b306d17` (CI workflow fixes) are on `main`. Hosted CI run `50494534024` correctly exposed a clean-checkout Prisma generation issue; the workflow now generates and builds the database package before dependent typechecks. Latest run `50494765897` is queued and has not been claimed as passing.

## Exact handbook traceability — 2026-12-19

The original AgentSphere handbook headings are preserved here; the earlier thematic tracker is not the assessment numbering source of truth.

| # | Handbook assessment title | Evidence status |
|---|---|---|
| 01 | Frontend architecture | Partial — landing page and responsive role dashboard build; full role workflows and E2E remain |
| 02 | Express REST API | Partial — health, auth, tenant agents/workflows/approvals/dashboard routes; full resource surface remains |
| 03 | PostgreSQL and Prisma | Partial — schema, pgvector extension, migration and idempotent seed verified |
| 04 | Authentication and authorization | Partial — JWT rotation, RBAC and cross-tenant denial verified; scoped API-key runtime auth and full resource matrix remain |
| 05 | Advanced Python processing | Partial — deterministic TXT/Markdown/CSV CLI; PDF/DOCX and durable pipeline remain |
| 06 | FastAPI analytics | Partial — model gateway scaffold exists; analytics service and genuine provider smoke test remain |
| 07 | Real-time updates and background queues | Not Implemented — Redis is healthy, but BullMQ/outbox workers and recovery are absent |
| 08 | Third-party integrations | Not Implemented — sandbox tool schemas are seeded, adapters and approval-bound execution remain |
| 09 | Docker and environments | Partial — isolated Compose database/Redis verified; full multi-service stack remains |
| 10 | Git collaboration | Partial — public repository, commits and PR template exist; review workflow evidence remains |
| 11 | CI/CD | Partial — hosted CI passed at [run 50494765897](https://github.com/priyanshudangi011/agentsphere/actions/runs/50494765897); deployment workflow remains |
| 12 | Testing strategy | Partial — 8 API tests pass in Vitest 5; Python, PostgreSQL, Redis, Playwright and security suites remain |
| 13 | API documentation | Partial — OpenAPI endpoint exists but is not complete; Postman collection remains |
| 14 | Production deployment | Blocked — no verified free public hosting allocation or live HTTPS URLs |
| 15 | Architecture and incident response | Partial — progress evidence exists; backup/restore and incident RCA execution remain |

## Dependency security checkpoint — 2026-12-19

- Upgraded direct Vitest dependencies to 5.1.2, Zod to 4.6.7, and Next.js to 16.5.3. Full build passes and 8 API tests pass.
- `npm audit` decreased from 10 findings (2 critical, 6 high, 2 moderate) to 4 high findings (0 critical, 0 moderate). The remaining findings are Prisma 6.19.3's transitive `@prisma/config` / `deepmerge-ts` / `effect` chain. npm's available remediation requires a Prisma major path that is not safe to apply without a migration/API compatibility review, so this remains an explicit blocker rather than a fabricated clean audit.
- Added encrypted AES-256-GCM secret creation/listing and masked metadata, plus scoped API-key create/list/revoke routes. Plaintext secrets are never returned after creation; API keys are returned only once and stored as SHA-256 hashes.
- Hosted CI run `50495625189` passed all jobs: Prisma generation, database build, typecheck, 8 API tests, and production build. GitHub emitted only an actions/checkout Node 20 deprecation annotation.
- Added PDF and DOCX extraction paths (pypdf/python-docx), content hashing, deterministic 384-dimensional embeddings, JSON output, and Python tests. `python -m pytest services/knowledge-pipeline -q` passes 3 tests.
- Added tenant-authorized persistent knowledge search over non-revoked PostgreSQL chunks with role-restricted knowledge-base ACLs and source citations. This is lexical retrieval over persisted chunks; pgvector nearest-neighbor SQL is still not implemented and is not claimed.
- CI now installs the knowledge pipeline extras and runs the Python suite.
- Verified SQL-native pgvector retrieval on the seeded database: authenticated demo search returned 6 ranked rows with persisted citations on API port 45679. The query uses `e.vector <=> $1::vector` and applies tenant, active KB, role ACL, revoked-chunk, and revoked/deleted-document predicates inside PostgreSQL.
- Latest hosted CI `50496066536` failed before tests because editable packaging auto-discovered `cli.py` and `test_cli.py`; `pyproject.toml` now explicitly sets `py-modules = ["cli"]`. Corrected rerun `50496478013` passed database generation, typecheck, 8 API tests, production build, Python package installation, and Python tests.
- Added bounded execution creation: it requires a valid published workflow, snapshots the version, atomically reserves monthly budget using a conditional update, creates a durable reservation and transactional outbox event, and supports idempotency keys. A real seeded request created execution `cmxuhvg3t0007ugv0934m65z1` in `QUEUED` with a persisted reservation.
- Added runner/cancellation routes with PRE/POST checkpoints, max work bounded by persisted graph nodes, tool permission checks, approval pauses, and cancellation. Seeded workflow snapshots use legacy `key` fields while the runner currently expects `id`; execution resume requires a normalization fix before it can be claimed end-to-end verified.
- Added authenticated snapshot normalization middleware. It accepts `id` or legacy `key`, rejects conflicting/duplicate identifiers, and canonicalizes only the immutable execution copy. Real PostgreSQL execution `cmxuhvg3t0007ugv0934m65z1` completed with 9 steps and 18 persisted checkpoints.
- Added approval resume claiming with a conditional `APPROVED + consumedAt IS NULL` update, preventing approval replay. API tests remain 8 passing; Python tests remain 3 passing.
- Added transactional reservation reconciliation: a `RESERVED` reservation can be claimed once, reserved amount is released, actual microcent cost is added to the budget, and the execution total is updated. Added a BullMQ worker for transactional outbox dispatch and durable ingestion-job completion; the worker starts successfully against isolated Redis.
- Full local build passes; root tests pass with 8 API tests and 3 Python ingestion tests. Genuine Ollama inference is still blocked because no Ollama service is available at `localhost:11434`; mock output is not claimed as genuine inference.
- Added a real PostgreSQL reliability test with 10 concurrent reservation attempts against a 100-microcent limit: exactly one 60-microcent reservation succeeds, duplicate reconciliation is rejected, and cleanup restores test state. `npm run test:reliability --workspace=@agentsphere/api` passes 1 test.
- CI now runs the PostgreSQL reliability test after the standard suite.
- Added strict sandbox adapters for `calculate_expression`, `lookup_sandbox_order`, and `draft_support_reply`. Runtime execution requires a tenant tool definition plus role permission, rejects approval-required tools on the direct path, validates inputs, and returns a persisted `ToolCall` receipt. Repeated identical calls return the existing EXECUTED receipt instead of producing a second observable effect.
- API suite now passes **12 tests** across 4 files, including unauthenticated tool rejection and the real PostgreSQL concurrency test. Full build and root test command pass.
- Added interactive `/builder` React Flow editor with node palette, connections, minimap, controls, and draft save state; added `/playground` chat UI with conversation history, knowledge-source toggles, and explicitly labeled deterministic sandbox responses. Next.js build now includes `/`, `/dashboard`, `/builder`, and `/playground`.
- Verified hosted CI `50499142062` passed. Added a shared browser API client and connected the builder save action to authenticated `POST /tenants/:tenantId/workflows`; it now shows sign-in/API errors instead of silently claiming success. Next.js build remains passing and API suite remains 12 passing.
- Added authenticated workflow detail loading and publish endpoints. Corrected Vitest scripts to exclude generated `dist` tests; the source API suite is **6 tests** across 2 files (5 boundary tests plus 1 PostgreSQL reliability test) without duplicate compiled artifacts.
- Replaced the builder's static save-only behavior with workflow listing/loading, graph editing, draft save, publish, and execute controls connected to the authenticated APIs. Next.js build passes with the connected journey.
- Connected the playground to authenticated tenant-scoped pgvector retrieval. Responses remain explicitly labelled deterministic mock output because Ollama/model gateway inference is unavailable; citations come from the persisted SQL ACL-filtered results.
- Added `/knowledge` management/search UI with real vector search, citation rendering, empty/error states, and sign-in handling. Web production build passes with routes `/`, `/dashboard`, `/builder`, `/knowledge`, and `/playground`; API source suite passes 6 tests.
- Added tenant-authorized execution list/detail APIs exposing persisted status, steps, checkpoints, approvals, cancellation state and cost metadata for monitoring clients. API typecheck and 6 source tests pass.
