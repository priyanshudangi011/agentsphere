'use client';
import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, session } from '../lib/api';
import '../knowledge/knowledge.css';

type Approval = { id: string; status: string; toolName: string; expectedEffect: string; expiresAt: string; proposedArgsJson?: { title?: string }; evaluatorCanModify?: boolean };
function endpoint() {
  const current = session();
  if (!current?.token || !current.tenantId) throw new Error('Sign in to open approvals.');
  return '/tenants/' + encodeURIComponent(current.tenantId) + '/approvals';
}
export default function Approvals() {
  const [items, setItems] = useState<Approval[]>([]);
  const [editable, setEditable] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const fail = (err: unknown) => setError(err instanceof Error ? err.message : 'Approval request failed.');
  async function load() {
    const data = await api<{data: Approval[]}>(endpoint());
    setItems(data.data);
  }
  useEffect(() => {
    async function initialize() {
      try {
        const identity = await api<{role: string; readOnly?: boolean}>('/auth/me');
        setEditable(!identity.readOnly && ['ORG_OWNER', 'WORKFLOW_OPERATOR'].includes(identity.role));
        await load();
      } catch (failure) { fail(failure); }
      finally { setBusy(false); }
    }
    void initialize();
  }, []);
  async function decide(id: string, action: 'APPROVED' | 'REJECTED' | 'resume') {
    setBusy(true);
    setError('');
    try {
      const result = await api<{execution?:{id:string}}>(endpoint() + '/' + encodeURIComponent(id) + (action === 'resume' ? '/resume' : '/decision'),
        { method: 'POST', body: action === 'resume' ? undefined : JSON.stringify({ decision: action }) });
      await load();
      if (action === 'resume' && result.execution) {
        await api(endpoint().replace(/\/approvals$/, '') + '/executions/' + encodeURIComponent(result.execution.id) + '/run', { method:'POST' });
      }
    } catch (failure) { fail(failure); }
    finally { setBusy(false); }
  }
  return <main className="knowledge-page">
    <Link href="/dashboard">← Workspace</Link><h1>Approval inbox</h1><p>Review requested tool actions and inspect their expected effects.</p>
    {error && <p role="alert" className="knowledge-error">{error}</p>}
    {!items.length && !error && <p role="status">{busy ? 'Loading approvals…' : 'No approval requests.'}</p>}
    {items.map(item => <article className="knowledge-item knowledge-document" key={item.id}>
      <ShieldCheck size={20}/><div><b>{item.proposedArgsJson?.title ?? item.toolName}</b><small>{item.toolName}</small><small>{item.expectedEffect}</small><small>Expires {new Date(item.expiresAt).toLocaleString()}</small></div>
      <span className="knowledge-badge">{item.status}</span>
      {editable && item.evaluatorCanModify !== false && item.status === 'PENDING' && new Date(item.expiresAt) > new Date() && <div className="knowledge-actions"><button disabled={busy} onClick={() => decide(item.id, 'APPROVED')}>Approve</button><button disabled={busy} onClick={() => decide(item.id, 'REJECTED')}>Reject</button></div>}
      {editable && item.evaluatorCanModify !== false && item.status === 'APPROVED' && <button disabled={busy} onClick={() => decide(item.id, 'resume')}>Resume</button>}
    </article>)}
  </main>;
}
