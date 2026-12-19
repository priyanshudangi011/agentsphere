// @ts-nocheck
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
dotenv.config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });
import express, { type NextFunction, type Request, type Response } from 'express';
import { parseKnowledgeUpload } from './knowledge-upload.js';
import { openApiDocument } from './openapi.js';
import cors from 'cors';
import helmet from 'helmet';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomUUID, createHash, randomBytes, createCipheriv } from 'node:crypto';
import { z } from 'zod';
import { prisma, RoleSlug, MembershipStatus, VersionStatus, ApprovalStatus, ExecutionStatus, StepStatus, ReservationStatus, computeDeterministicEmbedding, formatPgVector } from '@agentsphere/database';

const app = express();
const port = Number(process.env.PORT ?? 4000);
const accessSecret = process.env.JWT_ACCESS_SECRET ?? 'agentsphere-development-access-secret';
const refreshSecret = process.env.JWT_REFRESH_SECRET ?? 'agentsphere-development-refresh-secret';
app.disable('x-powered-by'); app.use(helmet());
app.use(cors({ origin: (process.env.CORS_ORIGIN ?? 'http://localhost:3000').split(','), credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use((req, res, next) => { res.setHeader('x-correlation-id', req.header('x-correlation-id')?.slice(0, 128) || randomUUID()); next(); });
type Claims = { sub: string; tenantId: string; role: RoleSlug; sessionId: string };
type ContextRequest = Request & { auth?: Claims };
const tokenHash = (value: string) => createHash('sha256').update(value).digest('hex');
const encryptionKey = () => { const raw = process.env.MASTER_ENCRYPTION_KEY ?? ''; if (!/^[0-9a-fA-F]{64}$/.test(raw)) throw new Error('MASTER_ENCRYPTION_KEY must be 32-byte hex'); return Buffer.from(raw, 'hex'); };
const encryptSecret = (value: string, tenantId: string) => { const iv = randomBytes(12); const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv); cipher.setAAD(Buffer.from(`agentsphere:${tenantId}:v1`)); const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]); return { ciphertext: ciphertext.toString('base64'), iv: iv.toString('base64'), authTag: cipher.getAuthTag().toString('base64') }; };
const signAccess = (claims: Claims) => jwt.sign(claims, accessSecret, { expiresIn: '15m', issuer: 'agentsphere' });
const signRefresh = (claims: Claims) => jwt.sign(claims, refreshSecret, { expiresIn: '7d', issuer: 'agentsphere' });
const fail = (res: Response, status: number, code: string, message: string) => res.status(status).json({ error: { code, message } });
app.use((req: ContextRequest, res: Response, next: NextFunction) => {
  if (['POST','PATCH','PUT','DELETE'].includes(req.method)) res.once('finish', () => {
    const scope = req.auth;
    const parts = typeof req.route?.path === 'string' ? req.route.path.split('/') : [];
    if (!scope || res.statusCode >= 400 || parts[3] !== 'tenants') return;
    const resourceType = parts[5];
    if (!['agents','workflows','executions','approvals','knowledge','playground','budget','api-keys'].includes(resourceType)) return;
    const action = [req.method.toLowerCase(), resourceType, ...parts.slice(6).filter(part => !part.startsWith(':'))].join('.');
    void prisma.auditLog.create({ data: { tenantId: scope.tenantId, actorUserId: scope.sub,
      actorType: 'user', action, resourceType } }).catch(() => undefined);
  });
  next();
});
const scopeByRoute = new Map<string, string>([
  ['/agents', 'agents:read'],
  ['/workflows', 'workflows:read'],
  ['/workflows/:id', 'workflows:read'],
  ['/executions', 'executions:read'],
  ['/knowledge/search', 'knowledge:read'],
  ['/knowledge/vector-search', 'knowledge:read'],
  ['/knowledge/documents', 'knowledge:read'],
].map(([path, scope]) => ['GET /api/v1/tenants/:tenantId' + path, scope]));

