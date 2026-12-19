'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { api, session } from '../lib/api';
import './playground.css';

type Option = { id: string; name?: string; title?: string; isActive?: boolean };
type Message = { id: string; role: string; content: string; providerMode?: string; modelName?: string; citationsJson?: { chunkId: string; title: string }[] };
export default function Playground() {
  const [agents, setAgents] = useState<Option[]>([]);
  const [threads, setThreads] = useState<Option[]>([]);
  const [thread, setThread] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [identity, setIdentity] = useState<{readOnly?:boolean;evaluator?:boolean}>();
  const tenant = () => {
    const current = session();
    if (!current?.tenantId || !current.token) throw new Error('Sign in to use the playground.');
    return '/tenants/' + encodeURIComponent(current.tenantId);
  };
  const handleError = (failure: unknown) => setError(failure instanceof Error ? failure.message : 'Request failed.');
  useEffect(() => {
    async function load() {
      const root = tenant();
      const [available, saved, user] = await Promise.all([
        api<{data: Option[]}>(root + '/agents'), api<{data: Option[]}>(root + '/playground'), api<{readOnly?:boolean;evaluator?:boolean}>('/auth/me'),
      ]);
      setAgents(available.data.filter(agent => agent.isActive !== false));
      setThreads(saved.data);
      setIdentity(user);
    }
    load().catch(handleError);
  }, []);
  async function open(id: string) {
    setBusy(true); setError('');
    try {
      const response = await api<{data: Message[]}>(tenant() + '/playground/' + id + '/messages');
      setThread(id); setMessages(response.data);
    } catch (failure) { handleError(failure); }
    finally { setBusy(false); }
  }
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const agentId = new FormData(event.currentTarget).get('agentId');
    setBusy(true); setError('');
    try {
      const created = await api<Option>(tenant() + '/playground', { method: 'POST', body: JSON.stringify({
        agentId, title: agents.find(agent => agent.id === agentId)?.name ?? 'Conversation',
      }) });
      setThreads(previous => [created, ...previous]); setThread(created.id); setMessages([]);
    } catch (failure) { handleError(failure); }
    finally { setBusy(false); }
  }
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!thread || !input.trim() || busy) return;
    setBusy(true); setError('');
    try {
      const reply = await api<{ data: Message[] }>(tenant() + '/playground/' + thread + '/messages', {
        method: 'POST', body: JSON.stringify({ content: input }),
      });
      setMessages(previous => [...previous, ...reply.data]); setInput('');
    } catch (failure) { handleError(failure); }
    finally { setBusy(false); }
  }
  return <main className="play">
    <header><a href="/dashboard">← Workspace</a><b>Agent playground</b></header>
    <section className="play-body">
      <aside>
        <form onSubmit={create}>
          <label>Agent <select name="agentId" required>{agents.map(agent => <option key={agent.id} value={agent.id}>{agent.name}</option>)}</select></label>
          <button disabled={busy || !agents.length || !identity || identity.readOnly}>New conversation</button>
        </form>
        <h2>Saved conversations</h2>
        {identity?.evaluator && <p>{identity.readOnly ? 'Preview mode. Return to the role picker to enable permitted sandbox actions.' : 'Chats in this session use the deterministic mock model.'}</p>}
        {threads.map(item => <button key={item.id} disabled={busy} aria-pressed={thread === item.id} onClick={() => open(item.id)}>{item.title}</button>)}
      </aside>
      <div className="chat">
        {error && <p role="alert">{error}</p>}
        <div className="messages">{!messages.length && <div className="play-empty"><h2>{thread ? 'Start the conversation' : 'Open a conversation'}</h2><p>{thread ? 'Ask about your workspace knowledge to see retrieved sources alongside the reply.' : 'Choose a saved conversation or select an agent and start a new one.'}</p></div>}{messages.map(message => <div className={'message ' + message.role} key={message.id}>
          <div>{message.content}{message.role === 'assistant' && <small>{message.providerMode === 'mock' ? 'Deterministic mock' : 'Model gateway'} · {message.modelName}</small>}
            {!!message.citationsJson?.length && <details><summary>Retrieved sources ({message.citationsJson.length})</summary><ul>{message.citationsJson.map(source => <li key={source.chunkId}>{source.title}</li>)}</ul></details>}
          </div>
        </div>)}</div>
        <form className="composer" onSubmit={send}>
          <input aria-label="Message" value={input} maxLength={4000} disabled={!thread || busy} onChange={event => setInput(event.target.value)} />
          <button disabled={!thread || busy || !input.trim()}>{busy ? 'Working…' : 'Send'}</button>
        </form>
      </div>
    </section>
  </main>;
}
