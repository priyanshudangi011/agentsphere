'use client';
import Link from 'next/link';
import { Bot } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { api, session } from '../lib/api';
import '../knowledge/knowledge.css';

type Agent = { id: string; name: string; slug: string; description: string; category: string };
function endpoint() {
  const current = session();
  if (!current?.token || !current.tenantId) throw new Error('Sign in to access agents.');
  return '/tenants/' + encodeURIComponent(current.tenantId) + '/agents';
}
export default function Agents() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [editable, setEditable] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const fail = (err: unknown) => setError(err instanceof Error ? err.message : 'Unable to load agents.');
  useEffect(() => {
    async function initialize() {
      try {
        const [listing, identity] = await Promise.all([api<{data: Agent[]}>(endpoint()), api<{role: string}>('/auth/me')]);
        setAgents(listing.data);
        setEditable(['ORG_OWNER', 'AI_BUILDER'].includes(identity.role));
      } catch (failure) { fail(failure); }
      finally { setBusy(false); }
    }
    void initialize();
  }, []);
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const form = event.currentTarget;
    try {
      const agent = await api<Agent>(endpoint(), { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(form))) });
      setAgents(previous => [agent, ...previous]);
      form.reset();
    } catch (failure) { fail(failure); }
    finally { setBusy(false); }
  }
  return <main className="knowledge-page">
    <Link href="/dashboard">← Workspace</Link><h1>Agents</h1><p>Manage agents available to this tenant.</p>
    {error && <p role="alert" className="knowledge-error">{error}</p>}
    {editable && <form className="knowledge-upload resource-form" onSubmit={create}>
      <h2>Create an agent</h2>
      <label>Name<input name="name" minLength={2} required/></label>
      <label>Slug<input name="slug" pattern="[a-z0-9\-]+" required title="Lowercase letters, numbers and hyphens"/></label>
      <label>Description<input name="description"/></label>
      <button disabled={busy}>Create agent</button>
    </form>}
    {!agents.length && <p role="status">{busy ? 'Loading agents…' : 'No agents to display.'}</p>}
    {agents.map(agent => <article className="knowledge-item knowledge-document" key={agent.id}><Bot size={21}/><div><b>{agent.name}</b><small>{agent.description || agent.slug}</small></div><span className="knowledge-badge">{agent.category}</span></article>)}
  </main>;
}
