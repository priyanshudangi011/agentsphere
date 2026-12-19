import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { randomUUID } from 'node:crypto';

const web = 'http://127.0.0.1:3218';
const api = 'http://127.0.0.1:' + (process.env.AGENTSPHERE_DEMO_API_PORT ?? '4228');
const password = process.env.AGENTSPHERE_EVALUATOR_PASSWORD;
const interactive = process.env.AGENTSPHERE_DEMO_INTERACTIVE === '1';
if (!password || password.length < 24) throw new Error('Set the independent evaluator database password before starting the proxy');

const roles = {
  ORG_OWNER: ['owner@apex.agentsphere.local', 'Organization owner', 'Manage agents, workflows and approvals'],
  AI_BUILDER: ['builder@apex.agentsphere.local', 'AI builder', 'Design workflows and index synthetic knowledge'],
  WORKFLOW_OPERATOR: ['operator@apex.agentsphere.local', 'Workflow operator', 'Run workflows and review approvals'],
  AUDITOR: ['auditor@apex.agentsphere.local', 'Auditor', 'Inspect activity and masked key metadata'],
  PLATFORM_ADMIN: ['platform-admin@agentsphere.local', 'Platform administrator', 'Inspect tenant integrations and team membership'],
};
const sessions = new Map();
let lastLogin = 0;
let writeWindow = { until: 0, count: 0 };
const cards = Object.entries(roles).map(([id, [, name, detail]], index) =>
  '<label class="role"><input type="radio" name="role" value="' + id + '"' + (index === 0 ? ' checked' : '') + '><span><strong>' + name + '</strong><small>' + detail + '</small></span></label>').join('');
