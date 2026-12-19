'use client';
import './dashboard.css';
import { useEffect, useState } from 'react';
import { api, session } from '../lib/api';

const views = {
  ORG_OWNER: { title: 'Organization overview', links: ['builder', 'knowledge', 'executions', 'playground'], metrics: ['agents', 'workflows', 'executions', 'pendingApprovals'] },
  AI_BUILDER: { title: 'Agent and workflow studio', links: ['builder', 'knowledge', 'playground', 'executions'], metrics: ['agents', 'workflows', 'executions'] },
  WORKFLOW_OPERATOR: { title: 'Workflow operations', links: ['executions', 'knowledge', 'playground'], metrics: ['executions', 'pendingApprovals'] },
  AUDITOR: { title: 'Audit overview', links: ['executions', 'knowledge'], metrics: ['executions', 'pendingApprovals'] },
  PLATFORM_ADMIN: { title: 'Platform administration', links: ['executions', 'knowledge'], metrics: ['agents', 'workflows', 'executions'] },
} as const;
const labels = { builder: 'Workflow builder', knowledge: 'Knowledge library', executions: 'Execution monitoring', playground: 'Agent playground', agents: 'Agents', workflows: 'Workflows', executionsMetric: 'Executions', pendingApprovals: 'Pending approvals' };
type Metric = 'agents' | 'workflows' | 'executions' | 'pendingApprovals';
type Overview = Record<Metric, number> & { usage: { inputTokens: number | null; outputTokens: number | null; costMicrocents: number | null } };
type Identity = { user: { name: string }; role: keyof typeof views; tenantId: string };

export default function Dashboard() {
  const [state, setState] = useState<{ identity: Identity; overview: Overview }>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    async function load() {
      if (!session()?.token) throw new Error('Sign in to open your workspace.');
      const identity = await api<Identity>('/auth/me');
      if (!Object.hasOwn(views, identity.role)) throw new Error('This role cannot open the workspace.');
      const overview = await api<Overview>(`/tenants/${encodeURIComponent(identity.tenantId)}/dashboard`);
      if (active) setState({ identity, overview });
    }
    load().catch((failure: unknown) => { if (active) setError(failure instanceof Error ? failure.message : 'Unable to load the workspace.'); });
    return () => { active = false; };
  }, []);

  if (!state) return <main className="dash-content"><h1>Workspace</h1><p role={error ? 'alert' : 'status'}>{error || 'Loading workspace…'}</p><a href="/">Return home</a></main>;
  const { identity, overview } = state;
  const view = views[identity.role];
  return <main className="workspace">
    <aside className="side">
      <div className="ws-brand">AgentSphere</div>
      <nav className="side-nav" aria-label="Workspace">{view.links.map(link => <a key={link} href={`/${link}`}>{labels[link]}</a>)}</nav>
      <div className="side-bottom"><div><b>{identity.user.name}</b><small>{identity.role.replaceAll('_', ' ')}</small></div></div>
    </aside>
    <section className="content"><div className="dash-content">
      <h1>{view.title}</h1>
      <div className="metric-grid">{view.metrics.map(metric => <article className="metric" key={metric}><small>{metric === 'executions' ? labels.executionsMetric : labels[metric]}</small><strong>{overview[metric]}</strong></article>)}</div>
      <section className="panel"><h2>Tenant usage</h2><p>{overview.usage.inputTokens ?? 0} input tokens · {overview.usage.outputTokens ?? 0} output tokens · {overview.usage.costMicrocents ?? 0} microcents</p></section>
    </div></section>
  </main>;
}
