# AgentSphere evaluator workspace

- [Evaluator role picker](https://cheers-playing-breaking-functional.trycloudflare.com/demo)
- [Product website](https://cheers-playing-breaking-functional.trycloudflare.com/home)
- [API readiness](https://cheers-playing-breaking-functional.trycloudflare.com/readyz)
- [OpenAPI](https://cheers-playing-breaking-functional.trycloudflare.com/api/v1/openapi.json)

The public HTTPS address is temporary and depends on the local machine and tunnel. The old proxy always authenticated visitors as a read-only Workflow Operator. The replacement authenticates one of five real synthetic role accounts through the usual API and returns only an opaque evaluator session token.

The evaluator uses its own PostgreSQL database, database role and JWT keys. Its API and deterministic mock gateway bind to loopback. The public proxy verifies evaluator readiness and enforces route, session ownership, size and write limits in addition to backend RBAC and tenant checks. The approval example emits a synthetic ticket record only. Use synthetic text and prompts because the evaluator tenant is shared. Chat histories are limited to the session that created them.

## Allowed interactions

- Organization owners and builders can create agents, create or publish their own workflow drafts, run eligible workflows, start mock chats and index synthetic UTF-8 TXT files.
- Operators can run published workflows, review their own sandbox approvals, and start mock chats. Choose Organization Owner for the full example from draft to approval.
- Auditors and platform administrators have read-only roles in the public evaluator.
- Destructive operations, credential issuance, budget edits, role changes, provider changes and privileged actions remain disabled in the public evaluator. Team, integration and API-key pages expose authorized metadata only.

The evaluator bootstrap creates a separate PostgreSQL database and role without dropping or reusing another project's resources. Run these commands in the AgentSphere repository with its isolated database container healthy:

1. Provision once with `. ./scripts/evaluator-env.ps1 -Provision`. The generated `.env.evaluator` is ignored by Git. Never print it or publish it.
2. Start the mock gateway with `python -m uvicorn main:app --app-dir services/ai-gateway --host 127.0.0.1 --port 8228`.
3. Build the API and start it with `. ./scripts/evaluator-env.ps1; npm run start --workspace=@agentsphere/api`.
4. Build the frontend with `$env:NEXT_PUBLIC_API_URL='/api/v1'; npm run build --workspace=@agentsphere/web`, then start it with `npm exec --workspace=@agentsphere/web -- next start --hostname 127.0.0.1 --port 3218`.
5. Start the proxy with `. ./scripts/evaluator-env.ps1; node scripts/demo-proxy.mjs`.
6. Run `cloudflared tunnel --no-autoupdate --url http://127.0.0.1:4218`. Verify the assigned URL with `node scripts/verify-evaluator.mjs <https-url> --writes`.

Permanent hosting was not provisioned. The confirmed Render workspace already uses its free PostgreSQL and Redis-compatible Key Value slots for an older project. An independent no-cost Redis allocation and shared Render usage headroom remain unverified. No existing project resources or paid services were changed.
