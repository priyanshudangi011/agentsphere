# Temporary AgentSphere HTTPS demo

- Website: https://cheers-playing-breaking-functional.trycloudflare.com/home
- Demo sign-in: https://cheers-playing-breaking-functional.trycloudflare.com/demo
- API readiness: https://cheers-playing-breaking-functional.trycloudflare.com/readyz
- OpenAPI: https://cheers-playing-breaking-functional.trycloudflare.com/api/v1/openapi.json

The tunnel forwards to a loopback proxy that exposes only a read allowlist and a synthetic operator login. Database and Redis remain in the AgentSphere Compose project. The gateway is internal. The proxy uses opaque per-demo session tokens and keeps API bearer credentials server-side. The public demo cannot run workflows, upload documents or make infrastructure changes.

Recreate from the AgentSphere checkout after the isolated Compose stack is healthy:

1. Build the frontend in PowerShell with `$env:NEXT_PUBLIC_API_URL='/api/v1'; npm run build --workspace=@agentsphere/web`, then serve it with `npm exec --workspace=@agentsphere/web -- next start --hostname 127.0.0.1 --port 3218`.
2. Start `node scripts/demo-proxy.mjs`.
3. Run `cloudflared tunnel --no-autoupdate --url http://127.0.0.1:4218` and use the newly assigned URL. The URL expires when the tunnel process stops.

Permanent hosting was not provisioned. The confirmed Render workspace already uses its single free PostgreSQL slot and single free Redis-compatible Key Value slot for an older project. Neon reported four active projects on its Free plan, but an independent free Redis service and sufficient billing-safe Render usage remained unverified. No existing resources were changed.
