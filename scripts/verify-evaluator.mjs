import { chromium, expect } from '@playwright/test';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:4218');
const writes = process.argv.includes('--writes');
const roles = [
  ['Organization owner', 'Organization overview'],
  ['AI builder', 'Agent and workflow studio'],
  ['Workflow operator', 'Workflow operations'],
  ['Auditor', 'Audit overview'],
  ['Platform administrator', 'Platform administration'],
];
const headings = {
  '/agents':'Agents','/workflows':'Workflow library','/builder':'Node palette','/playground':'Saved conversations',
  '/knowledge':'Knowledge management','/executions':'Execution monitoring','/approvals':'Approval inbox',
  '/integrations':'Integrations','/usage':'Usage and budget','/team':'Team directory','/audit':'Audit log','/settings':'Settings and security',
};
const endpoints = { '/agents':'/agents','/workflows':'/workflows','/builder':'/workflows','/playground':'/playground',
  '/knowledge':'/knowledge/documents','/executions':'/executions','/approvals':'/approvals','/integrations':'/integrations',
  '/usage':'/budget','/team':'/team','/audit':'/audit','/settings':'/api-keys' };
const published = url => new URL(url,base).toString();
const browser = await chromium.launch();
let owner;
try {
  for (const [index,[role,heading]] of roles.entries()) {
    const context = await browser.newContext({ colorScheme:'dark',viewport:{width:1440,height:960} });
    const page = await context.newPage();
    await page.goto(published('/demo'));
    if (index === 0) await page.screenshot({path:'docs/screenshots/evaluator/role-selection.png'});
    await page.getByRole('radio',{name:new RegExp(role,'i')}).check();
    const mode = page.getByRole('checkbox',{name:/sandbox actions/i});
    if (await mode.count() && (!writes || index > 0)) await mode.uncheck();
    await page.getByRole('button',{name:/Enter evaluator workspace/}).click();
    await expect(page.getByRole('heading',{name:heading,exact:true})).toBeVisible({timeout:15000});
    await expect(page.getByRole('list',{name:'Execution activity by day'})).toBeVisible();
    await expect(page.getByText(/recent [1-9]\d* records|[1-9]\d* recent records/)).toBeVisible();
    await page.screenshot({path:'docs/screenshots/evaluator/role-'+index+'.png'});
    const links = await page.getByRole('navigation',{name:'Workspace'}).getByRole('link').evaluateAll(items=>items.map(link=>link.getAttribute('href')));
    for (const route of links) {
      const waiting = page.waitForResponse(response => {
        const path = new URL(response.url()).pathname;
        return path.startsWith('/api/v1/tenants/') && path.endsWith(endpoints[route]) && response.request().method() === 'GET';
      }, { timeout:15000 });
      await page.goto(published(route));
      await expect(page.getByRole('heading',{name:headings[route],exact:true})).toBeVisible();
      expect((await waiting).status(), role + ' · ' + route).toBe(200);
      await expect(page.getByRole('alert').filter({hasText:/\S/}),role + ' · ' + route).toHaveCount(0);
    }
    console.log(role + ': verified ' + links.length + ' navigation destinations');
    if (writes && index===0) owner=page; else await context.close();
  }
  if (owner) {
    const unique = 'Evaluator check ' + Date.now();
    await owner.goto(published('/agents'));
    await owner.getByLabel('Name',{exact:true}).fill(unique);
    await owner.getByLabel('Slug').fill(unique.toLowerCase().replaceAll(' ','-'));
    await owner.getByRole('button',{name:'Create agent'}).click();
    await expect(owner.locator('article').filter({hasText:unique})).toBeVisible();

    await owner.goto(published('/builder'));
    await owner.getByRole('button',{name:'Load ticket approval example'}).click();
    await owner.getByLabel('Workflow name').fill(unique);
    await owner.getByLabel('Ticket title').fill(unique);
    await owner.getByRole('button',{name:'Save draft'}).click();
    await expect(owner.getByRole('status')).toContainText('Draft version saved');
    await owner.getByRole('button',{name:'Publish',exact:true}).click();
    await expect(owner.getByRole('status')).toContainText('published');
    await owner.getByRole('button',{name:'Execute',exact:true}).click();
    await expect(owner.getByRole('status')).toContainText('AWAITING_APPROVAL');
    await owner.screenshot({path:'docs/screenshots/evaluator/workflow.png'});
    await owner.goto(published('/approvals'));
    const approval=owner.locator('article').filter({hasText:unique});
    await approval.getByRole('button',{name:'Approve',exact:true}).click();
    await expect(approval).toContainText('APPROVED');
    const resumedRun = owner.waitForResponse(response => new URL(response.url()).pathname.endsWith('/run') && response.request().method() === 'POST');
    await approval.getByRole('button',{name:'Resume',exact:true}).click();
    await expect(approval).toContainText('CONSUMED');
    const outcome = await resumedRun;
    expect(outcome.ok()).toBeTruthy();
    expect((await outcome.json()).status).toBe('COMPLETED');
    await owner.screenshot({path:'docs/screenshots/evaluator/approval.png'});

    await owner.goto(published('/knowledge'));
    const fixture = 'evaluator-fixture-' + Date.now();
    await owner.getByLabel('Document',{exact:true}).setInputFiles({name:fixture+'.txt',mimeType:'text/plain',buffer:Buffer.from(fixture+' synthetic indexing verification')});
    await owner.getByRole('button',{name:'Upload and index'}).click();
    await expect(owner.getByText('Document indexed and available in authorized search.')).toBeVisible();
    await owner.getByRole('textbox',{name:'Search knowledge'}).fill(fixture);
    await owner.getByRole('button',{name:'Search',exact:true}).click();
    await expect(owner.getByText(/authorized citations.*pgvector/)).toBeVisible();

    await owner.goto(published('/playground'));
    await owner.getByRole('button',{name:'New conversation'}).click();
    await owner.getByRole('textbox',{name:'Message'}).fill(fixture);
    await owner.getByRole('button',{name:'Send',exact:true}).click();
    await expect(owner.getByText(/Deterministic mock/).last()).toBeVisible();
    await owner.getByText(/Retrieved sources/).click();
    await expect(owner.getByText(fixture+'.txt',{exact:true})).toBeVisible();
    await owner.screenshot({path:'docs/screenshots/evaluator/playground.png'});
    const response = await owner.evaluate(async () => {
      const token = localStorage.getItem('agentsphere_access_token');
      const tenant = localStorage.getItem('agentsphere_tenant_id');
      const headers = {Authorization:'Bearer '+token,'Content-Type':'application/json'};
      return Promise.all([
        fetch('/api/v1/tenants/' + tenant + '/api-keys',{method:'POST',headers,body:'{}'}).then(item=>item.status),
        fetch('/api/v1/tenants/foreign/dashboard',{headers}).then(item=>item.status),
      ]);
    });
    expect(response).toEqual([403,403]);
    console.log('Permitted owner actions passed: create agent, save/publish/run, approve/resume, upload/search, mock chat/citation. Key issuance and cross-tenant access denied.');
  }
  const mobile = await browser.newPage({ viewport:{width:390,height:844}, isMobile:true, hasTouch:true });
  await mobile.goto(published('/demo'));
  await expect(mobile.getByRole('heading',{name:'Explore AgentSphere by role.'})).toBeVisible();
  expect(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await mobile.screenshot({path:'docs/screenshots/evaluator/mobile-role-picker.png'});
  console.log('Mobile evaluator role picker passed horizontal overflow check.');
} finally {
  await browser.close();
}