const page = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>AgentSphere evaluator</title><link rel="stylesheet" href="/demo.css">
<main><header><a href="/home" class="brand"><span>◈</span> AgentSphere</a><a href="/home">Product overview ↗</a></header>
<section><p class="kicker">EVALUATOR WORKSPACE</p><h1>Explore AgentSphere by role.</h1>
<p class="description">Choose a real workspace role. This shared, isolated workspace uses synthetic data and a labelled mock model. Use only synthetic prompts and files.</p>
<form id="entry"><fieldset><legend>Select a role</legend>${cards}</fieldset>
${interactive ? '<label class="mode"><input type="checkbox" name="interactive" checked> Enable limited sandbox actions where my role permits</label>' : '<p class="mode">Preview mode · Writes are disabled</p>'}
<button id="enter">Enter evaluator workspace <span>→</span></button><p id="status" role="status"></p></form></section></main>
<script src="/demo-session.js"></script></html>`;
const css = `*{box-sizing:border-box}body{margin:0;background:#0b1020;color:#f3f3ff;font:15px system-ui,sans-serif}main{max-width:1080px;margin:auto;padding:0 clamp(20px,6vw,70px)}header{display:flex;align-items:center;justify-content:space-between;gap:18px;border-bottom:1px solid #2d3552;padding:23px 0}a{color:#bbb6e7;text-decoration:none}.brand{font-weight:750;font-size:22px;color:white}.brand span{color:#b09aff}section{padding:clamp(36px,7vw,90px) 0}.kicker{letter-spacing:.16em;color:#bba4ff;font-size:12px}h1{font-size:clamp(39px,6vw,75px);line-height:1;letter-spacing:-.065em;margin:14px 0}.description{color:#aab8d4;max-width:640px;font-size:17px;line-height:1.6}fieldset{border:0;margin:25px 0 15px;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(195px,1fr));gap:9px}legend{margin-bottom:10px;font-weight:650}.role{display:flex;gap:9px;align-items:start;padding:15px;border:1px solid #3a4565;border-radius:11px;background:#172037;cursor:pointer}.role:has(:checked){background:#292449;border-color:#a48aff}.role strong,.role small{display:block}.role small{color:#b0b9d0;margin-top:5px;font-size:12px}input{accent-color:#9f84ff}.mode{display:block;color:#b8c2d8;padding:10px 0}button{display:inline-flex;align-items:center;gap:13px;background:#7253ec;color:white;border:0;border-radius:10px;padding:13px 17px;font:650 15px system-ui;cursor:pointer;margin-top:8px}button:disabled{opacity:.55}a:focus-visible,label:has(:focus-visible),button:focus-visible{outline:2px solid #c2aeff;outline-offset:4px}#status{color:#ffc0d1}`;
const client = `const form=document.querySelector('#entry'); const button=document.querySelector('#enter');
form.onsubmit=async event=>{event.preventDefault(); button.disabled=true;
const values=new FormData(form); const status=document.querySelector('#status'); status.textContent='';
try { const response=await fetch('/demo-session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({role:values.get('role'),interactive:values.has('interactive')})}); const data=await response.json();
if(!response.ok)throw Error(data.error?.message??'Unable to enter evaluator workspace');
localStorage.setItem('agentsphere_access_token',data.token);localStorage.setItem('agentsphere_tenant_id',data.tenantId);location.assign('/dashboard');
} catch(error) {status.textContent=error.message;button.disabled=false;}};`;

function reply(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}
const fail = (res, code, message) => reply(res, code, { error: { message } });
async function payload(req, max) {
  if (Number(req.headers['content-length'] ?? 0) > max) throw new RangeError('Request exceeds the evaluator size limit');
  const pieces = [];
  let bytes = 0;
  for await (const piece of req) {
    bytes += piece.length;
    if (bytes > max) throw new RangeError('Request exceeds the evaluator size limit');
    pieces.push(piece);
  }
  return Buffer.concat(pieces, bytes);
}

const baseRead = new Set(['/dashboard','/budget','/executions','/agents','/approvals','/workflows','/knowledge/vector-search','/knowledge/documents','/knowledge/libraries','/team','/integrations','/audit','/api-keys','/playground']);
const pages = new Set(['/home','/dashboard','/agents','/workflows','/builder','/playground','/approvals','/usage','/executions','/knowledge','/settings','/team','/integrations','/audit','/favicon.ico']);
const scopedId = '[a-z0-9]{10,48}';
const resource = new RegExp('^/(executions|workflows|agents)/(' + scopedId + ')$');
const subresource = new RegExp('^/(workflows|executions|approvals|playground)/(' + scopedId + ')/(publish|versions|run|decision|resume|messages)$');
function canWrite(session, method, route, match) {
  if (!session.writable) return false;
  if (method === 'POST' && ['/agents','/workflows','/executions','/playground','/knowledge/documents'].includes(route)) return true;
  if (method === 'PATCH' && route.startsWith('/agents/') && session.agents.has(route.split('/')[2])) return true;
  if (method !== 'POST' || !match) return false;
  const [,collection,id,action] = match;
  return ((collection === 'workflows' && ['publish','versions'].includes(action) && session.workflows.has(id)) ||
    (collection === 'executions' && action === 'run' && session.executions.has(id)) ||
    (collection === 'approvals' && ['decision','resume'].includes(action) && session.approvals.has(id)) ||
    (collection === 'playground' && action === 'messages' && session.threads.has(id)));
}
function spend(session) {
  const now = Date.now();
  if (now >= writeWindow.until) writeWindow = { until: now + 3_600_000, count: 0 };
  if (session.writes >= 24 || writeWindow.count >= 150) return false;
  session.writes++; writeWindow.count++;
  return true;
}

createServer(async (req, res) => {
  try {
    const { pathname, search } = new URL(req.url, 'http://localhost');
    const read = req.method === 'GET' || req.method === 'HEAD';
    if (read && ['/', '/demo', '/login'].includes(pathname)) return reply(res, 200, page, 'text/html; charset=utf-8');
    if (read && pathname === '/demo.css') return reply(res, 200, css, 'text/css; charset=utf-8');
    if (read && pathname === '/demo-session.js') return reply(res, 200, client, 'text/javascript; charset=utf-8');
    if (req.method === 'POST' && pathname === '/demo-session') {
      const now = Date.now();
      for (const [key, value] of sessions) if (value.expires <= now) sessions.delete(key);
      if (now - lastLogin < 350 || sessions.size >= 150) return fail(res, 429, 'Evaluator workspace is busy');
      lastLogin = now;
      const data = JSON.parse((await payload(req, 1024)).toString());
      if (!Object.hasOwn(roles, data.role)) return fail(res, 400, 'Select a supported workspace role');
      const readiness = await fetch(api + '/readyz', { signal: AbortSignal.timeout(3000) });
      if (!readiness.ok || (await readiness.json()).evaluator !== true) return fail(res, 503, 'Dedicated evaluator API is unavailable');
      const result = await fetch(api + '/api/v1/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(5000),
        body: JSON.stringify({ email: roles[data.role][0], password }),
      });
      if (!result.ok) return fail(res, 503, 'Evaluator sign-in is unavailable');
      const { accessToken, tenant, role } = await result.json();
      if (role !== data.role || tenant.slug !== 'apex-fintech') return fail(res, 503, 'Evaluator identity is unavailable');
      const token = randomUUID();
      const writable = interactive && data.interactive === true && ['ORG_OWNER','AI_BUILDER','WORKFLOW_OPERATOR'].includes(role);
      sessions.set(token, { accessToken, tenantId: tenant.id, expires: now + 10 * 60000, writable, writes: 0,
        threads:new Set(), agents:new Set(), workflows:new Set(), executions:new Set(), approvals:new Set() });
      return reply(res, 200, { token, tenantId: tenant.id });
    }
    let upstream, session, route, buffer;
    const headers = {};
    const matchPublic = ['/readyz','/healthz','/api/v1','/api/v1/openapi.json'].includes(pathname);
    if (matchPublic || pathname.startsWith('/api/')) {
      if (!matchPublic || !read) {
        session = sessions.get(req.headers.authorization?.replace(/^Bearer /, ''));
        if (!session || session.expires <= Date.now()) return fail(res, 401, 'Open a new evaluator session');
        const prefix = '/api/v1/tenants/' + session.tenantId;
        route = pathname.startsWith(prefix + '/') ? pathname.slice(prefix.length) : '';
        const match = route.match(subresource);
        const detail = route.match(resource);
        const validation = req.method === 'POST' && pathname === '/api/v1/workflows/validate';
        if (read) {
          const detailRead = detail && ['executions','workflows'].includes(detail[1]);
          const threadRead = match?.[1] === 'playground' && match[3] === 'messages' && session.threads.has(match[2]);
          if (pathname !== '/api/v1/auth/me' && !baseRead.has(route) && !detailRead && !threadRead) return fail(res, 403, 'Resource outside the evaluator workspace');
        } else {
          if (!validation && !canWrite(session, req.method, route, match)) return fail(res, 403, 'This action is unavailable in the evaluator workspace');
          if (!spend(session)) return fail(res, 429, 'Evaluator interaction limit reached');
          const type = req.headers['content-type'] ?? '';
          const upload = route === '/knowledge/documents';
          if (upload ? !/^multipart\/form-data;/.test(type) : type && !type.startsWith('application/json')) return fail(res, 415, 'Unsupported request type');
          buffer = await payload(req, upload ? 256 * 1024 : 64 * 1024);
          if (upload) {
            const form = await new Response(buffer, { headers:{'Content-Type':type} }).formData();
            const file = form.get('file');
            if (!file || typeof file === 'string' || !/\.txt$/i.test(file.name) || file.size > 96 * 1024) {
              return fail(res, 415, 'The evaluator accepts synthetic TXT documents up to 96 KB');
            }
            try { new TextDecoder('utf-8', {fatal:true}).decode(await file.arrayBuffer()); }
            catch { return fail(res, 415, 'The evaluator accepts UTF-8 text only'); }
          }
          if (route === '/executions') {
            buffer = Buffer.from(JSON.stringify({ ...JSON.parse(buffer.toString()), reserveMicrocents: 1000 }));
          }
          if (type) headers['Content-Type'] = type;
        }
        headers.Authorization = 'Bearer ' + session.accessToken;
      }
      upstream = api + pathname + search;
    } else {
      if (!read || (!pages.has(pathname) && !pathname.startsWith('/_next/static/'))) return fail(res, 404, 'Page unavailable');
      upstream = web + (pathname === '/home' ? '/' : pathname) + search;
    }
    const response = await fetch(upstream, { headers, method: req.method, ...(buffer?.length ? {body:buffer} : {}),
      redirect: 'manual', signal: AbortSignal.timeout(30000) });
    if (req.method === 'GET' && response.ok && pathname === '/api/v1/auth/me') {
      return reply(res, 200, { ...(await response.json()), readOnly: !session.writable, evaluator: true,
        workspaceName: 'AgentSphere evaluator sandbox' });
    }
    if (req.method === 'GET' && response.ok && route === '/playground') {
      const { data } = await response.json();
      return reply(res, 200, { data:data.filter(item => session.threads.has(item.id)) });
    }
    if (req.method === 'GET' && response.ok && ['/agents','/workflows','/approvals'].includes(route)) {
      const { data } = await response.json();
      const owned = route === '/agents' ? session.agents : route === '/workflows' ? session.workflows : session.approvals;
      return reply(res, 200, { data:data.map(item => ({ ...item, evaluatorCanModify:session.writable && owned.has(item.id) })) });
    }
    if (req.method === 'GET' && response.ok && route?.startsWith('/executions/')) {
      const { id,status,stepCount,currentNodeKey,totalCostMicrocents,createdAt,checkpoints,steps,approvalRequests } = await response.json();
      return reply(res, 200, { id,status,stepCount,currentNodeKey,totalCostMicrocents,createdAt,
        evaluatorCanModify:session.writable && session.executions.has(id),
        checkpoints:checkpoints.map(({id,stepIndex,phase,nodeKey})=>({id,stepIndex,phase,nodeKey})),
        steps:steps.map(({id,stepIndex,nodeKey,status})=>({id,stepIndex,nodeKey,status})),
        approvalRequests:approvalRequests.map(({id,toolName,status,expiresAt})=>({id,toolName,status,expiresAt,
          evaluatorCanModify:session.writable && session.approvals.has(id)})) });
    }
    const type = response.headers.get('content-type') ?? 'application/octet-stream';
    if (!read && response.ok && session && type.includes('application/json')) {
      const data = await response.json();
      if (req.method === 'POST' && route === '/agents') session.agents.add(data.id);
      if (req.method === 'POST' && route === '/workflows') session.workflows.add(data.id);
      if (req.method === 'POST' && route === '/playground') session.threads.add(data.id);
      if (req.method === 'POST' && route === '/executions') session.executions.add(data.execution.id);
      if (route?.endsWith('/run') && data.approvalId) session.approvals.add(data.approvalId);
      return reply(res, response.status, route === '/agents' || route === '/workflows' || route?.endsWith('/versions') || (req.method === 'PATCH' && route?.startsWith('/agents/')) ? { ...data, evaluatorCanModify:true } : data);
    }
    res.writeHead(response.status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    if (response.body) Readable.fromWeb(response.body).pipe(res);
    else res.end();
  } catch (error) {
    if (!res.headersSent) fail(res, error instanceof RangeError ? 413 : error instanceof SyntaxError ? 400 : 503,
      error instanceof RangeError ? 'Request exceeds the evaluator size limit' : error instanceof SyntaxError ? 'Invalid evaluator request' : 'Evaluator backend unavailable');
    else res.end();
  }
}).listen(4218, '127.0.0.1', () => console.log('AgentSphere evaluator proxy ready on 4218'));
