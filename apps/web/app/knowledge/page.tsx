'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { api, session } from '../lib/api';
export default function Knowledge() {
  const [libraries, setLibraries] = useState<Array<{id:string; name:string}>>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const state = session();
    if (state?.tenantId) api<{data: typeof libraries}>(`/tenants/${state.tenantId}/knowledge/libraries`)
      .then(result => setLibraries(result.data)).catch(() => undefined);
  }, []);
  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const state = session();
    if (!state?.tenantId || busy) return;
    const form = event.currentTarget;
    const body = new FormData(form);
    setBusy(true);
    setStatus('Uploading and indexing…');
    try {
      await api(`/tenants/${state.tenantId}/knowledge/documents`, { method: 'POST', body });
      form.reset();
      await load();
      setStatus('Document indexed. It is available in authorized search.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  }
 const [q,setQ]=useState(''); const [rows,setRows]=useState<Array<{content:string;citation:{title:string}}>>([]); const [docs,setDocs]=useState<any[]>([]); const [status,setStatus]=useState('Search your tenant-authorized knowledge'); const load=async()=>{const s=session();if(!s?.tenantId)return;const r=await api<{data:any[]}>(`/tenants/${s.tenantId}/knowledge/documents`);setDocs(r.data)}; const search=async()=>{const s=session(); if(!s?.tenantId){setStatus('Sign in to search knowledge');return} try{setStatus('Searching pgvector…'); const r=await api<{results:Array<{content:string;citation:{title:string}}> }>(`/tenants/${s.tenantId}/knowledge/vector-search?q=${encodeURIComponent(q)}`); setRows(r.results); setStatus(`${r.results.length} authorized citations · provider: pgvector`)}catch(e){setStatus(e instanceof Error?e.message:'Search failed')}}; const revoke=async(id:string)=>{const s=session();if(!s?.tenantId)return;await api(`/tenants/${s.tenantId}/knowledge/documents/${id}/revoke`,{method:'POST'});load()}; const remove=async(id:string)=>{const s=session();if(!s?.tenantId)return;await api(`/tenants/${s.tenantId}/knowledge/documents/${id}`,{method:'DELETE'});load()}; return <main style={{maxWidth:960,margin:'40px auto',padding:24,fontFamily:'system-ui'}}><a href="/dashboard">← Workspace</a><h1>Knowledge management</h1><p>Tenant-scoped indexing, vector retrieval and revocation controls.</p>{libraries.length > 0 && <form onSubmit={upload}><label>Library <select name="knowledgeBaseId" required>{libraries.map(library => <option key={library.id} value={library.id}>{library.name}</option>)}</select></label><label>Document <input name="file" type="file" accept=".pdf,.docx,.txt,.md,.csv" required /></label><button disabled={busy}>{busy ? 'Indexing…' : 'Upload document'}</button></form>}<button onClick={load}>Refresh documents</button>{docs.map(d=><div key={d.id} style={{padding:10,borderBottom:'1px solid #ddd'}}><b>{d.title}</b> · {d.status} · {d.sourceFilename}<button onClick={()=>revoke(d.id)} style={{marginLeft:8}}>Revoke</button><button onClick={()=>remove(d.id)} style={{marginLeft:8}}>Delete</button></div>)}<div style={{display:'flex',gap:8,marginTop:20}}><input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search policies, orders, guides…" style={{flex:1,padding:12}}/><button onClick={search} disabled={!q.trim()}>Search</button></div><p role="status">{status}</p>{rows.map((r,i)=><article key={i} style={{padding:16,margin:'12px 0',border:'1px solid #ddd',borderRadius:10}}><b>{r.citation.title}</b><p>{r.content}</p><small>Authorized citation · vector similarity</small></article>)}</main> }
