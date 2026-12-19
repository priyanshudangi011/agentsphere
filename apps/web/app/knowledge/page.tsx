'use client';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { FileText, Search, UploadCloud } from 'lucide-react';
import { api, session } from '../lib/api';
import './knowledge.css';

type Library = { id: string; name: string };
type Document = { id: string; title: string; sourceFilename: string; status: string };
type Result = { content: string; citation: { title: string; chunkId: string } };
function root() {
  const state = session();
  if (!state?.token || !state.tenantId) throw new Error('Sign in to access knowledge.');
  return '/tenants/' + encodeURIComponent(state.tenantId) + '/knowledge';
}

export default function Knowledge() {
  const [libraries, setLibraries] = useState<Library[]>([]);
  const [role, setRole] = useState('');
  const [evaluator, setEvaluator] = useState(false);
  const [docs, setDocs] = useState<Document[]>([]);
  const [file, setFile] = useState<File>();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Result[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('Loading knowledge…');
  const [error, setError] = useState('');
  const fail = (failure: unknown) => setError(failure instanceof Error ? failure.message : 'Knowledge request failed.');
  async function load() {
    const response = await api<{data: Document[]}>(root() + '/documents');
    setDocs(response.data);
    setStatus(response.data.length + ' documents');
  }
  useEffect(() => {
    load().catch(failure => { setStatus(''); fail(failure); });
    if (!session()?.token) return;
    api<{role: string;readOnly?:boolean;evaluator?:boolean}>('/auth/me').then(async identity => {
      setRole(identity.role);
      setEvaluator(identity.evaluator === true);
      if (!identity.readOnly && (identity.role === 'ORG_OWNER' || identity.role === 'AI_BUILDER')) {
        const response = await api<{data: Library[]}>(root() + '/libraries');
        setLibraries(response.data);
      }
    }).catch(fail);
  }, []);
  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || busy) return;
    setBusy(true);
    setError('');
    setStatus('Uploading and indexing…');
    const form = event.currentTarget;
    const body = new FormData(form);
    body.set('file', file);
    try {
      await api(root() + '/documents', { method: 'POST', body });
      setFile(undefined);
      form.reset();
      await load();
      setStatus('Document indexed and available in authorized search.');
    } catch (failure) { fail(failure); setStatus(''); }
    finally { setBusy(false); }
  }
  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setStatus('Searching authorized sources…');
    try {
      const response = await api<{results: Result[]}>(root() + '/vector-search?q=' + encodeURIComponent(query.trim()));
      setResults(response.results);
      setStatus(response.results.length + ' authorized citations · pgvector');
    } catch (failure) { setResults([]); setStatus(''); fail(failure); }
    finally { setBusy(false); }
  }
  async function changeDocument(id: string, action: 'revoke' | 'delete') {
    setBusy(true);
    setError('');
    try {
      await api(root() + '/documents/' + encodeURIComponent(id) + (action === 'revoke' ? '/revoke' : ''), { method: action === 'revoke' ? 'POST' : 'DELETE' });
      setResults([]);
      await load();
    } catch (failure) { fail(failure); }
    finally { setBusy(false); }
  }
  return <main className="knowledge-page">
    <Link href="/dashboard">← Workspace</Link><h1>Knowledge management</h1>
    <p>Index documents and search the sources your role is authorized to use.</p>
    {libraries.length > 0 && <form className="knowledge-upload" onSubmit={upload}>
      <h2>Upload a document</h2>
      <label>Library <select name="knowledgeBaseId" required>{libraries.map(library => <option key={library.id} value={library.id}>{library.name}</option>)}</select></label>
      <label className="knowledge-drop" onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); setFile(event.dataTransfer.files[0]); }}>
        <UploadCloud size={26}/><span>{file?.name ?? 'Drop a file or choose a document'}</span><small>{evaluator ? 'Shared evaluator workspace · Synthetic TXT, up to 96 KB' : 'PDF, DOCX, TXT, Markdown or CSV'}</small>
        <input aria-label="Document" type="file" accept={evaluator ? '.txt' : '.pdf,.docx,.txt,.md,.csv'} onChange={event => setFile(event.target.files?.[0])} />
      </label>
      <button disabled={busy || !file}>Upload and index</button>
    </form>}
    <form className="knowledge-search" onSubmit={search}>
      <input aria-label="Search knowledge" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search policies, orders, guides…" />
      <button disabled={busy || query.trim().length < 2}><Search size={16}/> Search</button>
    </form>
    <p role="status">{status}</p>{error && <p className="knowledge-error" role="alert">{error}</p>}
    {results.map(result => <article className="knowledge-item" key={result.citation.chunkId}><b>{result.citation.title}</b><p>{result.content}</p><small>Authorized source</small></article>)}
    <div className="knowledge-heading"><h2>Documents</h2><button disabled={busy} onClick={() => load().catch(fail)}>Refresh</button></div>
    {docs.map(document => <article className="knowledge-item knowledge-document" key={document.id}>
      <FileText size={20}/><div><b>{document.title}</b><small>{document.sourceFilename}</small></div><span className="knowledge-badge">{document.status}</span>
      <div className="knowledge-actions">{!evaluator && (role === 'ORG_OWNER' || role === 'AI_BUILDER') && document.status !== 'REVOKED' && <button disabled={busy} onClick={() => changeDocument(document.id, 'revoke')}>Revoke</button>}{!evaluator && role === 'ORG_OWNER' && <button disabled={busy} onClick={() => { if (window.confirm('Delete this document from the library?')) void changeDocument(document.id, 'delete'); }}>Delete</button>}</div>
    </article>)}
  </main>;
}
