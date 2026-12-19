import { expect, test } from '@playwright/test';

test('renders the authenticated route inventory in Chromium', async ({page}, info) => {
  await page.goto('/');
  await expect(page.getByRole('heading', {name:/Build AI agents with control/})).toBeVisible();
  await page.screenshot({path:info.outputPath('landing.png')});
  await page.getByRole('link', {name:'Open workspace'}).click();
  await expect(page.getByRole('heading', {name:'Sign in'})).toBeVisible();
  await page.screenshot({path:info.outputPath('login.png')});
  await page.getByLabel('Email').fill('owner@apex.agentsphere.local');
  await page.getByLabel('Password').fill(process.env.E2E_SEED_PASSWORD ?? 'AgentSphere#2026');
  await page.getByRole('button', {name:'Sign in'}).click();
  await expect(page.getByRole('heading', {name:'Organization overview'})).toBeVisible();
  const views = [
    ['/dashboard', 'Organization overview'], ['/agents', 'Create an agent'], ['/builder', 'Node palette'],
    ['/playground', 'Saved conversations'], ['/knowledge', 'Upload a document'], ['/executions', 'Execution monitoring'],
    ['/approvals', 'Approval inbox'], ['/usage', 'Monthly budget'], ['/settings', 'Scoped API keys'],
  ] as const;
  for (const [route, heading] of views) {
    await page.goto(route);
    await expect(page.getByRole('heading', { name: heading, exact:true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({path:info.outputPath(route.slice(1) + '.png')});
  }
  await page.goto('/demo');
  await expect(page.getByRole('heading', {name:'Sign in'})).toBeVisible();
});