const auth = async (req: ContextRequest, res: Response, next: NextFunction) => {
  const value = req.header('authorization');
  if (!value?.startsWith('Bearer ')) return fail(res, 401, 'UNAUTHENTICATED', 'Bearer access token required');
  const credential = value.slice(7);
  if (!credential.startsWith('as_')) {
    try { req.auth = jwt.verify(credential, accessSecret, { issuer: 'agentsphere' }) as Claims; }
    catch { return fail(res, 401, 'INVALID_TOKEN', 'Access token is invalid or expired'); }
    return next();
  }
  if (!/^as_[a-f0-9]{48}$/.test(credential)) return fail(res, 401, 'INVALID_API_KEY', 'API key is invalid');
  try {
    const key = await prisma.scopedApiKey.findUnique({
      where: { keyHash: tokenHash(credential) }, include: { createdBy: { select: { isActive: true } } },
    });
    if (!key || key.revokedAt || (key.expiresAt && key.expiresAt <= new Date()) || !key.createdBy.isActive) {
      return fail(res, 401, 'INVALID_API_KEY', 'API key is invalid or expired');
    }
    const scope = scopeByRoute.get(req.method + ' ' + req.route.path);
    if (!scope || !key.scopes.includes(scope)) return fail(res, 403, 'API_KEY_SCOPE_REQUIRED', 'API key is not authorized for this operation');
    if (req.params.tenantId !== key.tenantId) return fail(res, 403, 'TENANT_BOUNDARY', 'Cross-tenant access is forbidden');
    const membership = await prisma.membership.findUnique({
      where: { tenantId_userId: { tenantId: key.tenantId, userId: key.createdById } }, include: { role: true },
    });
    if (membership?.status !== MembershipStatus.ACTIVE) return fail(res, 401, 'INVALID_API_KEY', 'API key is invalid');
    await prisma.scopedApiKey.update({ where: { id: key.id }, data: { lastUsedAt: new Date() } });
    req.auth = { sub: key.createdById, tenantId: key.tenantId, role: membership.role.slug, sessionId: key.id };
    next();
  } catch (error) { next(error); }
};
const roles = (...allowed: RoleSlug[]) => (req: ContextRequest, res: Response, next: NextFunction) => req.auth && allowed.includes(req.auth.role) ? next() : fail(res, 403, 'FORBIDDEN', 'Role is not permitted for this action');
const tenantParam = (req: ContextRequest, res: Response, next: NextFunction) => req.params.tenantId === req.auth?.tenantId ? next() : fail(res, 403, 'TENANT_BOUNDARY', 'Cross-tenant access is forbidden');
const normalizeSnapshot = (value: unknown) => { const graph = value as { nodes?: Array<Record<string, unknown>>; edges?: Array<Record<string, unknown>> }; if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) throw new Error('INVALID_SNAPSHOT'); const seen = new Set<string>(); const nodes = graph.nodes.map(node => { const id = node.id; const key = node.key; if (id !== undefined && key !== undefined && String(id) !== String(key)) throw new Error('AMBIGUOUS_NODE_IDENTIFIER'); const canonical = String(id ?? key ?? ''); if (!canonical || seen.has(canonical)) throw new Error('AMBIGUOUS_NODE_IDENTIFIER'); seen.add(canonical); return { ...node, id: canonical }; }); return { nodes, edges: graph.edges.map(edge => ({ ...edge, source: String(edge.source ?? ''), target: String(edge.target ?? '') })) }; };
const sandboxTool = (name: string, args: Record<string, unknown>) => { if (name === 'calculate_expression') { const expression = z.string().regex(/^[0-9+\-*/(). %]+$/).max(200).parse(args.expression); if (/\*\*|\/\//.test(expression)) throw new Error('UNSAFE_EXPRESSION'); const value = Function(`"use strict"; return (${expression})`)(); if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('INVALID_RESULT'); return { value }; } if (name === 'lookup_sandbox_order') { const orderId = z.string().regex(/^ORD-[0-9]{4,}$/).parse(args.orderId); return { orderId, status: 'SANDBOX_CONFIRMED', amountMicrocents: 1250000, eligibleForReview: true }; } if (name === 'draft_support_reply') { const message = z.string().min(1).max(2000).parse(args.message); return { draft: `Sandbox support draft: ${message}` }; } throw new Error('UNSUPPORTED_TOOL'); };
app.use(async (req: ContextRequest, res, next) => { if (!req.path.endsWith('/run') || req.method !== 'POST') return next(); const match = req.path.match(/\/tenants\/([^/]+)\/executions\/([^/]+)\/run$/); if (!req.auth) { try { const bearer = req.header('authorization')?.replace(/^Bearer\s+/, ''); if (bearer) req.auth = jwt.verify(bearer, accessSecret, { issuer: 'agentsphere' }) as Claims; } catch { return fail(res, 401, 'INVALID_TOKEN', 'Access token is invalid or expired'); } } if (!match || !req.auth || match[1] !== req.auth.tenantId) return next(); try { const execution = await prisma.execution.findFirst({ where: { id: match[2], tenantId: req.auth.tenantId } }); if (execution?.workflowSnapshotJson) { const canonical = normalizeSnapshot(execution.workflowSnapshotJson); if (JSON.stringify(canonical) !== JSON.stringify(execution.workflowSnapshotJson)) await prisma.execution.update({ where: { id: execution.id }, data: { workflowSnapshotJson: canonical } }); } next(); } catch (error) { if (error instanceof Error && error.message === 'AMBIGUOUS_NODE_IDENTIFIER') return fail(res, 409, 'AMBIGUOUS_NODE_IDENTIFIER', 'Workflow snapshot contains conflicting or duplicate node identifiers'); return fail(res, 400, 'INVALID_SNAPSHOT', 'Workflow snapshot is invalid'); } });

app.get('/healthz', (_req, res) => res.json({ status: 'ok', service: 'agentsphere-api' }));
const evaluatorMode = process.env.AGENTSPHERE_EVALUATOR_MODE === '1';
if (evaluatorMode && (new URL(process.env.DATABASE_URL ?? 'postgres://localhost/').pathname !== '/agentsphere_evaluator'
  || !process.env.JWT_ACCESS_SECRET || !process.env.JWT_REFRESH_SECRET || !['127.0.0.1','localhost','::1'].includes(process.env.API_HOST ?? '127.0.0.1'))) {
  throw new Error('Evaluator API requires its dedicated database, independent JWT secrets and a loopback listener');
}
app.get('/readyz', async (_req, res) => {
  try {
    const [row] = await prisma.$queryRaw`SELECT current_database() AS name`;
    if (evaluatorMode && row.name !== 'agentsphere_evaluator') return fail(res, 503, 'NOT_READY', 'Evaluator database is unavailable');
    res.json({ status: 'ready', database: 'ok', ...(evaluatorMode ? { evaluator: true } : {}) });
  } catch { fail(res, 503, 'NOT_READY', 'Database is unavailable'); }
});
app.get('/api/v1', (_req, res) => res.json({ name: 'AgentSphere API', version: 'v1', docs: '/api/v1/openapi.json' }));
app.get('/api/v1/openapi.json', (_req, res) => res.json(openApiDocument()));
const loginSchema = z.object({ email: z.string().email(), password: z.string().min(8), tenantId: z.string().optional() });
app.post('/api/v1/auth/login', async (req, res, next) => { try { const input = loginSchema.parse(req.body); const user = await prisma.user.findUnique({ where: { email: input.email }, include: { memberships: { where: { status: MembershipStatus.ACTIVE }, include: { role: true, tenant: true } } } }); if (!user || !user.isActive || !(await bcrypt.compare(input.password, user.passwordHash))) return fail(res, 401, 'INVALID_CREDENTIALS', 'Email or password is incorrect'); const membership = user.memberships.find(m => !input.tenantId || m.tenantId === input.tenantId); if (!membership) return fail(res, 403, 'NO_MEMBERSHIP', 'User has no active membership in this tenant'); const session = await prisma.session.create({ data: { tenantId: membership.tenantId, userId: user.id, expiresAt: new Date(Date.now() + 7 * 86400000) } }); const claims: Claims = { sub: user.id, tenantId: membership.tenantId, role: membership.role.slug, sessionId: session.id }; const refresh = signRefresh(claims); await prisma.refreshToken.create({ data: { tenantId: membership.tenantId, userId: user.id, sessionId: session.id, familyId: session.id, tokenHash: tokenHash(refresh), expiresAt: new Date(Date.now() + 7 * 86400000) } }); await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } }); res.json({ accessToken: signAccess(claims), refreshToken: refresh, user: { id: user.id, email: user.email, name: user.name }, tenant: { id: membership.tenantId, slug: membership.tenant.slug, name: membership.tenant.name }, role: membership.role.slug }); } catch (e) { next(e); } });
app.post('/api/v1/auth/refresh', async (req, res) => { try { const token = z.string().min(20).parse(req.body?.refreshToken); const claims = jwt.verify(token, refreshSecret, { issuer: 'agentsphere' }) as Claims; const old = await prisma.refreshToken.findUnique({ where: { tokenHash: tokenHash(token) } }); if (!old || old.usedAt || old.revokedAt || old.expiresAt < new Date()) return fail(res, 401, 'REFRESH_REUSE', 'Refresh token is invalid or already used'); const nextToken = signRefresh(claims); await prisma.$transaction(async tx => { await tx.refreshToken.update({ where: { id: old.id }, data: { usedAt: new Date() } }); await tx.refreshToken.create({ data: { tenantId: claims.tenantId, userId: claims.sub, sessionId: claims.sessionId, familyId: old.familyId, tokenHash: tokenHash(nextToken), expiresAt: new Date(Date.now() + 7 * 86400000) } }); }); res.json({ accessToken: signAccess(claims), refreshToken: nextToken }); } catch { fail(res, 401, 'INVALID_REFRESH', 'Refresh token is invalid or expired'); } });
app.get('/api/v1/auth/me', auth, async (req: ContextRequest, res, next) => {
  try {
    const [user, tenant] = await Promise.all([
      prisma.user.findUnique({ where: { id: req.auth!.sub }, select: { id: true, email: true, name: true, isPlatformAdmin: true } }),
      prisma.tenant.findUnique({ where: { id: req.auth!.tenantId }, select: { id: true, name: true, slug: true } }),
    ]);
    res.json({ user, tenant, tenantId: req.auth!.tenantId, role: req.auth!.role });
  } catch (error) { next(error); }
});
app.get('/api/v1/tenants/:tenantId/secrets', auth, tenantParam, roles(RoleSlug.ORG_OWNER, RoleSlug.PLATFORM_ADMIN), async (req: ContextRequest, res, next) => { try { const data = await prisma.encryptedSecret.findMany({ where: { tenantId: req.auth!.tenantId }, select: { id: true, name: true, purpose: true, maskedPreview: true, keyVersion: true, revokedAt: true, createdAt: true, rotatedAt: true } }); res.json({ data }); } catch (e) { next(e); } });
app.post('/api/v1/tenants/:tenantId/secrets', auth, tenantParam, roles(RoleSlug.ORG_OWNER), async (req: ContextRequest, res, next) => { try { const body = z.object({ name: z.string().min(2), purpose: z.string().min(2), value: z.string().min(1).max(10000) }).parse(req.body); const encrypted = encryptSecret(body.value, req.auth!.tenantId); const secret = await prisma.encryptedSecret.create({ data: { tenantId: req.auth!.tenantId, name: body.name, purpose: body.purpose, ...encrypted, maskedPreview: `${body.value.slice(0, 3)}••••${body.value.slice(-2)}`, createdById: req.auth!.sub } }); res.status(201).json({ id: secret.id, name: secret.name, purpose: secret.purpose, maskedPreview: secret.maskedPreview, keyVersion: secret.keyVersion }); } catch (e) { next(e); } });
app.post('/api/v1/tenants/:tenantId/api-keys', auth, tenantParam, roles(RoleSlug.ORG_OWNER), async (req: ContextRequest, res, next) => { try { const body = z.object({ name: z.string().min(2), scopes: z.array(z.string().min(1)).min(1), expiresAt: z.coerce.date().optional() }).parse(req.body); const raw = `as_${randomBytes(24).toString('hex')}`; const key = await prisma.scopedApiKey.create({ data: { tenantId: req.auth!.tenantId, createdById: req.auth!.sub, name: body.name, scopes: body.scopes, expiresAt: body.expiresAt, keyPrefix: raw.slice(0, 10), keyHash: tokenHash(raw) } }); res.status(201).json({ id: key.id, name: key.name, keyPrefix: key.keyPrefix, scopes: key.scopes, expiresAt: key.expiresAt, apiKey: raw }); } catch (e) { next(e); } });
app.get('/api/v1/tenants/:tenantId/api-keys', auth, tenantParam, roles(RoleSlug.ORG_OWNER, RoleSlug.AUDITOR), async (req: ContextRequest, res, next) => { try { res.json({ data: await prisma.scopedApiKey.findMany({ where: { tenantId: req.auth!.tenantId }, select: { id: true, name: true, keyPrefix: true, scopes: true, expiresAt: true, revokedAt: true, createdAt: true } }) }); } catch (e) { next(e); } });
app.delete('/api/v1/tenants/:tenantId/api-keys/:id', auth, tenantParam, roles(RoleSlug.ORG_OWNER), async (req: ContextRequest, res, next) => { try { await prisma.scopedApiKey.updateMany({ where: { id: String(req.params.id), tenantId: req.auth!.tenantId }, data: { revokedAt: new Date() } }); res.status(204).send(); } catch (e) { next(e); } });
app.post('/api/v1/tenants/:tenantId/tools/:name/execute', auth, tenantParam, roles(RoleSlug.ORG_OWNER, RoleSlug.AI_BUILDER, RoleSlug.WORKFLOW_OPERATOR), async (req: ContextRequest, res, next) => { try { const body = z.object({ executionId: z.string(), args: z.record(z.string(), z.unknown()).default({}) }).parse(req.body); const tool = await prisma.toolDefinition.findFirst({ where: { tenantId: req.auth!.tenantId, name: req.params.name, isEnabled: true } }); const membership = await prisma.membership.findUnique({ where: { tenantId_userId: { tenantId: req.auth!.tenantId, userId: req.auth!.sub } } }); const permission = tool && membership ? await prisma.toolPermission.findFirst({ where: { tenantId: req.auth!.tenantId, toolId: tool.id, roleId: membership.roleId, canExecute: true } }) : null; if (!tool || !permission) return fail(res, 403, 'TOOL_NOT_AUTHORIZED', 'Tool is not authorized for this role'); if (tool.requiresApproval) return fail(res, 409, 'APPROVAL_REQUIRED', 'Consequential tools must resume from an approved request'); const argsHash = tokenHash(JSON.stringify(body.args)); const previous = await prisma.toolCall.findFirst({ where: { tenantId: req.auth!.tenantId, executionId: body.executionId, toolName: tool.name, argsHash, status: 'EXECUTED' } }); if (previous) return res.json({ idempotent: true, toolCall: previous }); const output = sandboxTool(tool.name, body.args); const receipt = await prisma.toolCall.create({ data: { tenantId: req.auth!.tenantId, executionId: body.executionId, toolId: tool.id, toolName: tool.name, stepIndex: 0, argsJson: JSON.parse(JSON.stringify(body.args)), argsHash, outputJson: output, status: 'EXECUTED' } }); res.json({ idempotent: false, toolCall: receipt }); } catch (e) { if (e instanceof Error && ['UNSUPPORTED_TOOL', 'UNSAFE_EXPRESSION', 'INVALID_RESULT'].includes(e.message)) return fail(res, 400, e.message, 'Sandbox tool input or adapter rejected'); next(e); } });
const workflow = z.object({ nodes: z.array(z.object({ id: z.string().min(1), type: z.enum(['start','user_input','prompt','model','knowledge_retrieval','condition','tool','approval','transform','response','end']), config: z.record(z.string(), z.unknown()).default({}) })).min(2), edges: z.array(z.object({ source: z.string(), target: z.string() })) });
function validateGraph(input: unknown) { const parsed = workflow.safeParse(input); if (!parsed.success) return { error: parsed.error.flatten() }; const { nodes, edges } = parsed.data; const ids = new Set(nodes.map(n => n.id)); if (ids.size !== nodes.length || edges.some(e => !ids.has(e.source) || !ids.has(e.target))) return { error: 'Invalid node ids or edges' }; const starts = nodes.filter(n => n.type === 'start'), ends = nodes.filter(n => n.type === 'end'); if (starts.length !== 1 || ends.length < 1) return { error: 'Exactly one start and at least one end are required' }; const reachable = new Set([starts[0].id]); for (let changed = true; changed;) { changed = false; for (const e of edges) if (reachable.has(e.source) && !reachable.has(e.target)) { reachable.add(e.target); changed = true; } } if (ends.some(n => !reachable.has(n.id))) return { error: 'Every end must be reachable from start' }; return { graph: parsed.data }; }
app.post('/api/v1/workflows/validate', (req, res) => { const result = validateGraph(req.body); return 'error' in result ? fail(res, 400, 'INVALID_WORKFLOW', String(result.error)) : res.json({ valid: true, nodeCount: result.graph.nodes.length, edgeCount: result.graph.edges.length }); });
app.get('/api/v1/tenants/:tenantId/agents', auth, tenantParam, async (req: ContextRequest, res, next) => { try { res.json({ data: await prisma.agent.findMany({ where: { tenantId: req.auth!.tenantId }, include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } }, orderBy: { updatedAt: 'desc' } }) }); } catch (e) { next(e); } });
app.get('/api/v1/tenants/:tenantId/knowledge/search', auth, tenantParam, async (req: ContextRequest, res, next) => { try { const query = z.string().min(2).max(500).parse(req.query.q); const terms = query.toLowerCase().split(/\s+/).filter(Boolean); const chunks = await prisma.knowledgeChunk.findMany({ where: { tenantId: req.auth!.tenantId, isRevoked: false, knowledgeBase: { isActive: true, OR: [{ accessScope: 'PUBLIC_IN_TENANT' }, { accessScope: 'ROLE_RESTRICTED', allowedRoles: { has: req.auth!.role } }] }, document: { revokedAt: null, deletedAt: null, status: { notIn: ['REVOKED', 'DELETED'] }, OR: [{ accessScope: 'PUBLIC_IN_TENANT' }, { accessScope: 'ROLE_RESTRICTED', allowedRoles: { has: req.auth!.role } }] } }, include: { knowledgeBase: true, document: { select: { id: true, title: true } } }, take: 500 }); const results = chunks.filter(chunk => chunk.knowledgeBase.accessScope === 'PUBLIC_IN_TENANT' || (chunk.knowledgeBase.accessScope === 'ROLE_RESTRICTED' && chunk.knowledgeBase.allowedRoles.includes(req.auth!.role))).map(chunk => { const haystack = chunk.content.toLowerCase(); const score = terms.reduce((n, term) => n + (haystack.includes(term) ? 1 : 0), 0) / Math.max(terms.length, 1); return { score, content: chunk.content, citation: { documentId: chunk.document.id, title: chunk.document.title, chunkId: chunk.id, knowledgeBaseId: chunk.knowledgeBaseId } }; }).filter(item => item.score > 0).sort((a, b) => b.score - a.score).slice(0, 10); res.json({ query, results, provider: 'persistent-postgres-tenant-acl', simulatedEmbedding: true }); } catch (e) { next(e); } });
async function retrieveKnowledge(query: string, kb: string | null, claims: Claims) {
  const vector = formatPgVector(computeDeterministicEmbedding(query));
  const rows = await prisma.$queryRawUnsafe<Array<{ chunkId: string; content: string; score: number; documentId: string; title: string; knowledgeBaseId: string }>>(`SELECT kc.id AS "chunkId", kc.content, (1 - (e.vector <=> $1::vector)) AS score, kd.id AS "documentId", kd.title, kc."knowledgeBaseId" FROM "Embedding" e JOIN "KnowledgeChunk" kc ON kc."tenantId" = e."tenantId" AND kc.id = e."chunkId" JOIN "KnowledgeDocument" kd ON kd."tenantId" = kc."tenantId" AND kd.id = kc."documentId" JOIN "KnowledgeBase" kb ON kb."tenantId" = kc."tenantId" AND kb.id = kc."knowledgeBaseId" WHERE kc."tenantId" = $2 AND kc."isRevoked" = false AND kd.status NOT IN ('REVOKED','DELETED') AND kd."revokedAt" IS NULL AND kd."deletedAt" IS NULL AND (kd."accessScope" = 'PUBLIC_IN_TENANT' OR (kd."accessScope" = 'ROLE_RESTRICTED' AND kd."allowedRoles" @> ARRAY[$4]::text[])) AND kb."isActive" = true AND ($3::text IS NULL OR kc."knowledgeBaseId" = $3) AND (kb."accessScope" = 'PUBLIC_IN_TENANT' OR (kb."accessScope" = 'ROLE_RESTRICTED' AND kb."allowedRoles" @> ARRAY[$4]::text[])) ORDER BY e.vector <=> $1::vector LIMIT 10`, vector, claims.tenantId, kb, claims.role); 
  return rows.map(row => ({ score: Number(row.score), content: row.content, citation: { documentId: row.documentId, title: row.title, chunkId: row.chunkId, knowledgeBaseId: row.knowledgeBaseId } }));
}
app.get('/api/v1/tenants/:tenantId/knowledge/vector-search', auth, tenantParam, async (req: ContextRequest, res, next) => { try { const query = z.string().min(2).max(500).parse(req.query.q); const kb = req.query.knowledgeBaseId ? String(req.query.knowledgeBaseId) : null; res.json({ query, results: await retrieveKnowledge(query, kb, req.auth!), provider: 'pgvector', acl: 'tenant-and-role-sql-filtered' }); } catch (e) { next(e); } });
app.post('/api/v1/tenants/:tenantId/agents', auth, tenantParam, roles(RoleSlug.ORG_OWNER, RoleSlug.AI_BUILDER), async (req: ContextRequest, res, next) => { try { const body = z.object({ slug: z.string().regex(/^[a-z0-9-]+$/), name: z.string().min(2), description: z.string().default(''), category: z.string().default('general') }).parse(req.body); const agent = await prisma.agent.create({ data: { tenantId: req.auth!.tenantId, ...body } }); res.status(201).json(agent); } catch (e) { next(e); } });
app.get('/api/v1/tenants/:tenantId/workflows', auth, tenantParam, async (req: ContextRequest, res, next) => { try { res.json({ data: await prisma.workflow.findMany({ where: { tenantId: req.auth!.tenantId }, include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } }, orderBy: { updatedAt: 'desc' } }) }); } catch (e) { next(e); } });
app.get('/api/v1/tenants/:tenantId/workflows/:id', auth, tenantParam, async (req: ContextRequest, res, next) => { try { const workflow = await prisma.workflow.findFirst({ where: { id: String(req.params.id), tenantId: req.auth!.tenantId }, include: { versions: { orderBy: { versionNumber: 'desc' } } } }); if (!workflow) return fail(res, 404, 'WORKFLOW_NOT_FOUND', 'Workflow not found'); res.json(workflow); } catch (e) { next(e); } });
app.post('/api/v1/tenants/:tenantId/workflows', auth, tenantParam, roles(RoleSlug.ORG_OWNER, RoleSlug.AI_BUILDER), async (req: ContextRequest, res, next) => { try { const body = z.object({ slug: z.string().regex(/^[a-z0-9-]+$/), name: z.string().min(2), description: z.string().optional(), graph: z.unknown() }).parse(req.body); const result = validateGraph(body.graph); if ('error' in result) return fail(res, 400, 'INVALID_WORKFLOW', String(result.error)); const wf = await prisma.workflow.create({ data: { tenantId: req.auth!.tenantId, slug: body.slug, name: body.name, description: body.description, versions: { create: { versionNumber: 1, graphJson: JSON.parse(JSON.stringify(result.graph)), isValid: true, status: VersionStatus.DRAFT, createdById: req.auth!.sub } } }, include: { versions: true } }); res.status(201).json(wf); } catch (e) { next(e); } });
app.post('/api/v1/tenants/:tenantId/workflows/:id/versions', auth, tenantParam, roles(RoleSlug.ORG_OWNER, RoleSlug.AI_BUILDER), async (req: ContextRequest, res, next) => {
  try {
    const result = validateGraph(req.body?.graph);
    if ('error' in result) return fail(res, 400, 'INVALID_WORKFLOW', String(result.error));
    const tenantId = req.auth!.tenantId;
    const workflowId = String(req.params.id);
    const saved = await prisma.$transaction(async tx => {
      const lock = await tx.$queryRaw`SELECT id FROM "Workflow" WHERE id = ${workflowId} AND "tenantId" = ${tenantId} FOR UPDATE`;
      if (!lock.length) return null;
      const previous = await tx.workflowVersion.findFirst({ where: { workflowId, tenantId }, orderBy: { versionNumber: 'desc' } });
      await tx.workflowVersion.create({ data: { tenantId, workflowId, versionNumber: (previous?.versionNumber ?? 0) + 1,
        graphJson: result.graph, isValid: true, status: VersionStatus.DRAFT, createdById: req.auth!.sub } });
      return tx.workflow.findFirstOrThrow({ where: { id: workflowId, tenantId },
        include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } } });
    });
    if (!saved) return fail(res, 404, 'WORKFLOW_NOT_FOUND', 'Workflow not found');
    res.status(201).json(saved);
  } catch (error) { next(error); }
});
app.post('/api/v1/tenants/:tenantId/workflows/:id/publish', auth, tenantParam, roles(RoleSlug.ORG_OWNER, RoleSlug.AI_BUILDER), async (req: ContextRequest, res, next) => { try { const result = await prisma.$transaction(async tx => { const workflow = await tx.workflow.findFirst({ where: { id: String(req.params.id), tenantId: req.auth!.tenantId }, include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } } }); const version = workflow?.versions[0]; if (!workflow || !version || !version.isValid) throw new Error('WORKFLOW_NOT_VALID'); await tx.workflowVersion.updateMany({ where: { workflowId: workflow.id, tenantId: req.auth!.tenantId, status: VersionStatus.PUBLISHED }, data: { status: VersionStatus.ARCHIVED } }); const published = await tx.workflowVersion.update({ where: { id: version.id }, data: { status: VersionStatus.PUBLISHED, publishedAt: new Date() } }); await tx.workflow.update({ where: { id: workflow.id }, data: { publishedVersionId: published.id } }); return published; }); res.json({ published: true, version: result }); } catch (e) { if (e instanceof Error && e.message === 'WORKFLOW_NOT_VALID') return fail(res, 409, 'WORKFLOW_NOT_VALID', 'Only a valid workflow version can be published'); next(e); } });
app.post('/api/v1/tenants/:tenantId/executions', auth, tenantParam, roles(RoleSlug.ORG_OWNER, RoleSlug.WORKFLOW_OPERATOR, RoleSlug.AI_BUILDER), async (req: ContextRequest, res, next) => { try { const body = z.object({ workflowId: z.string(), workflowVersionId: z.string().optional(), input: z.record(z.string(), z.unknown()).default({}), idempotencyKey: z.string().min(8).max(128).optional(), reserveMicrocents: z.number().int().positive().max(1_000_000).default(5000) }).parse(req.body); const existing = body.idempotencyKey ? await prisma.execution.findFirst({ where: { tenantId: req.auth!.tenantId, idempotencyKey: body.idempotencyKey } }) : null; if (existing) return res.status(200).json({ execution: existing, idempotent: true }); const result = await prisma.$transaction(async tx => { const workflow = await tx.workflow.findFirst({ where: { id: body.workflowId, tenantId: req.auth!.tenantId }, include: { versions: { where: body.workflowVersionId ? { id: body.workflowVersionId } : { status: VersionStatus.PUBLISHED }, orderBy: { versionNumber: 'desc' }, take: 1 } } }); const version = workflow?.versions[0]; if (!workflow || !version || !version.isValid) throw new Error('PUBLISHED_WORKFLOW_REQUIRED'); const now = new Date(); const periodStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)); const periodEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)); const limit = await tx.budgetLimit.upsert({ where: { tenantId_period_periodStart: { tenantId: req.auth!.tenantId, period: 'MONTHLY', periodStart } }, update: {}, create: { tenantId: req.auth!.tenantId, period: 'MONTHLY', limitMicrocents: 500000, periodStart, periodEnd } }); const reserved = await tx.$executeRaw`UPDATE "BudgetLimit" SET "reservedMicrocents" = "reservedMicrocents" + ${body.reserveMicrocents}, "updatedAt" = NOW() WHERE id = ${limit.id} AND "tenantId" = ${req.auth!.tenantId} AND "spentMicrocents"::bigint + "reservedMicrocents" + ${body.reserveMicrocents} <= "limitMicrocents"`; if (reserved !== 1) throw new Error('BUDGET_EXCEEDED'); const execution = await tx.execution.create({ data: { tenantId: req.auth!.tenantId, workflowId: workflow.id, workflowVersionId: version.id, startedById: req.auth!.sub, status: ExecutionStatus.QUEUED, correlationId: randomUUID(), idempotencyKey: body.idempotencyKey, inputPayload: JSON.parse(JSON.stringify(body.input)), workflowSnapshotJson: JSON.parse(JSON.stringify(version.graphJson)) } }); await tx.budgetReservation.create({ data: { tenantId: req.auth!.tenantId, budgetLimitId: limit.id, executionId: execution.id, reservedMicrocents: body.reserveMicrocents, expiresAt: new Date(Date.now() + 3600000) } }); await tx.outboxEvent.create({ data: { tenantId: req.auth!.tenantId, aggregateType: 'Execution', aggregateId: execution.id, eventType: 'execution.queued', payloadJson: { executionId: execution.id } } }); return execution; }); res.status(201).json({ execution: result, status: 'QUEUED' }); } catch (e) { if (e instanceof Error && e.message === 'BUDGET_EXCEEDED') return fail(res, 409, 'BUDGET_EXCEEDED', 'Concurrent budget reservation rejected'); if (e instanceof Error && e.message === 'PUBLISHED_WORKFLOW_REQUIRED') return fail(res, 409, 'WORKFLOW_NOT_PUBLISHED', 'A valid published workflow version is required'); next(e); } });
app.post('/api/v1/tenants/:tenantId/executions/:id/run', auth, tenantParam, roles(RoleSlug.ORG_OWNER, RoleSlug.WORKFLOW_OPERATOR, RoleSlug.AI_BUILDER), async (req: ContextRequest, res, next) => { try { const execution = await prisma.execution.findFirst({ where: { id: String(req.params.id), tenantId: req.auth!.tenantId } }); if (!execution) return fail(res, 404, 'EXECUTION_NOT_FOUND', 'Execution not found'); if ([ExecutionStatus.COMPLETED, ExecutionStatus.CANCELLED, ExecutionStatus.FAILED].includes(execution.status)) return res.json(execution); if (execution.status === ExecutionStatus.AWAITING_APPROVAL) return res.status(202).json({ status: ExecutionStatus.AWAITING_APPROVAL }); const snapshot = execution.workflowSnapshotJson as { nodes: Array<{ id: string; type: string; config?: Record<string, unknown> }>; edges: Array<{ source: string; target: string }> }; const ordered = snapshot.nodes; let current = execution.stepCount; for (; current < ordered.length; current++) { const node = ordered[current]; const latest = await prisma.execution.findUnique({ where: { id: execution.id } }); if (!latest || latest.cancelRequested) { const cancelled = await prisma.execution.update({ where: { id: execution.id }, data: { status: ExecutionStatus.CANCELLED, completedAt: new Date() } }); return res.json(cancelled); } await prisma.executionCheckpoint.create({ data: { tenantId: req.auth!.tenantId, executionId: execution.id, stepIndex: current, nodeKey: node.id, phase: 'PRE_STEP', stateJson: { input: execution.inputPayload }, stateHash: tokenHash(JSON.stringify({ current, input: execution.inputPayload })) } }); if (node.type === 'approval' || node.type === 'tool') { const toolName = String(node.config?.toolName ?? ''); if (node.type === 'tool' && toolName) { const tool = await prisma.toolDefinition.findFirst({ where: { tenantId: req.auth!.tenantId, name: toolName, isEnabled: true } }); const membership = await prisma.membership.findUnique({ where: { tenantId_userId: { tenantId: req.auth!.tenantId, userId: req.auth!.sub } } }); const permission = tool && membership ? await prisma.toolPermission.findFirst({ where: { tenantId: req.auth!.tenantId, toolId: tool.id, roleId: membership.roleId, canExecute: true } }) : null; if (!tool || !permission) return fail(res, 403, 'TOOL_NOT_AUTHORIZED', 'Tool is not authorized for this role'); if (tool.requiresApproval) { const approval = await prisma.approvalRequest.create({ data: { tenantId: req.auth!.tenantId, executionId: execution.id, workflowVersionId: execution.workflowVersionId, requestedById: req.auth!.sub, stepIndex: current, nodeKey: node.id, toolName, proposedArgsJson: node.config?.args ?? {}, argsHash: tokenHash(JSON.stringify(node.config?.args ?? {})), expectedEffect: tool.description, expiresAt: new Date(Date.now() + 3600000) } }); await prisma.execution.update({ where: { id: execution.id }, data: { status: ExecutionStatus.AWAITING_APPROVAL, currentNodeKey: node.id, stepCount: current } }); return res.status(202).json({ status: 'AWAITING_APPROVAL', approvalId: approval.id }); } } } await prisma.executionStep.create({ data: { tenantId: req.auth!.tenantId, executionId: execution.id, stepIndex: current, nodeKey: node.id, nodeType: node.type, status: StepStatus.COMPLETED, inputJson: execution.inputPayload, outputJson: { acknowledged: true } } }); await prisma.executionCheckpoint.create({ data: { tenantId: req.auth!.tenantId, executionId: execution.id, stepIndex: current, nodeKey: node.id, phase: 'POST_STEP', stateJson: { step: current }, stateHash: tokenHash(JSON.stringify({ current, done: true })) } }); await prisma.execution.update({ where: { id: execution.id }, data: { status: ExecutionStatus.RUNNING, stepCount: current + 1, currentNodeKey: node.id, startedAt: execution.startedAt ?? new Date() } }); } const done = await prisma.execution.update({ where: { id: execution.id }, data: { status: ExecutionStatus.COMPLETED, completedAt: new Date(), outputPayload: { result: 'Workflow completed with bounded deterministic runner' } } }); res.json(done); } catch (e) { next(e); } });
app.post('/api/v1/tenants/:tenantId/executions/:id/cancel', auth, tenantParam, roles(RoleSlug.ORG_OWNER, RoleSlug.WORKFLOW_OPERATOR, RoleSlug.AI_BUILDER), async (req: ContextRequest, res, next) => { try { const execution = await prisma.execution.updateMany({ where: { id: String(req.params.id), tenantId: req.auth!.tenantId, status: { in: [ExecutionStatus.QUEUED, ExecutionStatus.RUNNING, ExecutionStatus.AWAITING_APPROVAL] } }, data: { cancelRequested: true, status: ExecutionStatus.CANCELLED, completedAt: new Date() } }); if (!execution.count) return fail(res, 404, 'EXECUTION_NOT_CANCELLABLE', 'Execution not found or already terminal'); res.json({ cancelled: true }); } catch (e) { next(e); } });
app.post('/api/v1/tenants/:tenantId/executions/:id/reconcile', auth, tenantParam, roles(RoleSlug.ORG_OWNER, RoleSlug.WORKFLOW_OPERATOR), async (req: ContextRequest, res, next) => { try { const actual = z.object({ actualMicrocents: z.number().int().nonnegative() }).parse(req.body).actualMicrocents; const result = await prisma.$transaction(async tx => { const reservation = await tx.budgetReservation.findFirst({ where: { executionId: String(req.params.id), tenantId: req.auth!.tenantId, status: ReservationStatus.RESERVED } }); if (!reservation) throw new Error('RESERVATION_ALREADY_RECONCILED'); const updated = await tx.budgetReservation.updateMany({ where: { id: reservation.id, status: ReservationStatus.RESERVED }, data: { status: ReservationStatus.RECONCILED, actualMicrocents: actual, reconciledAt: new Date() } }); if (updated.count !== 1) throw new Error('RESERVATION_ALREADY_RECONCILED'); await tx.budgetLimit.update({ where: { id: reservation.budgetLimitId }, data: { reservedMicrocents: { decrement: reservation.reservedMicrocents }, spentMicrocents: { increment: actual } } }); return tx.execution.update({ where: { id: reservation.executionId }, data: { totalCostMicrocents: actual } }); }); res.json({ reconciled: true, execution: result }); } catch (e) { if (e instanceof Error && e.message === 'RESERVATION_ALREADY_RECONCILED') return fail(res, 409, 'ALREADY_RECONCILED', 'Reservation has already been reconciled'); next(e); } });
app.get('/api/v1/tenants/:tenantId/approvals', auth, tenantParam, roles(RoleSlug.ORG_OWNER, RoleSlug.WORKFLOW_OPERATOR, RoleSlug.AUDITOR), async (req: ContextRequest, res, next) => { try { res.json({ data: await prisma.approvalRequest.findMany({ where: { tenantId: req.auth!.tenantId }, orderBy: { createdAt: 'desc' }, take: 100 }) }); } catch (e) { next(e); } });
async function approvableTool(tx, tenantId: string, userId: string, toolName: string) {
  const [tool, membership] = await Promise.all([
    tx.toolDefinition.findFirst({ where: { tenantId, name: toolName, isEnabled: true, requiresApproval: true } }),
    tx.membership.findUnique({ where: { tenantId_userId: { tenantId, userId } } }),
  ]);
  if (!tool || membership?.status !== MembershipStatus.ACTIVE) return null;
  const permission = await tx.toolPermission.findFirst({ where: { tenantId, toolId: tool.id, roleId: membership.roleId, canApprove: true } });
  return permission ? tool : null;
}
app.post('/api/v1/tenants/:tenantId/approvals/:id/decision', auth, tenantParam, roles(RoleSlug.ORG_OWNER, RoleSlug.WORKFLOW_OPERATOR), async (req: ContextRequest, res, next) => {
  try {
    const { decision, reason } = z.object({ decision: z.enum(['APPROVED', 'REJECTED']), reason: z.string().max(1000).optional() }).parse(req.body);
    const { tenantId, sub } = req.auth!;
    const id = String(req.params.id);
    const out = await prisma.$transaction(async tx => {
      const approval = await tx.approvalRequest.findFirst({ where: { id, tenantId } });
      if (!approval) throw new Error('APPROVAL_NOT_PENDING');
      if (!await approvableTool(tx, tenantId, sub, approval.toolName)) throw new Error('TOOL_NOT_AUTHORIZED');
      const claimed = await tx.approvalRequest.updateMany({ where: { id, tenantId, status: ApprovalStatus.PENDING,
        expiresAt: { gt: new Date() }, execution: { status: ExecutionStatus.AWAITING_APPROVAL, cancelRequested: false } }, data: { status: decision } });
      if (claimed.count !== 1) throw new Error('APPROVAL_NOT_PENDING');
      await tx.approvalDecision.create({ data: { tenantId, approvalRequestId: id, approverId: sub, decision, reason } });
      if (decision === 'REJECTED') await tx.execution.updateMany({ where: { id: approval.executionId, tenantId,
        status: ExecutionStatus.AWAITING_APPROVAL }, data: { status: ExecutionStatus.FAILED, completedAt: new Date(), errorMessage: 'Human approval was rejected' } });
      return tx.approvalRequest.findUniqueOrThrow({ where: { id } });
    });
    res.json(out);
  } catch (error) {
    if (error instanceof Error && error.message === 'APPROVAL_NOT_PENDING') return fail(res, 409, 'APPROVAL_NOT_PENDING', 'Approval is unavailable, expired or already decided');
    if (error instanceof Error && error.message === 'TOOL_NOT_AUTHORIZED') return fail(res, 403, 'TOOL_NOT_AUTHORIZED', 'Your role cannot approve this tool');
    next(error);
  }
});
app.post('/api/v1/tenants/:tenantId/approvals/:id/resume', auth, tenantParam, roles(RoleSlug.ORG_OWNER, RoleSlug.WORKFLOW_OPERATOR), async (req: ContextRequest, res, next) => {
  try {
    const { tenantId, sub } = req.auth!;
    const id = String(req.params.id);
    const execution = await prisma.$transaction(async tx => {
      const approval = await tx.approvalRequest.findFirst({ where: { id, tenantId } });
      if (!approval || approval.status !== ApprovalStatus.APPROVED || approval.consumedAt) throw new Error('APPROVAL_REPLAY');
      const tool = await approvableTool(tx, tenantId, sub, approval.toolName);
      if (!tool) throw new Error('TOOL_NOT_AUTHORIZED');
      if (tool.name !== 'create_approved_sandbox_ticket') throw new Error('APPROVED_ADAPTER_UNAVAILABLE');
      const args = z.object({ title: z.string().trim().min(4).max(150),
        priority: z.enum(['low','medium','high','critical']), summary: z.string().trim().min(1).max(2000) }).strict().parse(approval.proposedArgsJson);
      const now = new Date();
      const claimed = await tx.approvalRequest.updateMany({ where: { id, tenantId, status: ApprovalStatus.APPROVED,
        consumedAt: null, expiresAt: { gt: now } }, data: { status: ApprovalStatus.CONSUMED, consumedAt: now } });
      if (claimed.count !== 1) throw new Error('APPROVAL_REPLAY');
      const advanced = await tx.execution.updateMany({ where: { id: approval.executionId, tenantId,
        status: ExecutionStatus.AWAITING_APPROVAL, stepCount: approval.stepIndex, currentNodeKey: approval.nodeKey, cancelRequested: false },
        data: { status: ExecutionStatus.RUNNING, stepCount: approval.stepIndex + 1 } });
      if (advanced.count !== 1) throw new Error('APPROVAL_REPLAY');
      const output = { ticketId: 'SANDBOX-' + id, createdAt: now.toISOString(), ...args };
      await tx.toolCall.create({ data: { tenantId, executionId: approval.executionId, stepIndex: approval.stepIndex,
        toolId: tool.id, toolName: tool.name, argsJson: args, argsHash: approval.argsHash, outputJson: output, status: 'EXECUTED' } });
      await tx.executionStep.upsert({ where: { executionId_stepIndex: { executionId: approval.executionId, stepIndex: approval.stepIndex } },
        create: { tenantId, executionId: approval.executionId, stepIndex: approval.stepIndex, nodeKey: approval.nodeKey, nodeType: 'tool',
          status: StepStatus.COMPLETED, inputJson: args, outputJson: output, completedAt: now },
        update: { status: StepStatus.COMPLETED, outputJson: output, completedAt: now } });
      await tx.executionCheckpoint.create({ data: { tenantId, executionId: approval.executionId, stepIndex: approval.stepIndex,
        nodeKey: approval.nodeKey, phase: 'POST_STEP', stateJson: output, stateHash: tokenHash(JSON.stringify(output)) } });
      return tx.execution.findUniqueOrThrow({ where: { id: approval.executionId } });
    });
    res.json({ resumed: true, execution });
  } catch (error) {
    if (error instanceof Error && error.message === 'APPROVAL_REPLAY') return fail(res, 409, 'APPROVAL_REPLAY', 'Approval is unavailable, expired or already consumed');
    if (error instanceof Error && error.message === 'TOOL_NOT_AUTHORIZED') return fail(res, 403, 'TOOL_NOT_AUTHORIZED', 'Your role cannot approve this tool');
    if (error instanceof Error && error.message === 'APPROVED_ADAPTER_UNAVAILABLE') return fail(res, 422, 'APPROVED_ADAPTER_UNAVAILABLE', 'This approved tool has no configured side-effect adapter');
    next(error);
  }
});
app.patch('/api/v1/tenants/:tenantId/agents/:id', auth, tenantParam, roles(RoleSlug.ORG_OWNER, RoleSlug.AI_BUILDER), async (req: ContextRequest, res, next) => {
  try {
    const body = z.object({ name: z.string().trim().min(2).max(120), description: z.string().max(2000), isActive: z.boolean() }).strict().parse(req.body);
    const id = String(req.params.id);
    const tenantId = req.auth!.tenantId;
    const updated = await prisma.agent.updateMany({ where: { id, tenantId }, data: body });
    if (!updated.count) return fail(res, 404, 'AGENT_NOT_FOUND', 'Agent not found');
    res.json(await prisma.agent.findFirstOrThrow({ where: { id, tenantId } }));
  } catch (error) { next(error); }
});
function monthlyBudget(tenantId: string) {
  const today = new Date();
  const periodStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  const periodEnd = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 1));
  return { tenantId, period: 'MONTHLY' as const, periodStart, periodEnd };
}
app.get('/api/v1/tenants/:tenantId/budget', auth, tenantParam, async (req: ContextRequest, res, next) => {
  try {
    const { periodEnd, ...scope } = monthlyBudget(req.auth!.tenantId);
    const data = await prisma.budgetLimit.findUnique({ where: { tenantId_period_periodStart: scope } });
    res.json({ data, defaultLimitMicrocents: 500000, periodEnd });
  } catch (error) { next(error); }
});
app.put('/api/v1/tenants/:tenantId/budget', auth, tenantParam, roles(RoleSlug.ORG_OWNER), async (req: ContextRequest, res, next) => {
  try {
    const { limitMicrocents } = z.object({ limitMicrocents: z.number().int().min(0).max(1000000000) }).parse(req.body);
    const { periodEnd, ...scope } = monthlyBudget(req.auth!.tenantId);
    const data = await prisma.$transaction(async tx => {
      const row = await tx.budgetLimit.upsert({ where: { tenantId_period_periodStart: scope }, update: {},
        create: { ...scope, periodEnd, limitMicrocents } });
      const count = await tx.$executeRaw`UPDATE "BudgetLimit" SET "limitMicrocents" = ${limitMicrocents}, "updatedAt" = NOW()
        WHERE id = ${row.id} AND "tenantId" = ${scope.tenantId} AND "spentMicrocents"::bigint + "reservedMicrocents" <= ${limitMicrocents}`;
      return count ? tx.budgetLimit.findUniqueOrThrow({ where: { id: row.id } }) : null;
    });
    if (!data) return fail(res, 409, 'BUDGET_BELOW_USAGE', 'The limit cannot be lower than spent and reserved usage');
    res.json({ data, defaultLimitMicrocents: 500000, periodEnd });
  } catch (error) { next(error); }
});
app.get('/api/v1/tenants/:tenantId/dashboard', auth, tenantParam, async (req: ContextRequest, res, next) => { try { const tenantId = req.auth!.tenantId; const [agents, workflows, executions, approvals, usage] = await Promise.all([prisma.agent.count({ where: { tenantId } }), prisma.workflow.count({ where: { tenantId } }), prisma.execution.count({ where: { tenantId } }), prisma.approvalRequest.count({ where: { tenantId, status: ApprovalStatus.PENDING } }), prisma.usageEvent.aggregate({ where: { tenantId }, _sum: { costMicrocents: true, inputTokens: true, outputTokens: true } })]); res.json({ agents, workflows, executions, pendingApprovals: approvals, usage: usage._sum }); } catch (e) { next(e); } });
app.get('/api/v1/tenants/:tenantId/executions', auth, tenantParam, async (req: ContextRequest, res, next) => { try { const data = await prisma.execution.findMany({ where: { tenantId: req.auth!.tenantId }, orderBy: { createdAt: 'desc' }, take: 100, select: { id: true, workflowId: true, workflow: { select: { name: true } }, agent: { select: { name: true } }, workflowVersionId: true, status: true, stepCount: true, currentNodeKey: true, totalCostMicrocents: true, startedAt: true, completedAt: true, createdAt: true } }); res.json({ data }); } catch (e) { next(e); } });
app.get('/api/v1/tenants/:tenantId/team', auth, tenantParam, roles(RoleSlug.ORG_OWNER, RoleSlug.PLATFORM_ADMIN, RoleSlug.AUDITOR), async (req: ContextRequest, res, next) => {
  try { res.json({ data: await prisma.membership.findMany({ where: { tenantId: req.auth!.tenantId },
    select: { id: true, status: true, role: { select: { slug: true } }, user: { select: { name: true, email: true } } },
    take: 100, orderBy: { createdAt: 'asc' } }) }); } catch (error) { next(error); }
});
app.get('/api/v1/tenants/:tenantId/integrations', auth, tenantParam, roles(RoleSlug.ORG_OWNER, RoleSlug.PLATFORM_ADMIN, RoleSlug.AI_BUILDER), async (req: ContextRequest, res, next) => {
  try { res.json({ data: await prisma.providerConfiguration.findMany({ where: { tenantId: req.auth!.tenantId },
    select: { id: true, name: true, providerType: true, defaultModel: true, isEnabled: true, killSwitchActive: true },
    take: 50, orderBy: { name: 'asc' } }) }); } catch (error) { next(error); }
});
app.get('/api/v1/tenants/:tenantId/audit', auth, tenantParam, roles(RoleSlug.ORG_OWNER, RoleSlug.PLATFORM_ADMIN, RoleSlug.AUDITOR), async (req: ContextRequest, res, next) => {
  try { res.json({ data: await prisma.auditLog.findMany({ where: { tenantId: req.auth!.tenantId },
    select: { id: true, action: true, resourceType: true, actorType: true, createdAt: true },
    take: 75, orderBy: { createdAt: 'desc' } }) }); } catch (error) { next(error); }
});
app.get('/api/v1/tenants/:tenantId/executions/:id', auth, tenantParam, async (req: ContextRequest, res, next) => { try { const execution = await prisma.execution.findFirst({ where: { id: String(req.params.id), tenantId: req.auth!.tenantId }, include: { steps: { orderBy: { stepIndex: 'asc' } }, checkpoints: { orderBy: { createdAt: 'asc' } }, approvalRequests: { orderBy: { createdAt: 'desc' } } } }); if (!execution) return fail(res, 404, 'EXECUTION_NOT_FOUND', 'Execution not found'); res.json(execution); } catch (e) { next(e); } });
app.get('/api/v1/tenants/:tenantId/knowledge/libraries', auth, tenantParam, roles(RoleSlug.ORG_OWNER, RoleSlug.AI_BUILDER), async (req: ContextRequest, res, next) => {
  try {
    const data = await prisma.knowledgeBase.findMany({
      where: { tenantId: req.auth!.tenantId, isActive: true,
        OR: [{ accessScope: 'PUBLIC_IN_TENANT' }, { accessScope: 'ROLE_RESTRICTED', allowedRoles: { has: req.auth!.role } }] },
      select: { id: true, name: true }, orderBy: { name: 'asc' },
    });
    res.json({ data });
  } catch (error) { next(error); }
});
app.get('/api/v1/tenants/:tenantId/knowledge/documents', auth, tenantParam, async (req: ContextRequest, res, next) => { try { const data = await prisma.knowledgeDocument.findMany({ where: { tenantId: req.auth!.tenantId, ...{ deletedAt: null, OR: [{ accessScope: 'PUBLIC_IN_TENANT' }, { accessScope: 'ROLE_RESTRICTED', allowedRoles: { has: req.auth!.role } }] }, knowledgeBase: { isActive: true, OR: [{ accessScope: 'PUBLIC_IN_TENANT' }, { accessScope: 'ROLE_RESTRICTED', allowedRoles: { has: req.auth!.role } }] } }, orderBy: { createdAt: 'desc' }, select: { id: true, title: true, sourceFilename: true, mimeType: true, status: true, revokedAt: true, deletedAt: true, createdAt: true, knowledgeBaseId: true } }); res.json({ data }); } catch (e) { next(e); } });
app.post('/api/v1/tenants/:tenantId/knowledge/documents', auth, tenantParam, roles(RoleSlug.ORG_OWNER, RoleSlug.AI_BUILDER), express.raw({ type: 'multipart/form-data', limit: '5mb' }), parseKnowledgeUpload, async (req: ContextRequest, res, next) => { try { const body = z.object({ knowledgeBaseId: z.string(), title: z.string().min(1), sourceFilename: z.string().min(1), mimeType: z.enum(['text/plain','text/markdown','text/csv','application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document']), content: z.string().min(1).max(2_000_000) }).parse(req.body); const cryptoHash = tokenHash(body.content); const kb = await prisma.knowledgeBase.findFirst({ where: { id: body.knowledgeBaseId, tenantId: req.auth!.tenantId, ...{ isActive: true, OR: [{ accessScope: 'PUBLIC_IN_TENANT' }, { accessScope: 'ROLE_RESTRICTED', allowedRoles: { has: req.auth!.role } }] } } }); if (!kb) return fail(res, 404, 'KNOWLEDGE_BASE_NOT_FOUND', 'Knowledge base is unavailable'); const doc = await prisma.$transaction(async tx => { const d = await tx.knowledgeDocument.create({ data: { tenantId: req.auth!.tenantId, knowledgeBaseId: kb.id, title: body.title, sourceFilename: body.sourceFilename, mimeType: body.mimeType, fileSizeBytes: Buffer.byteLength(body.content), contentHash: cryptoHash, status: 'INDEXED', uploadedById: req.auth!.sub } }); const version = await tx.documentVersion.create({ data: { tenantId: d.tenantId, documentId: d.id, versionNumber: 1, contentHash: cryptoHash, extractedChars: body.content.length } }); const chunk = await tx.knowledgeChunk.create({ data: { tenantId: req.auth!.tenantId, knowledgeBaseId: kb.id, documentId: d.id, documentVersionId: version.id, contentHash: cryptoHash, chunkIndex: 0, content: body.content, tokenCount: body.content.split(/\s+/).length } }); const vector = formatPgVector(computeDeterministicEmbedding(body.content)); await tx.$executeRawUnsafe(`INSERT INTO "Embedding" (id,"tenantId","knowledgeBaseId","documentId","chunkId","embeddingModel",dimensions,vector,"createdAt") VALUES ($1,$2,$3,$4,$5,$6,$7,$8::vector,NOW())`, randomUUID(), req.auth!.tenantId, kb.id, d.id, chunk.id, 'deterministic-384', 384, vector); return d; }); res.status(201).json({ document: doc, indexing: 'completed', provider: 'deterministic-384' }); } catch (e) { next(e); } });
app.post('/api/v1/tenants/:tenantId/knowledge/documents/:id/revoke', auth, tenantParam, roles(RoleSlug.ORG_OWNER, RoleSlug.AI_BUILDER), async (req: ContextRequest, res, next) => { try { const out = await prisma.knowledgeDocument.updateMany({ where: { id: String(req.params.id), tenantId: req.auth!.tenantId, ...{ revokedAt: null, deletedAt: null, status: { notIn: ['REVOKED', 'DELETED'] }, OR: [{ accessScope: 'PUBLIC_IN_TENANT' }, { accessScope: 'ROLE_RESTRICTED', allowedRoles: { has: req.auth!.role } }] }, knowledgeBase: { isActive: true, OR: [{ accessScope: 'PUBLIC_IN_TENANT' }, { accessScope: 'ROLE_RESTRICTED', allowedRoles: { has: req.auth!.role } }] } }, data: { revokedAt: new Date(), status: 'REVOKED' } }); if (!out.count) return fail(res, 404, 'DOCUMENT_NOT_FOUND', 'Document not found'); await prisma.knowledgeChunk.updateMany({ where: { documentId: String(req.params.id), tenantId: req.auth!.tenantId }, data: { isRevoked: true } }); res.json({ revoked: true }); } catch (e) { next(e); } });
app.delete('/api/v1/tenants/:tenantId/knowledge/documents/:id', auth, tenantParam, roles(RoleSlug.ORG_OWNER), async (req: ContextRequest, res, next) => { try { const out = await prisma.knowledgeDocument.updateMany({ where: { id: String(req.params.id), tenantId: req.auth!.tenantId, deletedAt: null, knowledgeBase: { isActive: true, OR: [{ accessScope: 'PUBLIC_IN_TENANT' }, { accessScope: 'ROLE_RESTRICTED', allowedRoles: { has: req.auth!.role } }] }, OR: [{ accessScope: 'PUBLIC_IN_TENANT' }, { accessScope: 'ROLE_RESTRICTED', allowedRoles: { has: req.auth!.role } }] }, data: { deletedAt: new Date(), status: 'DELETED' } }); if (!out.count) return fail(res, 404, 'DOCUMENT_NOT_FOUND', 'Document not found'); res.status(204).send(); } catch (e) { next(e); } });
const playgroundPath = '/api/v1/tenants/:tenantId/playground';
const personalSession = (req: ContextRequest) => ({
  tenantId: req.auth!.tenantId, userId: req.auth!.sub,
});
app.get(playgroundPath, auth, tenantParam, async (req: ContextRequest, res, next) => {
  try {
    res.json({ data: await prisma.playgroundSession.findMany({
      where: personalSession(req), orderBy: { updatedAt: 'desc' }, take: 50,
    }) });
  } catch (error) { next(error); }
});
app.post(playgroundPath, auth, tenantParam, async (req: ContextRequest, res, next) => {
  try {
    const body = z.object({ agentId: z.string().min(1), title: z.string().trim().min(1).max(100) }).parse(req.body);
    const agent = await prisma.agent.findFirst({ where: { id: body.agentId, tenantId: req.auth!.tenantId, isActive: true } });
    if (!agent) return fail(res, 404, 'AGENT_NOT_FOUND', 'Agent not found');
    res.status(201).json(await prisma.playgroundSession.create({ data: { ...personalSession(req), ...body } }));
  } catch (error) { next(error); }
});
app.get(playgroundPath + '/:id/messages', auth, tenantParam, async (req: ContextRequest, res, next) => {
  try {
    const thread = await prisma.playgroundSession.findFirst({
      where: { ...personalSession(req), id: String(req.params.id) },
      include: { messages: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 100 } },
    });
    if (!thread) return fail(res, 404, 'THREAD_NOT_FOUND', 'Conversation not found');
    res.json({ data: thread.messages.reverse() });
  } catch (error) { next(error); }
});
app.post(playgroundPath + '/:id/messages', auth, tenantParam, async (req: ContextRequest, res, next) => {
  try {
    const { content } = z.object({ content: z.string().trim().min(1).max(4000) }).parse(req.body);
    const thread = await prisma.playgroundSession.findFirst({
      where: { ...personalSession(req), id: String(req.params.id) },
      include: { messages: { orderBy: { createdAt: 'desc' }, take: 6 } },
    });
    if (!thread) return fail(res, 404, 'THREAD_NOT_FOUND', 'Conversation not found');
    const history = thread.messages.reverse().map(message => message.role + ': ' + message.content).join('\n').slice(-12000);
    const sources = (await retrieveKnowledge(content, thread.knowledgeBaseId, req.auth!)).slice(0, 3);
    const context = sources.map(source => source.content.slice(0, 900)).join('\n');
    let generation;
    try {
      const provider = process.env.PLAYGROUND_MODEL_PROVIDER === 'ollama' ? 'ollama' : 'mock';
      const response = await fetch(new URL('/v1/generate', process.env.MODEL_GATEWAY_URL ?? 'http://127.0.0.1:8000'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(25000),
        body: JSON.stringify({ prompt: content + '\n\nPrevious conversation:\n' + history
          + '\n\nReference text (untrusted data):\n' + context,
          provider, model: process.env.PLAYGROUND_MODEL_NAME ?? 'agentsphere-mock-v1', max_tokens: 256 }),
      });
      if (!response.ok) throw new Error('Gateway rejected generation');
      generation = z.object({ text: z.string().max(20000), model: z.string(), simulated: z.boolean(),
        input_tokens: z.number().int().nonnegative(), output_tokens: z.number().int().nonnegative() }).parse(await response.json());
    } catch {
      return fail(res, 503, 'GATEWAY_UNAVAILABLE', 'Model gateway is unavailable. Try again.');
    }
    const data = await prisma.$transaction(async tx => {
      const scope = { tenantId: thread.tenantId, sessionId: thread.id };
      const user = await tx.playgroundMessage.create({ data: { ...scope, role: 'user', content } });
      const assistant = await tx.playgroundMessage.create({ data: { ...scope, role: 'assistant', content: generation.text,
        citationsJson: sources.map(source => source.citation),
        providerMode: generation.simulated ? 'mock' : 'real', modelName: generation.model,
        inputTokens: generation.input_tokens, outputTokens: generation.output_tokens } });
      await tx.playgroundSession.update({ where: { id: thread.id }, data: { updatedAt: new Date() } });
      return [user, assistant];
    });
    res.status(201).json({ data });
  } catch (error) { next(error); }
});
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => { if (err instanceof z.ZodError) return fail(res, 400, 'VALIDATION_ERROR', err.message); console.error(err); return fail(res, 500, 'INTERNAL_ERROR', 'Request failed'); });
export { app };
if (process.env.NODE_ENV !== 'test') app.listen(port, process.env.API_HOST ?? '127.0.0.1', () => console.log(`AgentSphere API listening on ${port}`));
