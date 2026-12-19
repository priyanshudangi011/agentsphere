import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app } from './index.js';

describe('AgentSphere API boundary', () => {
  it('serves liveness without database access', async () => {
    const response = await request(app).get('/healthz');
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
    expect(response.headers['x-correlation-id']).toBeTruthy();
  });

  it('rejects unauthenticated tenant resources', async () => {
    const response = await request(app).get('/api/v1/tenants/tenant-a/agents');
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('validates a reachable workflow graph', async () => {
    const response = await request(app).post('/api/v1/workflows/validate').send({
      nodes: [{ id: 'start', type: 'start' }, { id: 'end', type: 'end' }],
      edges: [{ source: 'start', target: 'end' }],
    });
    expect(response.status).toBe(200);
    expect(response.body.valid).toBe(true);
  });

  it('rejects an unreachable end node', async () => {
    const response = await request(app).post('/api/v1/workflows/validate').send({
      nodes: [{ id: 'start', type: 'start' }, { id: 'end', type: 'end' }], edges: [],
    });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_WORKFLOW');
  });

  it('rejects unauthenticated sandbox tool execution', async () => {
    const response = await request(app).post('/api/v1/tenants/tenant-a/tools/calculate_expression/execute').send({ executionId: 'exec-a', args: { expression: '1+1' } });
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
  });
});
