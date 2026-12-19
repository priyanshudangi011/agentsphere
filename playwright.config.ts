import { defineConfig, devices } from '@playwright/test';

const app = 'http://localhost:3209';
const api = 'http://127.0.0.1:4209';
export default defineConfig({
  testDir: 'e2e',
  use: { ...devices['Desktop Chrome'], baseURL: app },
  webServer: [
    { command: 'python -m uvicorn main:app --app-dir services/ai-gateway --host 127.0.0.1 --port 8209', url: 'http://127.0.0.1:8209/healthz' },
    { command: 'npm run start --workspace=@agentsphere/api', url: api + '/readyz',
      env: { PORT: '4209', CORS_ORIGIN: app, MODEL_GATEWAY_URL: 'http://127.0.0.1:8209', PLAYGROUND_MODEL_PROVIDER: 'mock' } },
    { command: 'npm exec --workspace=@agentsphere/web -- next dev --port 3209', url: app,
      env: { NEXT_PUBLIC_API_URL: api + '/api/v1' } },
  ],
});
