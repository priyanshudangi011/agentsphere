'use client';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { api, session } from '../lib/api';
import '../knowledge/knowledge.css';

type Key = { id: string; name: string; keyPrefix: string; scopes: string[]; expiresAt: string | null; revokedAt: string | null };
type Identity = { role: string; user: { name: string }; evaluator?: boolean };
const scopes = ['agents:read', 'workflows:read', 'executions:read', 'knowledge:read'];
function endpoint() {
  const credentials = session();
  if (!credentials?.token || !credentials.tenantId) throw new Error('Sign in to open settings.');
  return '/tenants/' + encodeURIComponent(credentials.tenantId) + '/api-keys';
}
export default function Settings() {
  const [identity, setIdentity] = useState<Identity>();
  const [keys, setKeys] = useState<Key[]>([]);
  const [issued, setIssued] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const canManage = identity?.role === 'ORG_OWNER' && !identity.evaluator;
  const canRead = identity?.role === 'ORG_OWNER' || identity?.role === 'AUDITOR';
  const fail = (value: unknown) => setError(value instanceof Error ? value.message : 'API key request failed.');
  async function load() {
    const response = await api<{data: Key[]}>(endpoint());
    setKeys(response.data);
  }
  useEffect(() => { void (async () => {
    try {
      const account = await api<Identity>('/auth/me');
      setIdentity(account);
      if (['ORG_OWNER', 'AUDITOR'].includes(account.role)) await load();
    } catch (failure) { fail(failure); }
    finally { setBusy(false); }
  })(); }, []);
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const selected = values.getAll('scopes');
    if (!selected.length) { setError('Choose at least one scope.'); return; }
    setBusy(true); setError(''); setIssued('');
    try {
      const expires = String(values.get('expiresAt') ?? '');
      const response = await api<{apiKey: string}>(endpoint(), { method: 'POST', body: JSON.stringify({
        name: values.get('name'), scopes: selected, ...(expires ? { expiresAt: new Date(expires).toISOString() } : {}),
      }) });
      setIssued(response.apiKey);
      form.reset();
      await load();
    } catch (failure) { fail(failure); }
    finally { setBusy(false); }
  }
  async function revoke(id: string) {
    if (!window.confirm('Revoke this API key? Existing clients will lose access.')) return;
    setBusy(true); setError(''); setIssued('');
    try { await api(endpoint() + '/' + encodeURIComponent(id), { method: 'DELETE' }); await load(); }
    catch (failure) { fail(failure); }
    finally { setBusy(false); }
  }
  return <main className="knowledge-page">
    <Link href="/dashboard">← Workspace</Link><h1>Settings and security</h1>
    {identity && <p>{identity.user.name} · {identity.role.replaceAll('_', ' ')}</p>}
    {error && <p role="alert" className="knowledge-error">{error}</p>}
    {busy && <p role="status">Working…</p>}
    <h2>Scoped API keys</h2>
    {canRead && identity?.evaluator && <p>Key issuance and revocation are disabled in the public evaluator workspace.</p>}
    {!canRead && identity && <p>Your role does not have access to API keys.</p>}
    {canManage && <form onSubmit={create} className="knowledge-upload resource-form">
      <label>Key name<input name="name" minLength={2} required/></label>
      <label>Expiry date<input name="expiresAt" type="date"/></label>
      <fieldset><legend>Read scopes</legend>{scopes.map(scope => <label key={scope}><input name="scopes" value={scope} type="checkbox"/> {scope}</label>)}</fieldset>
      <button disabled={busy}>Create API key</button>
    </form>}
    {issued && <section className="knowledge-item"><p>Copy this key now. It is shown only once.</p><input aria-label="New API key" readOnly value={issued}/><button onClick={() => setIssued('')}>Hide key</button></section>}
    {canRead && !keys.length && !busy && <p>No API keys.</p>}
    {keys.map(key => <article className="knowledge-item knowledge-document" key={key.id}><div><b>{key.name}</b><small>{key.keyPrefix} · {key.scopes.join(', ')}</small><small>{key.expiresAt ? 'Expires ' + new Date(key.expiresAt).toLocaleDateString() : 'No expiry'}</small></div><span>{key.revokedAt ? 'Revoked' : key.expiresAt && new Date(key.expiresAt) <= new Date() ? 'Expired' : 'Active'}</span>
      {canManage && !key.revokedAt && <button disabled={busy} onClick={() => revoke(key.id)}>Revoke</button>}</article>)}
  </main>;
}
