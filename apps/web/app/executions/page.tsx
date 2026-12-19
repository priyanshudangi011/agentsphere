'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, session } from '../lib/api';
import '../knowledge/knowledge.css';
import './executions.css';

type Run = { id: string; status: string; stepCount: number; currentNodeKey?: string; totalCostMicrocents?: number; createdAt: string };
type Detail = Run & {
  evaluatorCanModify?: boolean;
  checkpoints: {id:string; stepIndex:number; phase:string; nodeKey:string}[];
  steps: {id:string; stepIndex:number; nodeKey:string; status:string; outputJson?:{ticketId?:string}}[];
  approvalRequests: {id:string; toolName:string; status:string; expiresAt:string; evaluatorCanModify?:boolean}[];
};
function tenant() {
  const current = session();
  if (!current?.token || !current.tenantId) throw new Error('Sign in to view executions.');
  return '/tenants/' + encodeURIComponent(current.tenantId);
}
export default function Executions() {
  const [runs, setRuns] = useState<Run[]>([]);
  const [selected, setSelected] = useState<Detail>();
  const [role, setRole] = useState('');
  const [readOnly, setReadOnly] = useState(false);
  const [evaluator, setEvaluator] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const fail = (failure: unknown) => setError(failure instanceof Error ? failure.message : 'Execution request failed.');
  async function load() { setRuns((await api<{data:Run[]}>(tenant() + '/executions')).data); }
  async function open(id: string) { setSelected(await api<Detail>(tenant() + '/executions/' + encodeURIComponent(id))); }
  async function request(operation: () => Promise<unknown>) {
    setBusy(true); setError('');
    try { await operation(); } catch (failure) { fail(failure); } finally { setBusy(false); }
  }
  useEffect(() => { void request(async () => {
    const identity = await api<{role:string;readOnly?:boolean;evaluator?:boolean}>('/auth/me');
    setRole(identity.role);
    setReadOnly(identity.readOnly === true);
    setEvaluator(identity.evaluator === true);
    await load();
  }); }, []);
  const canApprove = !readOnly && ['ORG_OWNER','WORKFLOW_OPERATOR'].includes(role);
  const canCancel = !readOnly && (canApprove || role === 'AI_BUILDER');
  async function update(path:string, body?:object) {
    const result = await api<{execution?:{id:string}}>(tenant() + path, { method:'POST', ...(body ? {body:JSON.stringify(body)} : {}) });
    if (path.endsWith('/resume') && result.execution) {
      await api(tenant() + '/executions/' + encodeURIComponent(result.execution.id) + '/run', { method:'POST' });
    }
    await load();
    if (selected) await open(selected.id);
  }
  return <main className="knowledge-page execution-page">
    <header className="knowledge-heading"><div><Link href="/dashboard">← Workspace</Link><h1>Execution monitoring</h1></div>
      <button disabled={busy} onClick={() => request(async () => { await load(); if (selected) await open(selected.id); })}>Refresh</button>
    </header>
    <p role="status">{busy ? 'Loading executions…' : runs.length + ' persisted executions'}</p>
    {error && <p role="alert" className="knowledge-error">{error}</p>}
    <div className="execution-columns">
      <section aria-label="Executions">{runs.map(run => <button key={run.id} className="execution-row" aria-pressed={selected?.id === run.id} disabled={busy} onClick={() => request(() => open(run.id))}>
        <strong>{run.status} · {run.stepCount} steps</strong><small>{run.id}</small><small>{new Date(run.createdAt).toLocaleString()} · {(run.totalCostMicrocents ?? 0).toLocaleString()} microcents</small>
      </button>)}</section>
      <section className="knowledge-item execution-detail">{selected ? <>
        <h2>{selected.status}</h2><p>Current node {selected.currentNodeKey ?? '—'} · {(selected.totalCostMicrocents ?? 0).toLocaleString()} microcents</p>
        {canCancel && selected.evaluatorCanModify !== false && ['QUEUED','RUNNING'].includes(selected.status) && <button disabled={busy} onClick={() => request(() => update('/executions/' + selected.id + '/run'))}>Continue execution</button>}
        {canCancel && !evaluator && ['QUEUED','RUNNING','AWAITING_APPROVAL'].includes(selected.status) && <button disabled={busy} onClick={() => request(() => update('/executions/' + selected.id + '/cancel'))}>Cancel execution</button>}
        <h3>Checkpoints</h3>{selected.checkpoints.length ? <ol>{selected.checkpoints.map(checkpoint => <li key={checkpoint.id}>#{checkpoint.stepIndex} {checkpoint.phase} · {checkpoint.nodeKey}</li>)}</ol> : <p>No checkpoints recorded.</p>}
        <h3>Approvals</h3>{selected.approvalRequests.length ? selected.approvalRequests.map(approval => <div className="execution-approval" key={approval.id}>
          <span>{approval.toolName} · {approval.status}</span>
          {canApprove && approval.evaluatorCanModify !== false && approval.status === 'PENDING' && new Date(approval.expiresAt) > new Date() && <button disabled={busy} onClick={() => request(() => update('/approvals/' + approval.id + '/decision', {decision:'APPROVED'}))}>Approve</button>}
          {canApprove && approval.evaluatorCanModify !== false && approval.status === 'APPROVED' && selected.status === 'AWAITING_APPROVAL' && <button disabled={busy} onClick={() => request(() => update('/approvals/' + approval.id + '/resume'))}>Resume</button>}
        </div>) : <p>No approval requests.</p>}
        <h3>Steps</h3>{selected.steps.length ? <ol>{selected.steps.map(step => <li key={step.id}>#{step.stepIndex} {step.nodeKey} · {step.status}{step.outputJson?.ticketId && <small> · Ticket {step.outputJson.ticketId}</small>}</li>)}</ol> : <p>No steps recorded.</p>}
      </> : <p>Select an execution to inspect its status, checkpoints and approvals.</p>}</section>
    </div>
  </main>;
}
