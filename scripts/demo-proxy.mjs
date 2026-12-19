import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { randomUUID } from 'node:crypto';

const web = 'http://127.0.0.1:3218';
const api = 'http://127.0.0.1:' + (process.env.AGENTSPHERE_DEMO_API_PORT ?? '4208');
const sessions = new Map();
let lastLogin = 0;
const page = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>AgentSphere demo</title><style>body{font:18px system-ui;background:#141923;color:#f4f7ff;max-width:40rem;margin:12vh auto;padding:2rem}button,a{font:inherit;color:#afc4ff}button{background:#283355;border:1px solid #8192bd;padding:.6rem 1rem}</style>
<h1>AgentSphere demo</h1><p>Explore the synthetic workspace in read-only mode.</p>
<button id="enter">Enter demo workspace</button> <a href="/home">Product overview</a><p id="status" role="status"></p>
<script src="/demo-session.js"></script>`;
const client = `const button=document.querySelector('#enter'); button.onclick=async ()=>{
button.disabled=true; const status=document.querySelector('#status');
try { const response=await fetch('/demo-session',{method:'POST'}); if(!response.ok) throw Error();
const session=await response.json(); localStorage.setItem('agentsphere_access_token',session.token);
localStorage.setItem('agentsphere_tenant_id',session.tenantId); location.assign('/dashboard');
} catch { status.textContent='The demo session is temporarily unavailable.'; button.disabled=false; }};`;

function reply(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(body);
}
const unavailable = res => reply(res, 503, '{"error":{"message":"Demo backend unavailable"}}');
createServer(async (req, res) => {
  try {
    const { pathname, search } = new URL(req.url, 'http://localhost');
    const read = req.method === 'GET' || req.method === 'HEAD';
    if (read && ['/', '/demo', '/login'].includes(pathname)) return reply(res, 200, page, 'text/html; charset=utf-8');
    if (read && pathname === '/demo-session.js') return reply(res, 200, client, 'text/javascript; charset=utf-8');
    if (req.method === 'POST' && pathname === '/demo-session') {
      const now = Date.now();
      for (const [key, value] of sessions) if (value.expires <= now) sessions.delete(key);
      if (now - lastLogin < 500 || sessions.size >= 100) return reply(res, 429, '{"error":{"message":"Demo is busy"}}');
      lastLogin = now;
      const result = await fetch(api + '/api/v1/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(5000),
        body: JSON.stringify({ email: 'demo@agentsphere.local', password: process.env.AGENTSPHERE_DEMO_PASSWORD ?? 'Evaluator#2026' }),
      });
      if (!result.ok) return unavailable(res);
      const { accessToken, tenant, role } = await result.json();
      if (role !== 'WORKFLOW_OPERATOR' || tenant.slug !== 'apex-fintech') return unavailable(res);
      const token = randomUUID();
      sessions.set(token, { accessToken, tenantId: tenant.id, expires: now + 10 * 60000 });
      return reply(res, 200, JSON.stringify({ token, tenantId: tenant.id }));
    }
    if (!read) return reply(res, 405, '{"error":{"message":"Public demo is read only"}}');
    let upstream;
    let executionDetail = false;
    const headers = {};
    if (pathname.startsWith('/api/') || pathname === '/readyz' || pathname === '/healthz') {
      const publicRead = ['/readyz', '/healthz', '/api/v1', '/api/v1/openapi.json'].includes(pathname);
      if (!publicRead) {
        const session = sessions.get(req.headers.authorization?.replace(/^Bearer /, ''));
        if (!session || session.expires <= Date.now()) return reply(res, 401, '{"error":{"message":"Open a demo session first"}}');
        const prefix = '/api/v1/tenants/' + session.tenantId;
        const allowed = ['/dashboard', '/budget', '/executions', '/agents', '/approvals', '/workflows', '/knowledge/vector-search', '/knowledge/documents'];
        executionDetail = pathname.startsWith(prefix + '/executions/') && /^[a-z0-9]+$/.test(pathname.slice((prefix + '/executions/').length));
        if (pathname !== '/api/v1/auth/me' && !executionDetail && !allowed.some(route => pathname === prefix + route)) {
          return reply(res, 403, '{"error":{"message":"This resource is outside the public demo"}}');
        }
        headers.Authorization = 'Bearer ' + session.accessToken;
      }
      upstream = api + pathname + search;
    } else {
      if (!['/home', '/dashboard', '/agents', '/approvals', '/usage', '/executions', '/knowledge', '/favicon.ico'].includes(pathname)
          && !pathname.startsWith('/_next/static/')) return reply(res, 404, '{"error":{"message":"Not found"}}');
      upstream = web + (pathname === '/home' ? '/' : pathname) + search;
    }
    const response = await fetch(upstream, { headers, method: req.method, redirect: 'manual', signal: AbortSignal.timeout(15000) });
    if (req.method === 'GET' && response.ok && pathname === '/api/v1/auth/me') {
      return reply(res, response.status, JSON.stringify({ ...(await response.json()), readOnly: true }));
    }
    if (req.method === 'GET' && response.ok && executionDetail) {
      const { id, status, stepCount, currentNodeKey, totalCostMicrocents, createdAt, checkpoints, steps, approvalRequests } = await response.json();
      return reply(res, response.status, JSON.stringify({
        id, status, stepCount, currentNodeKey, totalCostMicrocents, createdAt,
        checkpoints: checkpoints.map(({id, stepIndex, phase, nodeKey}) => ({id, stepIndex, phase, nodeKey})),
        steps: steps.map(({id, stepIndex, nodeKey, status}) => ({id, stepIndex, nodeKey, status})),
        approvalRequests: approvalRequests.map(({id, toolName, status, expiresAt}) => ({id, toolName, status, expiresAt})),
      }));
    }
    const type = response.headers.get('content-type') ?? 'application/octet-stream';
    res.writeHead(response.status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    if (response.body) Readable.fromWeb(response.body).pipe(res);
    else res.end();
  } catch {
    if (!res.headersSent) unavailable(res);
    else res.end();
  }
}).listen(4218, '127.0.0.1', () => console.log('AgentSphere read-only demo proxy ready on 4218'));
