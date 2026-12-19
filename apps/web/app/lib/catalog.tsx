'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, session } from './api';
import '../knowledge/knowledge.css';

type Kind = 'workflows'|'integrations'|'team'|'audit';
type Entry = {id:string; name?:string; status?:string; action?:string; actorType?:string; resourceType?:string; createdAt?:string;
  providerType?:string; defaultModel?:string; isEnabled?:boolean; killSwitchActive?:boolean; publishedVersionId?:string;
  versions?:{status:string}[]; user?:{name:string;email:string}; role?:{slug:string} };
const headings = {
  workflows:['Workflow library','Open workflow versions in the visual builder.'],
  integrations:['Integrations','Inspect tenant provider configuration. Credential values are excluded.'],
  team:['Team directory','Review membership and assigned roles for this tenant.'],
  audit:['Audit log','Review recorded tenant events in timestamp order.'],
};
function details(kind:Kind, item:Entry) {
  if (kind==='integrations') return [item.name, [item.providerType,item.defaultModel].filter(Boolean).join(' · '),
    item.killSwitchActive ? 'Kill switch active' : item.isEnabled ? 'Enabled' : 'Disabled'];
  if (kind==='team') return [item.user?.name,item.user?.email,[item.role?.slug?.replaceAll('_',' '),item.status].filter(Boolean).join(' · ')];
  if (kind==='audit') return [item.action,[item.resourceType,item.actorType].filter(Boolean).join(' · '),item.createdAt ? new Date(item.createdAt).toLocaleString() : ''];
  return [item.name,'Workflow',item.versions?.[0]?.status ?? (item.publishedVersionId ? 'Published' : 'No published version')];
}
export function Catalog({kind}:{kind:Kind}) {
  const [rows,setRows]=useState<Entry[]>([]);
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState('');
  const [filter,setFilter]=useState('');
  const [heading,description]=headings[kind];
  async function load() {
    setBusy(true);setError('');
    try {
      const current=session();
      if(!current?.token || !current.tenantId)throw new Error('Sign in to open this workspace.');
      setRows((await api<{data:Entry[]}>('/tenants/'+encodeURIComponent(current.tenantId)+'/'+kind)).data);
    } catch(failure){setError(failure instanceof Error?failure.message:'Unable to load this catalog.');}
    finally{setBusy(false);}
  }
  useEffect(()=>{void load();},[kind]);
  const shown=rows.filter(row=>details(kind,row).join(' ').toLowerCase().includes(filter.trim().toLowerCase()));
  return <main className="knowledge-page">
    <Link href="/dashboard">← Workspace</Link>
    <div className="knowledge-heading"><h1>{heading}</h1><button disabled={busy} onClick={load}>Refresh</button></div>
    <p>{description}</p>
    <label className="catalog-filter">Filter {heading.toLowerCase()} <input value={filter} onChange={event=>setFilter(event.target.value)} placeholder="Search this list"/></label>
    {busy && <p role="status">Loading {heading.toLowerCase()}…</p>}
    {error && <p role="alert" className="knowledge-error">{error}</p>}
    {!busy && !error && shown.length===0 && <p>{rows.length ? 'No entries match this search.' : 'No entries recorded for this tenant.'}</p>}
    {shown.map(item=>{const [title,subtitle,status]=details(kind,item);return <article key={item.id} className="knowledge-item knowledge-document">
      <div><strong>{title}</strong><small>{subtitle}</small></div><span className="knowledge-badge">{status}</span>
      {kind==='workflows' && <Link className="catalog-link" href={'/builder?workflow='+encodeURIComponent(item.id)}>Open workflow</Link>}
    </article>;})}
  </main>;
}
