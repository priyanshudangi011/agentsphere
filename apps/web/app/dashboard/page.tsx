'use client';
import './dashboard.css';
import './evaluator.css';
import { useEffect, useState } from 'react';
import { api, session } from '../lib/api';
import Link from 'next/link';
import { Activity, ArrowRight, Bell, BookOpen, Bot, ChartNoAxesColumn, ChevronDown, ClipboardList, GitBranch, Layers3, LogOut, Menu, MessageSquare, Plug, Settings, ShieldCheck, Users, Workflow } from 'lucide-react';

const views = {
  ORG_OWNER: { title: 'Organization overview', links: ['agents','workflows','builder','playground','knowledge','executions','approvals','integrations','usage','team','audit','settings'] },
  AI_BUILDER: { title: 'Agent and workflow studio', links: ['agents','workflows','builder','playground','knowledge','executions','integrations','usage'] },
  WORKFLOW_OPERATOR: { title: 'Workflow operations', links: ['agents','workflows','playground','knowledge','executions','approvals','usage'] },
  AUDITOR: { title: 'Audit overview', links: ['agents','workflows','knowledge','executions','approvals','usage','team','audit','settings'] },
  PLATFORM_ADMIN: { title: 'Platform administration', links: ['agents','workflows','knowledge','executions','integrations','usage','team','audit'] },
} as const;
const modules = {
  agents:['Agents',Bot], workflows:['Workflows',Workflow], builder:['Workflow builder',GitBranch], playground:['Agent playground',MessageSquare],
  knowledge:['Knowledge library',BookOpen], executions:['Execution monitoring',Activity], approvals:['Approval inbox',ShieldCheck],
  integrations:['Integrations',Plug], usage:['Usage and budget',ChartNoAxesColumn], team:['Team',Users], audit:['Audit log',ClipboardList], settings:['Settings and security',Settings],
} as const;
type Metric = 'agents'|'workflows'|'executions'|'pendingApprovals';
type Overview = Record<Metric,number> & {usage:{inputTokens:number|null;outputTokens:number|null;costMicrocents:number|null}};
type Identity = { user:{name:string}; tenant?:{name:string}; tenantId:string; role:keyof typeof views; readOnly?:boolean; evaluator?:boolean; workspaceName?:string };
type Execution = {id:string; status:string; createdAt:string; stepCount:number; workflow?:{name:string}; agent?:{name:string}};
type Agent = {id:string; name:string; description:string; category:string; isActive:boolean};
const metricLabels = { agents:'Agents', workflows:'Workflows', executions:'Executions', pendingApprovals:'Pending approvals' };
const metricIcons = { agents: Bot, workflows: Workflow, executions: Activity, pendingApprovals: ShieldCheck };
const roleName = (role:string) => role.replaceAll('_',' ').toLowerCase();
const labelStatus = (value:string) => value.replaceAll('_',' ').toLowerCase();
function dayLabel(value: Date) { return new Intl.DateTimeFormat(undefined,{weekday:'short',timeZone:'UTC'}).format(value); }

