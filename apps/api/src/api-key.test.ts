import { createHash, randomBytes } from 'node:crypto';
import dotenv from 'dotenv';
import request from 'supertest';
import { expect, it } from 'vitest';
import { prisma } from '@agentsphere/database';

dotenv.config({ path: new URL('../../../.env', import.meta.url) });
const { app } = await import('./index.js');

it('enforces key scope, tenant, expiration and revocation at runtime', async () => {
  const tenant = await prisma.tenant.findFirstOrThrow({ where: { slug: 'apex-fintech' } });
  const owner = await prisma.user.findUniqueOrThrow({ where: { email: 'owner@apex.agentsphere.local' } });
  const raw = 'as_' + randomBytes(24).toString('hex');
  const key = await prisma.scopedApiKey.create({ data: {
    tenantId: tenant.id, createdById: owner.id, name: 'Scope fixture', scopes: ['agents:read'],
    keyPrefix: raw.slice(0, 10), keyHash: createHash('sha256').update(raw).digest('hex'),
  } });
  const root = '/api/v1/tenants/' + tenant.id;
  try {
    await request(app).get(root + '/agents').auth(raw, { type: 'bearer' }).expect(200);
    await request(app).get(root + '/workflows').auth(raw, { type: 'bearer' }).expect(403);
    await request(app).post(root + '/api-keys').auth(raw, { type: 'bearer' }).expect(403);
    await request(app).get('/api/v1/tenants/foreign/agents').auth(raw, { type: 'bearer' }).expect(403);
    expect((await prisma.scopedApiKey.findUniqueOrThrow({ where: { id: key.id } })).lastUsedAt).toBeTruthy();
    await prisma.scopedApiKey.update({ where: { id: key.id }, data: { expiresAt: new Date(0) } });
    await request(app).get(root + '/agents').auth(raw, { type: 'bearer' }).expect(401);
    await prisma.scopedApiKey.update({ where: { id: key.id }, data: { expiresAt: null, revokedAt: new Date() } });
    await request(app).get(root + '/agents').auth(raw, { type: 'bearer' }).expect(401);
  } finally {
    await prisma.scopedApiKey.delete({ where: { id: key.id } });
  }
}, 30000);
