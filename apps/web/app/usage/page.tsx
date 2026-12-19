'use client';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { api, session } from '../lib/api';
import '../knowledge/knowledge.css';

type Budget = { data: { limitMicrocents: number; spentMicrocents: number; reservedMicrocents: number } | null; defaultLimitMicrocents: number; periodEnd: string };
type Usage = { inputTokens: number | null; outputTokens: number | null; costMicrocents: number | null };
function tenant() {
  const current = session();
  if (!current?.token || !current.tenantId) throw new Error('Sign in to view usage.');
  return '/tenants/' + encodeURIComponent(current.tenantId);
}
export default function UsagePage() {
  const [usage, setUsage] = useState<Usage>();
  const [budget, setBudget] = useState<Budget>();
  const [owner, setOwner] = useState(false);
  const [limit, setLimit] = useState('');
  const [busy, setBusy] = useState(true);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const fail = (failure: unknown) => setError(failure instanceof Error ? failure.message : 'Usage request failed.');
  useEffect(() => { void (async () => {
    try {
      const [stats, current, identity] = await Promise.all([api<{usage: Usage}>(tenant() + '/dashboard'),
        api<Budget>(tenant() + '/budget'), api<{role: string;evaluator?:boolean}>('/auth/me')]);
      setUsage(stats.usage); setBudget(current); setOwner(identity.role === 'ORG_OWNER' && !identity.evaluator);
      setLimit(String(current.data?.limitMicrocents ?? current.defaultLimitMicrocents));
    } catch (failure) { fail(failure); }
    finally { setBusy(false); }
  })(); }, []);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setStatus(''); setBusy(true);
    try {
      const response = await api<Budget>(tenant() + '/budget', { method: 'PUT', body: JSON.stringify({ limitMicrocents: Number(limit) }) });
      setBudget(response); setStatus('Monthly budget saved.');
    } catch (failure) { fail(failure); }
    finally { setBusy(false); }
  }
  return <main className="knowledge-page">
    <Link href="/dashboard">← Workspace</Link><h1>Usage and budget</h1>
    {busy && <p role="status">Working…</p>}{error && <p role="alert" className="knowledge-error">{error}</p>}
    {usage && <section className="knowledge-item"><h2>Recorded usage</h2><p>{(usage.inputTokens ?? 0).toLocaleString()} input tokens · {(usage.outputTokens ?? 0).toLocaleString()} output tokens · {(usage.costMicrocents ?? 0).toLocaleString()} microcents</p></section>}
    {budget && <section className="knowledge-item"><h2>Monthly budget</h2><p>Current period ends {new Date(budget.periodEnd).toLocaleDateString()}.</p>
      <p>{(budget.data?.spentMicrocents ?? 0).toLocaleString()} spent · {(budget.data?.reservedMicrocents ?? 0).toLocaleString()} reserved · {(budget.data?.limitMicrocents ?? budget.defaultLimitMicrocents).toLocaleString()} microcents limit</p>
      {owner && <form onSubmit={save} className="resource-form"><label>Monthly limit in microcents<input type="number" min="0" max="1000000000" step="1" required value={limit} onChange={event => setLimit(event.target.value)}/></label><button disabled={busy}>Save budget</button></form>}
      {status && <p role="status">{status}</p>}
    </section>}
  </main>;
}
