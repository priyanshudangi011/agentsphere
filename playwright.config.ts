import { defineConfig, devices } from '@playwright/test';

const app = 'http://localhost:3209';
const api = 'http://127.0.0.1:4209';
export default defineConfig({
  testDir: 'e2e',
  use: { ...devices['Desktop Chrome'], baseURL: app },
  webServer: [
    { command: 'npm run start --workspace=@agentsphere/api', url: api + '/readyz',
      env: { PORT: '4209', CORS_ORIGIN: app } },
    { command: 'npm exec --workspace=@agentsphere/web -- next dev --port 3209', url: app,
      env: { NEXT_PUBLIC_API_URL: api + '/api/v1' } },
  ],
});
