# AgentSphere closeout verification

## Local verification

- Eleven API tests passed, including scoped API-key use, wrong-scope rejection, tenant isolation, expiration and revocation.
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

- Start the local application stack with `docker compose -f docker-compose.yml -f compose.app.yml up -d --build`. The application overlay uses the existing AgentSphere database and Redis and adds the API, worker, FastAPI gateway and frontend.
- The API accepts Bearer keys for the exact read scopes `agents:read`, `workflows:read`, `executions:read` and `knowledge:read`. Key use requires an active account and tenant membership. All other routes keep their existing session authentication.
- Run the five synthetic role browser scenarios with `npx playwright test --workers=2` after seeding the isolated database, building the API, and installing Chromium with Playwright. Hosted CI uploads the browser screenshots as an artifact.