export default function Dashboard() {
  const [state,setState] = useState<{identity:Identity; overview:Overview}>();
  const [error,setError] = useState('');
  const [runs,setRuns] = useState<Execution[]>([]);
  const [agents,setAgents] = useState<Agent[]>([]);
  const [unavailable,setUnavailable] = useState<string[]>([]);
  const [activityLoaded,setActivityLoaded] = useState(false);
  const [collapsed,setCollapsed] = useState(false);
  useEffect(() => {
    let live = true;
    async function load() {
      if (!session()?.token) throw new Error('Sign in to open your workspace.');
      const identity = await api<Identity>('/auth/me');
      if (!Object.hasOwn(views,identity.role)) throw new Error('This role cannot open the workspace.');
      const root = '/tenants/' + encodeURIComponent(identity.tenantId);
      const overview = await api<Overview>(root + '/dashboard');
      if (live) setState({identity,overview});
      const [executionResponse, agentResponse] = await Promise.allSettled([
        api<{data:Execution[]}>(root+'/executions'), api<{data:Agent[]}>(root+'/agents'),
      ]);
      if (!live) return;
      if (executionResponse.status === 'fulfilled') setRuns(executionResponse.value.data);
      if (agentResponse.status === 'fulfilled') setAgents(agentResponse.value.data.slice(0,3));
      setUnavailable([...(executionResponse.status === 'rejected' ? ['executions'] : []), ...(agentResponse.status === 'rejected' ? ['agents'] : [])]);
      setActivityLoaded(true);
    }
    load().catch(failure => { if(live) setError(failure instanceof Error ? failure.message : 'Unable to load the workspace.'); });
    return () => { live = false; };
  },[]);
  if (!state) return <main className="dash-content"><h1>Workspace</h1><p role={error ? 'alert' : 'status'}>{error || 'Loading workspace…'}</p><Link href="/login">Sign in</Link></main>;

  const {identity,overview} = state;
  const view = views[identity.role];
  const links: readonly (keyof typeof modules)[] = view.links;
  const tokens = (overview.usage.inputTokens ?? 0) + (overview.usage.outputTokens ?? 0);
  const statuses = Object.entries(runs.reduce<Record<string,number>>((acc,run) => { acc[run.status]=(acc[run.status]??0)+1; return acc; },{}));
  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate());
  const days = Array.from({length:7}, (_, index) => {
    const date = new Date(today - (6-index)*86400000);
    const key = date.toISOString().slice(0,10);
    return { key, short:dayLabel(date), count:runs.filter(run=>run.createdAt.slice(0,10)===key).length };
  });
  const max = Math.max(1,...days.map(day=>day.count));
  const workspace = identity.workspaceName ?? identity.tenant?.name ?? 'Tenant workspace';
  function logout() {
    localStorage.removeItem('agentsphere_access_token');
    localStorage.removeItem('agentsphere_tenant_id');
    window.location.assign('/login');
  }
  return <main className={'workspace evaluator-workspace' + (collapsed ? ' is-collapsed' : '')}>
    <aside className="side">
      <Link href="/" className="ws-brand" aria-label="AgentSphere home"><Layers3 size={21}/><span>AgentSphere</span></Link>
      <div className="side-caption">WORKSPACE</div>
      <nav className="side-nav" aria-label="Workspace">
        {links.map(link=>{const [label,Icon]=modules[link];return <Link key={link} href={'/'+link} aria-label={label} title={label}><Icon size={17}/><span>{label}</span></Link>;})}
      </nav>
      <div className="side-bottom"><span className="avatar">{identity.user.name?.slice(0,2).toUpperCase()}</span><div><b>{identity.user.name}</b><small>{roleName(identity.role)}</small></div></div>
    </aside>
    <section className="content">
      <header className="topbar">
        <div className="toolbar-side"><button type="button" aria-label="Toggle workspace navigation" aria-expanded={!collapsed} onClick={()=>setCollapsed(value=>!value)}><Menu size={18}/></button>
          <details className="toolbar-menu"><summary><span>{workspace}</span><ChevronDown size={15}/></summary><div><strong>{workspace}</strong><p>Current authorized workspace</p>{identity.evaluator && <a href="/demo">Choose another evaluator role</a>}</div></details></div>
        <div className="toolbar-side">
          <details className="toolbar-menu dropdown-end"><summary aria-label="Notifications"><Bell size={17}/><span className="notification-count">{overview.pendingApprovals}</span></summary><div><strong>Notifications</strong><p>{overview.pendingApprovals} approval requests are pending.</p>{links.includes('approvals') && <Link href="/approvals">Open approval inbox</Link>}</div></details>
          <details className="toolbar-menu dropdown-end"><summary aria-label="Profile menu" className="avatar">{identity.user.name?.slice(0,2).toUpperCase()}</summary><div><strong>{identity.user.name}</strong><p>{roleName(identity.role)}</p>{identity.evaluator && <a href="/demo">Switch demo role</a>}</div></details>
          <button type="button" onClick={logout}><LogOut size={16}/><span>Sign out</span></button>
        </div>
      </header>
      <div className="dash-content">
        <header className="workspace-intro">
          <div><p className="eyebrow">{identity.evaluator ? 'Isolated evaluator workspace' : 'WORKSPACE OVERVIEW'}</p><h1>{view.title}</h1>
            <p>{identity.evaluator ? (identity.readOnly ? 'Read-only preview. Switch roles to explore permitted sandbox actions.' : 'Limited sandbox actions are enabled. Use synthetic files and prompts only.') : 'Monitor workflows, review approvals, and track usage across this tenant.'}</p>
          </div>
          <div className="quick-actions">{links.includes('builder') && <Link className="quick-primary" href="/builder"><GitBranch size={16}/> Open builder</Link>}
            {links.includes('playground') && <Link href="/playground"><MessageSquare size={16}/> Explore playground</Link>}
            <Link href="/knowledge"><BookOpen size={16}/> Browse knowledge</Link></div>
        </header>
        <div className="metric-grid">{(Object.keys(metricLabels) as Metric[]).map(metric=>{const Icon=metricIcons[metric];return <article className="metric" key={metric}><div><small>{metricLabels[metric]}</small><strong>{overview[metric].toLocaleString()}</strong></div><Icon size={20}/></article>;})}</div>
        <div className="dash-grid activity-grid" aria-busy={!activityLoaded}>
          <section className="panel"><div className="panel-head"><div><h2>Execution activity</h2><p>{activityLoaded ? 'Last seven UTC days · ' + runs.length + ' recent records' : 'Loading recorded activity…'}</p></div><Activity size={18}/></div>
            {!activityLoaded ? <p role="status">Loading execution activity…</p> : unavailable.includes('executions') ? <p role="status">Execution activity is unavailable.</p> : <div className="activity-bars" role="list" aria-label="Execution activity by day">
              {days.map(day=><div role="listitem" key={day.key} className="activity-day"><span>{day.count}</span><div className="bar-wrap"><div className="activity-bar" style={{height: (day.count / max * 100)+'%'}}/></div><span>{day.short}</span></div>)}
            </div>}
          </section>
          <section className="panel"><h2>Execution status</h2>
          {!activityLoaded ? <p>Loading execution status…</p> : !statuses.length && <p>No recent execution data.</p>}
          {statuses.map(([status,count])=><div className="distribution" key={status}><div><span>{labelStatus(status)}</span><strong>{count}</strong></div><progress aria-label={labelStatus(status)} value={count} max={runs.length || 1}/></div>)}
          </section>
        </div>
        <div className="dash-grid activity-grid">
          <section className="panel"><div className="panel-head"><h2>Recent executions</h2><Link href="/executions" className="outline">View all <ArrowRight size={15}/></Link></div>
            {!activityLoaded ? <p>Loading recent executions…</p> : runs.length ? runs.slice(0,5).map(run=><div className="run" key={run.id}><span><b>{run.workflow?.name ?? run.agent?.name ?? 'Execution ' + run.id.slice(-6)}</b><small>{new Date(run.createdAt).toLocaleString()}</small></span><span className={'run-status '+run.status.toLowerCase()}>{labelStatus(run.status)}</span></div>) : <p>No recent executions.</p>}
          </section>
          <section className="panel"><h2>Tenant usage</h2><strong className="usage-total">{tokens.toLocaleString()} tokens</strong>
            {([['Input',overview.usage.inputTokens??0],['Output',overview.usage.outputTokens??0]] as const).map(([label,count])=><div key={label} className="usage-row"><span>{label}</span><progress aria-label={label+' tokens'} value={count} max={tokens || 1}/><span>{count.toLocaleString()}</span></div>)}
            <p>{(overview.usage.costMicrocents??0).toLocaleString()} recorded microcents</p><Link className="outline" href="/usage">Usage details <ArrowRight size={15}/></Link>
          </section>
        </div>
        <section className="panel roster"><div className="panel-head"><h2>Agent roster</h2><Link href="/agents" className="outline">Browse agent inventory <ArrowRight size={15}/></Link></div>
          {!activityLoaded ? <p>Loading agent roster…</p> : unavailable.includes('agents') ? <p>Agent inventory is unavailable.</p> : !agents.length ? <p>No agents in this workspace.</p> :
            <div className="roster-grid">{agents.map(agent=><div key={agent.id}><Bot size={20}/><strong>{agent.name}</strong><span>{agent.category} · {agent.isActive ? 'active' : 'inactive'}</span></div>)}</div>}
        </section>
      </div>
    </section>
  </main>;
}
