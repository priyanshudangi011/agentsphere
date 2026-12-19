import { expect, test } from '@playwright/test';

const prefix = 'http://127.0.0.1:4209/api/v1';
const roles = [
  ['owner@apex.agentsphere.local', 'Organization overview', true],
  ['builder@apex.agentsphere.local', 'Agent and workflow studio', true],
  ['operator@apex.agentsphere.local', 'Workflow operations', false],
  ['auditor@apex.agentsphere.local', 'Audit overview', false],
  ['platform-admin@agentsphere.local', 'Platform administration', false],
] as const;

for (const [email, heading, canBuild] of roles) {
  test(heading, async ({ page, request }, info) => {
    const login = await request.post(prefix + '/auth/login', {
      data: { email, password: process.env.E2E_SEED_PASSWORD ?? 'AgentSphere#2026' },
    });
    expect(login.ok()).toBeTruthy();
    const identity = await login.json();
    await page.addInitScript(({ token, tenant }) => {
      localStorage.setItem('agentsphere_access_token', token);
      localStorage.setItem('agentsphere_tenant_id', tenant);
    }, { token: identity.accessToken, tenant: identity.tenant.id });
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Tenant usage' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Workflow builder' })).toHaveCount(canBuild ? 1 : 0);
    await page.screenshot({ path: info.outputPath('dashboard.png'), fullPage: true });
    await page.getByRole('link', { name: 'Execution monitoring' }).click();
    await expect(page.getByRole('heading', { name: 'Execution monitoring' })).toBeVisible();
    const foreign = await request.get(prefix + '/tenants/foreign/dashboard', {
      headers: { Authorization: 'Bearer ' + identity.accessToken },
    });
    expect(foreign.status()).toBe(403);
  });
}
