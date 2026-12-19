import { expect, test } from '@playwright/test';

test('approves a sandbox ticket, resumes the execution and rejects approval replay', async ({page, request}) => {
  const api = 'http://127.0.0.1:4209/api/v1';
  const login = await request.post(api + '/auth/login', {data:{
    email:'owner@apex.agentsphere.local', password:process.env.E2E_SEED_PASSWORD ?? 'AgentSphere#2026',
  }});
  expect(login.status()).toBe(200);
  const identity = await login.json();
  const headers = { Authorization: 'Bearer ' + identity.accessToken };
  const tenant = api + '/tenants/' + identity.tenant.id;
  const title = 'Browser approval fixture ' + Date.now();
  const graph = {
    nodes:[
      {id:'start',type:'start',config:{}},
      {id:'ticket',type:'tool',config:{toolName:'create_approved_sandbox_ticket', args:{title,priority:'low',summary:'Synthetic browser approval.'}}},
      {id:'end',type:'end',config:{}},
    ],
    edges:[{source:'start',target:'ticket'},{source:'ticket',target:'end'}],
  };
  const created = await request.post(tenant + '/workflows', {headers,data:{name:title,slug:'approval-' + Date.now(),graph}});
  expect(created.status()).toBe(201);
  const workflow = await created.json();
  expect((await request.post(tenant + '/workflows/' + workflow.id + '/publish',{headers})).ok()).toBeTruthy();
  const queued = await request.post(tenant + '/executions',{headers,data:{workflowId:workflow.id}});
  expect(queued.status()).toBe(201);
  const { execution } = await queued.json();
  const pending = await request.post(tenant + '/executions/' + execution.id + '/run',{headers});
  expect(pending.status()).toBe(202);
  const { approvalId } = await pending.json();
  await page.addInitScript(({token,tenantId}) => {
    localStorage.setItem('agentsphere_access_token',token); localStorage.setItem('agentsphere_tenant_id',tenantId);
  }, {token:identity.accessToken,tenantId:identity.tenant.id});
  await page.goto('/approvals');
  const card = page.locator('article').filter({hasText:title});
  await card.getByRole('button',{name:'Approve',exact:true}).click();
  await expect(card).toContainText('APPROVED');
  await card.getByRole('button',{name:'Resume',exact:true}).click();
  await expect(card).toContainText('CONSUMED');
  await expect.poll(async () => {
    const response = await request.get(tenant + '/executions/' + execution.id,{headers});
    return (await response.json()).status;
  }).toBe('COMPLETED');
  const detail = await (await request.get(tenant + '/executions/' + execution.id,{headers})).json();
  expect(detail.checkpoints.filter((checkpoint:{nodeKey:string;phase:string}) => checkpoint.nodeKey === 'ticket' && checkpoint.phase === 'POST_STEP')).toHaveLength(1);
  const replay = await request.post(tenant + '/approvals/' + approvalId + '/resume',{headers});
  expect(replay.status()).toBe(409);
});
