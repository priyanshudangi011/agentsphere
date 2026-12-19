'use client';
import './dashboard.css';
import { useEffect, useState } from 'react';
import { api, session } from '../lib/api';
import Link from 'next/link';
import { Activity, ArrowRight, BookOpen, Bot, ChartNoAxesColumn, GitBranch, Layers3, LogOut, Menu, MessageSquare, Settings, ShieldCheck } from 'lucide-react';

const views = {
  ORG_OWNER: { title: 'Organization overview', links: ['agents', 'builder', 'knowledge', 'executions', 'approvals', 'playground', 'usage', 'settings'], metrics: ['agents', 'workflows', 'executions', 'pendingApprovals'] },
  AI_BUILDER: { title: 'Agent and workflow studio', links: ['agents', 'builder', 'knowledge', 'playground', 'executions'], metrics: ['agents', 'workflows', 'executions'] },
  WORKFLOW_OPERATOR: { title: 'Workflow operations', links: ['executions', 'approvals', 'knowledge', 'playground'], metrics: ['executions', 'pendingApprovals'] },
  AUDITOR: { title: 'Audit overview', links: ['executions', 'approvals', 'knowledge', 'usage', 'settings'], metrics: ['executions', 'pendingApprovals'] },
  PLATFORM_ADMIN: { title: 'Platform administration', links: ['executions', 'knowledge'], metrics: ['agents', 'workflows', 'executions'] },
} as const;
const labels = { builder: 'Workflow builder', knowledge: 'Knowledge library', executions: 'Execution monitoring', playground: 'Agent playground', agents: 'Agents', approvals: 'Approval inbox', usage: 'Usage and budget', settings: 'Settings and security', workflows: 'Workflows', executionsMetric: 'Executions', pendingApprovals: 'Pending approvals' };
type Metric = 'agents' | 'workflows' | 'executions' | 'pendingApprovals';
type Overview = Record<Metric, number> & { usage: { inputTokens: number | null; outputTokens: number | null; costMicrocents: number | null } };
type Identity = { user: { name: string }; role: keyof typeof views; tenantId: string; readOnly?: boolean };
type Execution = { id: string; status: string; createdAt: string; stepCount: number };
const icons = { builder: GitBranch, knowledge: BookOpen, executions: Activity, playground: MessageSquare, agents: Bot, approvals: ShieldCheck, usage: ChartNoAxesColumn, settings: Settings };

export default function Dashboard() {
  const [state, setState] = useState<{ identity: Identity; overview: Overview }>();
  const [error, setError] = useState('');
  const [runs, setRuns] = useState<Execution[]>([]);
  const [runError, setRunError] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    let active = true;
    async function load() {
      if (!session()?.token) throw new Error('Sign in to open your workspace.');
      const identity = await api<Identity>('/auth/me');
      if (!Object.hasOwn(views, identity.role)) throw new Error('This role cannot open the workspace.');
      const overview = await api<Overview>(`/tenants/${encodeURIComponent(identity.tenantId)}/dashboard`);
      if (active) setState({ identity, overview });
      try {
        const recent = await api<{ data: Execution[] }>('/tenants/' + encodeURIComponent(identity.tenantId) + '/executions');
        if (active) setRuns(recent.data.slice(0, 6));
      } catch { if (active) setRunError(true); }
    }
    load().catch((failure: unknown) => { if (active) setError(failure instanceof Error ? failure.message : 'Unable to load the workspace.'); });
    return () => { active = false; };
  }, []);

  if (!state) return <main className="dash-content"><h1>Workspace</h1><p role={error ? 'alert' : 'status'}>{error || 'Loading workspace…'}</p><Link href="/login">Sign in</Link></main>;
  const { identity, overview } = state;
  const view = views[identity.role];
  const tokens = (overview.usage.inputTokens ?? 0) + (overview.usage.outputTokens ?? 0);
  return <main className={'workspace' + (collapsed ? ' is-collapsed' : '')}>
    <aside className="side">
      <Link href="/" className="ws-brand" aria-label="AgentSphere home"><Layers3 size={21}/><span>AgentSphere</span></Link>
      <nav className="side-nav" aria-label="Workspace">{view.links.filter(link => !identity.readOnly || link !== 'playground').map(link => { const Icon = icons[link]; return <Link key={link} href={`/${link}`} aria-label={labels[link]} title={labels[link]}><Icon size={17}/><span>{labels[link]}</span></Link>; })}</nav>
      <div className="side-bottom"><span className="avatar">{identity.user.name?.slice(0, 2).toUpperCase()}</span><div><b>{identity.user.name}</b><small>{identity.role.replaceAll('_', ' ')}</small></div></div>
    </aside>
    <section className="content">
      <header className="topbar"><button type="button" aria-label="Toggle workspace navigation" aria-expanded={!collapsed} onClick={() => setCollapsed(value => !value)}><Menu size={18}/></button><button type="button" onClick={() => { localStorage.removeItem('agentsphere_access_token'); localStorage.removeItem('agentsphere_tenant_id'); window.location.assign('/login'); }}><LogOut size={16}/> Sign out</button></header>
      <div className="dash-content">
      <div className="dash-head"><div><p className="eyebrow">{identity.readOnly ? 'Read-only demo workspace' : 'Workspace overview'}</p><h1>{view.title}</h1></div></div>
      <div className="metric-grid">{view.metrics.map(metric => <article className="metric" key={metric}><small>{metric === 'executions' ? labels.executionsMetric : labels[metric]}</small><strong>{overview[metric]}</strong></article>)}</div>
      <div className="dash-grid">
        <section className="panel"><div className="panel-head"><h2>Recent executions</h2><Link href="/executions" className="outline">View all <ArrowRight size={15}/></Link></div>
          {runError ? <p role="status">Execution activity is unavailable.</p> : runs.length ? runs.map(run => <div className="run" key={run.id}><span><b>{run.status.replaceAll('_', ' ')}</b><small>{new Date(run.createdAt).toLocaleString()}</small></span><span>{run.stepCount} steps</span></div>) : <p>No recent executions.</p>}
        </section>
        <section className="panel"><h2>Tenant usage</h2><strong className="usage-total">{tokens.toLocaleString()} tokens</strong>
          {([['Input', overview.usage.inputTokens ?? 0], ['Output', overview.usage.outputTokens ?? 0]] as const).map(([label, count]) => <div key={label} className="usage-row"><span>{label}</span><progress aria-label={label + ' tokens'} value={count} max={tokens || 1}/><span>{count.toLocaleString()}</span></div>)}
          <p>{(overview.usage.costMicrocents ?? 0).toLocaleString()} microcents</p>
        </section>
      </div>
    </div></section>
  </main>;
}
