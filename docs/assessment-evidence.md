# AgentSphere assessment evidence

Next.js calls the Express API for tenant-scoped operations. PostgreSQL stores workflow snapshots, chat messages and pgvector embeddings. Redis supports BullMQ. The Python pipeline extracts documents, and FastAPI serves model requests.

Twelve API tests and ten standard Playwright tests passed locally. Public Chromium verified five roles and bounded owner actions: creating an agent, publishing and running a workflow, approving a sandbox ticket, uploading and searching synthetic text, and receiving a cited mock reply. Key issuance and foreign tenant access were denied.

The temporary public evaluator exercises bounded sandbox actions using independent database credentials, real backend RBAC and the labelled mock gateway. Permanent hosting, general outbox recovery and genuine inference remain pending.

[Temporary demo](https://cheers-playing-breaking-functional.trycloudflare.com) · [API readiness](https://cheers-playing-breaking-functional.trycloudflare.com/readyz)

| Assessment | Status | Evidence |
|---|---|---|
| 01 AI SaaS frontend | PARTIAL | Five real evaluator roles passed 44 navigation checks in public Chromium. The dashboard shows recorded activity, usage, agent roster and approvals. Catalogs expose authorized workflows, membership, integrations and audit events. |
| 02 AI platform backend | PARTIAL | Authenticated tenant APIs and persisted executions are implemented. Complete workflow and background recovery evidence is pending. |
| 03 AI data architecture | PARTIAL | Versioned Prisma migration and PostgreSQL pgvector retrieval. Isolated database and Redis reported healthy. |
| 04 AI platform security | PARTIAL | Verified tenant and document ACLs plus API-key scope, tenant, expiry and revocation checks. |
| 05 Python document pipeline | PARTIAL | Real PDF, DOCX and TXT multipart uploads were indexed and retrieved through PostgreSQL. |
| 06 FastAPI model gateway | PARTIAL | Authenticated mock generation and history persistence verified against FastAPI. Gateway failure returned 503 and preserved history. |
| 07 Agent orchestration engine | PARTIAL | Chromium verified a workflow pause, human approval, a persisted sandbox ticket and completion. Approval replay was rejected. Worker restart and general provider-backed tool execution remain pending. |
| 08 AI provider integrations | PARTIAL | Gateway mock and Ollama adapters exist. Genuine inference has not been verified. |
| 09 Docker AI infrastructure | PARTIAL | Six Compose services started. The frontend returned HTTP 200, API readiness passed, and encrypted restore matched source row counts. |
| 10 Git and prompt version governance | PARTIAL | Repository and version history exist. Independent review and prompt governance evidence are pending. |
| 11 AI CI/CD and evaluations | PARTIAL | Hosted CI run 50505140934 passed with five Playwright role journeys. Full evaluations and deployment evidence are pending. |
| 12 AI safety and reliability testing | PARTIAL | PostgreSQL ACL, concurrent reservations, Redis stalled-job recovery and sandbox approval replay checks pass. Full outbox and crash recovery drills remain open. |
| 13 AI API documentation | PARTIAL | OpenAPI enumerates core tenant operations with path parameters and bearer authorization metadata. Full payload schemas and examples are pending. |
| 14 AI SaaS deployment | PARTIAL | The temporary HTTPS evaluator uses a dedicated synthetic PostgreSQL database and bounded sandbox actions. Existing projects occupy the confirmed Render workspace's free database and Redis slots. |
| 15 AI incident simulation | PARTIAL | Cross-tenant denial is covered by automated testing. Incident drills and recovery evidence are pending. |

## Hosted browser evidence

Captured during CI run 50505140934.

- [Agent and workflow studio](screenshots/roles-Agent-and-workflow-studio/dashboard.png)
- [Audit overview](screenshots/roles-Audit-overview/dashboard.png)
- [Organization overview](screenshots/roles-Organization-overview/dashboard.png)
- [Platform administration](screenshots/roles-Platform-administration/dashboard.png)
- [Workflow operations](screenshots/roles-Workflow-operations/dashboard.png)
- [Public HTTPS demo dashboard](screenshots/public-demo/dashboard.png)

## Frontend redesign screenshots

- [Knowledge](screenshots/redesign/knowledge.png)
- [Landing mobile](screenshots/redesign/landing-mobile.png)
- [Landing](screenshots/redesign/landing.png)

## Current Chromium verification

- [Approvals](screenshots/current/approvals.png)
- [Builder](screenshots/current/builder.png)
- [Landing](screenshots/current/landing.png)
- [Public dashboard](screenshots/current/public-dashboard.png)
- [Usage](screenshots/current/usage.png)

## Public evaluator screenshots

- [Approval](screenshots/evaluator/approval.png)
- [Mobile role picker](screenshots/evaluator/mobile-role-picker.png)
- [Playground](screenshots/evaluator/playground.png)
- [Organization owner](screenshots/evaluator/role-0.png)
- [AI builder](screenshots/evaluator/role-1.png)
- [Workflow operator](screenshots/evaluator/role-2.png)
- [Auditor](screenshots/evaluator/role-3.png)
- [Platform administrator](screenshots/evaluator/role-4.png)
- [Role selection](screenshots/evaluator/role-selection.png)
- [Workflow](screenshots/evaluator/workflow.png)
