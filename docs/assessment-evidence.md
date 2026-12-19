# AgentSphere assessment evidence

Next.js calls the Express API for tenant-scoped operations. PostgreSQL stores workflow snapshots, chat messages and pgvector embeddings. Redis supports BullMQ. The Python pipeline extracts documents, and FastAPI serves model requests.

API and web production builds passed locally. Seven API tests passed across three files.

Public URL, application screenshots and genuine inference evidence are pending.

| Assessment | Status | Evidence |
|---|---|---|
| 01 AI SaaS frontend | PARTIAL | Role-aware dashboards, workflow editor, knowledge and playground routes build. Five-role browser evidence is pending. |
| 02 AI platform backend | PARTIAL | Authenticated tenant APIs and persisted executions are implemented. Complete workflow and background recovery evidence is pending. |
| 03 AI data architecture | PARTIAL | Versioned Prisma migration and PostgreSQL pgvector retrieval. Isolated database and Redis reported healthy. |
| 04 AI platform security | PARTIAL | Tenant and document ACL regression coverage. API-key scope enforcement and full security verification are pending. |
| 05 Python document pipeline | PARTIAL | Extractors support PDF, DOCX and text formats. Multipart TXT ingestion was verified against PostgreSQL. |
| 06 FastAPI model gateway | PARTIAL | Playground calls the configured gateway from the API. Gateway inference and failure recovery require integration verification. |
| 07 Agent orchestration engine | PARTIAL | Version snapshots and checkpoints exist. Restart, cancellation and approval-effect verification are pending. |
| 08 AI provider integrations | PARTIAL | Gateway mock and Ollama adapters exist. Genuine inference has not been verified. |
| 09 Docker AI infrastructure | PARTIAL | PostgreSQL and Redis containers are healthy. Compose currently defines those two services only. |
| 10 Git and prompt version governance | PARTIAL | Repository and version history exist. Independent review and prompt governance evidence are pending. |
| 11 AI CI/CD and evaluations | PARTIAL | Baseline hosted CI run 50503371893 passed. Full evaluations and deployment evidence are pending. |
| 12 AI safety and reliability testing | PARTIAL | PostgreSQL ACL and concurrent reservation tests pass. Recovery, replay and incident scenarios remain open. |
| 13 AI API documentation | PARTIAL | OpenAPI endpoint exists. Full route and request coverage is pending. |
| 14 AI SaaS deployment | BLOCKED | A public HTTPS deployment and free hosting allocation have not been verified. |
| 15 AI incident simulation | PARTIAL | Cross-tenant denial is covered by automated testing. Incident drills and recovery evidence are pending. |
