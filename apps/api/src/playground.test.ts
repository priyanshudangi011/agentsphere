import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { expect, it, vi } from 'vitest';
import { prisma } from '@agentsphere/database';

dotenv.config({ path: new URL('../../../.env', import.meta.url) });
const { app } = await import('./index.js');

it('persists authenticated FastAPI mock replies and preserves history during an outage', async () => {
  const listener = createServer();
  await new Promise<void>(resolve => listener.listen(0, '127.0.0.1', resolve));
  const address = listener.address();
  if (!address || typeof address === 'string') throw new Error('Could not allocate a gateway port');
  await new Promise<void>(resolve => listener.close(() => resolve()));
  const gateway = spawn('python', ['-m', 'uvicorn', 'main:app', '--host', '127.0.0.1', '--port', String(address.port)], {
    cwd: fileURLToPath(new URL('../../../services/ai-gateway', import.meta.url)), stdio: 'ignore', windowsHide: true,
  });
  const origin = `http://127.0.0.1:${address.port}`;
  vi.stubEnv('MODEL_GATEWAY_URL', origin);
  vi.stubEnv('PLAYGROUND_MODEL_PROVIDER', 'mock');
  let threadId: string | undefined;
  try {
    let ready = false;
    for (let retry = 0; retry < 50 && !ready; retry++) {
      ready = await fetch(origin + '/healthz').then(response => response.ok, () => false);
      if (!ready) await delay(100);
    }
    expect(ready).toBe(true);
    const tenant = await prisma.tenant.findFirstOrThrow({ where: { slug: 'apex-fintech' } });
    const agent = await prisma.agent.findFirstOrThrow({ where: { tenantId: tenant.id } });
    const user = await prisma.user.findUniqueOrThrow({ where: { email: 'demo@agentsphere.local' } });
    const token = (sub: string) => jwt.sign({ sub, tenantId: tenant.id, role: 'ORG_OWNER' },
      process.env.JWT_ACCESS_SECRET ?? 'agentsphere-development-access-secret', { issuer: 'agentsphere' });
    const route = `/api/v1/tenants/${tenant.id}/playground`;
    await request(app).post(route).send({ agentId: agent.id, title: 'Gateway test' }).expect(401);
    const created = await request(app).post(route).auth(token(user.id), { type: 'bearer' })
      .send({ agentId: agent.id, title: 'Gateway test' }).expect(201);
    threadId = created.body.id;
    const messages = route + '/' + threadId + '/messages';
    await request(app).post(messages).auth(token('different-user'), { type: 'bearer' }).send({ content: 'Denied' }).expect(404);
    const reply = await request(app).post(messages).auth(token(user.id), { type: 'bearer' }).send({ content: 'Gateway smoke test' }).expect(201);
    expect(reply.body.data[1]).toMatchObject({ role: 'assistant', providerMode: 'mock',
      content: expect.stringContaining('Deterministic demo response: Gateway smoke test') });
    vi.stubEnv('MODEL_GATEWAY_URL', 'http://127.0.0.1:1');
    await request(app).post(messages).auth(token(user.id), { type: 'bearer' }).send({ content: 'Unavailable' }).expect(503);
    const history = await request(app).get(messages).auth(token(user.id), { type: 'bearer' }).expect(200);
    expect(history.body.data).toHaveLength(2);
    expect(history.body.data.map((message: { id: string }) => message.id).sort())
      .toEqual(reply.body.data.map((message: { id: string }) => message.id).sort());
  } finally {
    gateway.kill();
    vi.unstubAllEnvs();
    if (threadId) await prisma.playgroundSession.delete({ where: { id: threadId } });
  }
}, 30000);
