import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import request from 'supertest';
import { expect, it } from 'vitest';
import { prisma } from '@agentsphere/database';
dotenv.config({ path: new URL('../../../.env', import.meta.url) });
const { app } = await import('./index.js');

it('filters document and library ACLs, revoked and deleted records, and foreign tenants in both retrieval paths', async () => {
  const tenants = await prisma.tenant.findMany({ take: 2 });
  expect(tenants).toHaveLength(2);
  const user = await prisma.user.findFirstOrThrow({ where: { email: 'demo@agentsphere.local' } });
  const nonce = randomUUID();
  const libraries: string[] = [];
  const headers = (tenantId: string) => ({
    Authorization: 'Bearer ' + jwt.sign({ sub: user.id, tenantId, role: 'ORG_OWNER', sessionId: nonce },
      process.env.JWT_ACCESS_SECRET ?? 'agentsphere-development-access-secret', { issuer: 'agentsphere' }),
  });
  const path = (tenantId: string) => `/api/v1/tenants/${tenantId}/knowledge`;
  try {
    const createLibrary = async (tenantId: string, suffix: string) => {
      const library = await prisma.knowledgeBase.create({ data: { tenantId, slug: nonce + suffix, name: 'ACL fixture' } });
      libraries.push(library.id);
      return library.id;
    };
    const tenantId = tenants[0].id;
    const foreignId = tenants[1].id;
    const publicLibrary = await createLibrary(tenantId, '-public');
    const restrictedLibrary = await createLibrary(tenantId, '-restricted');
    const foreignLibrary = await createLibrary(foreignId, '-foreign');
    const upload = async (owner: string, knowledgeBaseId: string, title: string): Promise<string> => {
      const response = await request(app).post(path(owner) + '/documents').set(headers(owner)).send({
        knowledgeBaseId, title, sourceFilename: title + '.txt', mimeType: 'text/plain', content: nonce + ' ' + title,
      });
      expect(response.status, JSON.stringify(response.body)).toBe(201);
      return response.body.document.id;
    };
    const multipart = await request(app).post(path(tenantId) + '/documents').set(headers(tenantId))
      .field('knowledgeBaseId', publicLibrary)
      .attach('file', Buffer.from(nonce + ' visible'), 'visible.txt');
    expect(multipart.status, JSON.stringify(multipart.body)).toBe(201);
    const visible = multipart.body.document.id as string;
    const restrictedDoc = await upload(tenantId, publicLibrary, 'restricted document');
    const restrictedBase = await upload(tenantId, restrictedLibrary, 'restricted library');
    const revoked = await upload(tenantId, publicLibrary, 'revoked');
    const deleted = await upload(tenantId, publicLibrary, 'deleted');
    const foreign = await upload(foreignId, foreignLibrary, 'foreign');
    const acl = { accessScope: 'ROLE_RESTRICTED' as const, allowedRoles: ['AUDITOR'] };
    await prisma.knowledgeDocument.update({ where: { id: restrictedDoc }, data: acl });
    await prisma.knowledgeBase.update({ where: { id: restrictedLibrary }, data: acl });
    await request(app).post(path(tenantId) + '/documents/' + revoked + '/revoke').set(headers(tenantId)).expect(200);
    await request(app).delete(path(tenantId) + '/documents/' + deleted).set(headers(tenantId)).expect(204);
    for (const endpoint of ['search', 'vector-search']) {
      const result = await request(app).get(path(tenantId) + '/' + endpoint).set(headers(tenantId)).query({ q: nonce }).expect(200);
      const ids = result.body.results.map((row: { citation: { documentId: string } }) => row.citation.documentId);
      expect(ids).toContain(visible);
      for (const id of [restrictedDoc, restrictedBase, revoked, deleted, foreign]) expect(ids).not.toContain(id);
      await request(app).get(path(foreignId) + '/' + endpoint).set(headers(tenantId)).query({ q: nonce }).expect(403);
    }
  } finally {
    await prisma.knowledgeBase.deleteMany({ where: { id: { in: libraries } } });
  }
}, 30000);

it.each(['pdf', 'docx'])('extracts and indexes a real %s multipart file', async extension => {
  const tenant = await prisma.tenant.findFirstOrThrow({ where: { slug: 'apex-fintech' } });
  const user = await prisma.user.findUniqueOrThrow({ where: { email: 'demo@agentsphere.local' } });
  const nonce = 'fixture' + randomUUID().replaceAll('-', '');
  const library = await prisma.knowledgeBase.create({ data: { tenantId: tenant.id, slug: nonce, name: 'Upload fixture' } });
  try {
    const script = extension === 'pdf'
      ? 'from reportlab.pdfgen.canvas import Canvas; c=Canvas(buffer); c.drawString(72,720,text); c.save()'
      : 'from docx import Document; d=Document(); d.add_paragraph(text); d.save(buffer)';
    const file = execFileSync(process.env.KNOWLEDGE_PYTHON ?? 'python', ['-c',
      'import io, sys; buffer=io.BytesIO(); text=sys.argv[1]; ' + script + '; sys.stdout.buffer.write(buffer.getvalue())', nonce]);
    const token = jwt.sign({ sub: user.id, tenantId: tenant.id, role: 'ORG_OWNER' },
      process.env.JWT_ACCESS_SECRET ?? 'agentsphere-development-access-secret', { issuer: 'agentsphere' });
    const path = `/api/v1/tenants/${tenant.id}/knowledge`;
    const upload = await request(app).post(path + '/documents').auth(token, { type: 'bearer' })
      .field('knowledgeBaseId', library.id).attach('file', file, 'fixture.' + extension);
    expect(upload.status, JSON.stringify(upload.body)).toBe(201);
    const found = await request(app).get(path + '/vector-search').auth(token, { type: 'bearer' })
      .query({ q: nonce, knowledgeBaseId: library.id }).expect(200);
    expect(found.body.results).toEqual([expect.objectContaining({
      content: nonce, citation: expect.objectContaining({ documentId: upload.body.document.id }),
    })]);
  } finally {
    await prisma.knowledgeBase.delete({ where: { id: library.id } });
  }
}, 30000);
