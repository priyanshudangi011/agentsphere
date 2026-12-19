# AgentSphere

Independent multi-tenant agent and workflow platform. Current implementation is under active development; see [PROGRESS.md](PROGRESS.md) for evidence-based assessment status.

## Local prerequisites
Node.js 20+, npm 10+, Python 3.11+. Copy `.env.example` to `.env` and keep secrets local. PostgreSQL and Redis are isolated AgentSphere resources; the project does not provision cloud services automatically.

## Current service entry points
- Express API: `npm run dev:api` (health `/healthz`; graph validation `/api/v1/workflows/validate`).
- FastAPI gateway: `uvicorn main:app --app-dir services/ai-gateway --port 8001` (mock by default; Ollama adapter is opt-in).
- Ingestion CLI: `python services/knowledge-pipeline/cli.py <file>` (TXT, Markdown, CSV currently supported).

The deterministic model provider is clearly labeled simulated. No paid provider is activated by default.
