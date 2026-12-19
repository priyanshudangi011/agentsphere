import { devices, expect, test } from '@playwright/test';

test.use({ ...devices['iPhone 13'], browserName: 'chromium', colorScheme: 'light' });

test('mobile landing, authentic sign-in, workspace navigation and sign-out', async ({ page }, info) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Build AI agents with control/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await page.screenshot({ path: info.outputPath('landing-mobile.png'), fullPage: true });
  await page.getByRole('link', { name: 'Open workspace' }).click();
  await page.getByLabel('Email').fill('owner@apex.agentsphere.local');
  await page.getByLabel('Password').fill('invalid-test-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('form').getByRole('alert')).toHaveText(/incorrect/i);
  await page.getByLabel('Password').fill(process.env.E2E_SEED_PASSWORD ?? 'AgentSphere#2026');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Organization overview' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Recent executions' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await page.screenshot({ path: info.outputPath('dashboard-mobile.png'), fullPage: true });
  await page.getByRole('link', { name: 'Execution monitoring' }).click();
  await expect(page.getByRole('heading', { name: 'Execution monitoring' })).toBeVisible();
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('agentsphere_access_token'))).toBeNull();
});
