# AgentSphere closeout verification

## Local verification

- Twelve API tests passed, including scoped API-key use, wrong-scope rejection, tenant isolation, expiration and revocation.
- A replacement BullMQ worker recovered a stalled job in an isolated Redis queue after the first worker closed without acknowledging it. The job started twice and completed once. Production outbox and approval-effect recovery remain separate checks.
- An AES-256-GCM backup of the local synthetic database was decrypted into a separate temporary PostgreSQL database. Source and restore matched on 3 tenants, 30 documents, 30 embeddings and 7 executions. The encrypted artifact was 223,482 bytes. The drill removed its temporary database and encrypted artifact, and the key was held in process memory.
- Reproduce the restore drill with `python docs/verify_restore.py` on the isolated local stack after installing Python's `cryptography` package. Quiesce application writes when comparing counts.

## Incident checks

| Scenario | Verified behavior | Open work |
|---|---|---|
| Cross-tenant retrieval | Foreign tenant requests receive HTTP 403. Both retrieval modes exclude unauthorized citations. | Independent review |
| Gateway interruption | Authenticated playground request returns HTTP 503 and preserves the saved conversation. | Provider failover and timed recovery |
| API-key misuse | Wrong scope and tenant receive HTTP 403. Expired and revoked keys receive HTTP 401. | Operational alerting |
| Worker interruption, approval replay, prompt injection | No new closeout evidence | Execute recovery and adversarial drills |

## Runtime and browser verification

- Start the local application stack with `docker compose -f docker-compose.yml -f compose.app.yml up -d --build`. The overlay adds the frontend at `http://localhost:3208`, API at `http://localhost:4208`, and internal worker and FastAPI services to the existing AgentSphere database and Redis.
- The six-service stack started successfully. The frontend returned HTTP 200 and API readiness reported PostgreSQL as available. The dedicated loopback ports avoided a collision with an existing listener on port 4000.
- The API accepts Bearer keys for the exact read scopes `agents:read`, `workflows:read`, `executions:read` and `knowledge:read`. Key use requires an active account and tenant membership. All other routes keep their existing session authentication.
- Hosted CI run 50505140934 passed all five synthetic role browser scenarios. The captured dashboard screenshots are in `docs/screenshots/`. Re-run with `npx playwright test --workers=2` after seeding the isolated database, building the API, and installing Chromium with Playwright.
