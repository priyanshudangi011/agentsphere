'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ReactFlow, Background, Controls, MiniMap, useNodesState, useEdgesState, addEdge, type Node, type Edge } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import './builder.css';
import { api, session } from '../lib/api';

const palette = { user_input: 'User input', prompt: 'Prompt', knowledge_retrieval: 'Knowledge retrieval', model: 'Model', condition: 'Condition', tool: 'Tool', approval: 'Human approval', transform: 'Transform', response: 'Response' };
type Config = Record<string, unknown>;
type SavedNode = { id?: string; key?: string; type: string; label?: string; x?: number; y?: number; config?: Config };
type Workflow = { id: string; name: string; publishedVersionId?: string | null; evaluatorCanModify?: boolean; versions?: {status: string; graphJson: { nodes: SavedNode[]; edges: {source:string;target:string}[] }}[] };
type CanvasNode = Node<{label:string; kind:string; config:Config}>;
const starter: CanvasNode[] = ['start', 'end'].map((kind, index) => ({ id: kind, position: {x: 90 + index * 280, y: 140}, data: {label: kind === 'start' ? 'Start' : 'End', kind, config: {}}, type: index ? 'output' : 'input' }));
const starterEdges: Edge[] = [{id: 'start-end', source: 'start', target: 'end'}];
function root() {
  const credentials = session();
  if (!credentials?.token || !credentials.tenantId) throw new Error('Sign in to open the workflow builder.');
  return '/tenants/' + encodeURIComponent(credentials.tenantId);
}
export default function Builder() {
  const [nodes, setNodes, onNodesChange] = useNodesState<CanvasNode>(starter);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(starterEdges);
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [selected, setSelected] = useState<Workflow>();
  const [selectedNode, setSelectedNode] = useState<string>();
  const [name, setName] = useState('New workflow');
  const [input, setInput] = useState('');
  const [message, setMessage] = useState('Loading workflows…');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [identity, setIdentity] = useState<{role:string;readOnly?:boolean;evaluator?:boolean}>();
  const fail = (failure: unknown) => setError(failure instanceof Error ? failure.message : 'Workflow request failed.');
  async function refresh() { const list = await api<{data: Workflow[]}>(root() + '/workflows'); setWorkflows(list.data); return list.data; }
  useEffect(() => {
    Promise.all([refresh(),api<{role:string;readOnly?:boolean;evaluator?:boolean}>('/auth/me')]).then(([list,user]) => {
      setIdentity(user);
      const requested = new URLSearchParams(window.location.search).get('workflow');
      if (requested) open(requested,list); else setMessage('');
    }).catch(failure => { setMessage(''); fail(failure); });
  }, []);
  function open(id: string, source = workflows) {
    setError(''); setSelectedNode(undefined);
    const workflow = source.find(item => item.id === id);
    const version = workflow?.versions?.[0];
    setSelected(workflow);
    setName(workflow?.name ?? 'New workflow');
    setNodes(version ? version.graphJson.nodes.map((node, index) => {
      const config = node.config ?? {};
      const position = config.canvas as {x:number;y:number} | undefined;
      return { id: node.id ?? node.key ?? 'node-' + index, type: node.type === 'start' ? 'input' : node.type === 'end' ? 'output' : 'default',
        position: position ?? {x: node.x ?? index * 220, y: node.y ?? 140},
        data: { label: String(config.label ?? node.label ?? palette[node.type as keyof typeof palette] ?? node.type), kind: node.type, config } };
    }) : starter);
    setEdges(version ? version.graphJson.edges.map((edge,index) => ({ ...edge, id: 'edge-' + index })) : starterEdges);
    setMessage(version ? 'Loaded ' + version.status.toLowerCase() + ' version.' : '');
  }
  function add(kind: keyof typeof palette) {
    const id = crypto.randomUUID();
    setNodes(current => [...current, { id, position: {x: 180 + current.length * 30, y: 240}, data: {label: palette[kind], kind, config: {}} }]);
    setSelectedNode(id);
  }
  function example() {
    const ticket: CanvasNode = {id:'ticket-approval',position:{x:380,y:140},data:{label:'Create escalation ticket',kind:'tool',config:{
      toolName:'create_approved_sandbox_ticket',args:{title:'Evaluator escalation example',priority:'low',summary:'Synthetic ticket demonstrating a human approval checkpoint.'},
    }}};
    setSelected(undefined);setSelectedNode(ticket.id);setName('Sandbox ticket approval');
    setNodes([starter[0],ticket,{...starter[1],position:{x:650,y:140}}]);
    setEdges([{id:'start-ticket',source:'start',target:ticket.id},{id:'ticket-end',source:ticket.id,target:'end'}]);
    setError('');setMessage('Example loaded. Save, publish and execute to see the approval pause.');
  }
  function saveLabel(label: string) {
    setNodes(previous => previous.map(node => node.id === selectedNode ? { ...node, data: { ...node.data, label } } : node));
  }
  function saveTool(name: string) {
    setNodes(previous => previous.map(node => node.id === selectedNode ? { ...node,
      data: { ...node.data, config: { ...node.data.config, toolName: name } } } : node));
  }
  function saveToolArg(key: string, value: string) {
    setNodes(previous => previous.map(node => node.id === selectedNode ? { ...node, data: { ...node.data, config: {
      ...node.data.config, args: { ...(node.data.config.args as Config | undefined), [key]: value },
    } } } : node));
  }
  async function action(type: 'validate' | 'save' | 'publish' | 'execute') {
    setBusy(true); setMessage(''); setError('');
    try {
      const endpoint = root();
      const graph = { nodes: nodes.map(node => ({ id: node.id, type: node.data.kind, config: { ...node.data.config, label: node.data.label, canvas: node.position } })), edges: edges.map(({source,target}) => ({source,target})) };
      if (type === 'validate') {
        await api('/workflows/validate', {method:'POST',body:JSON.stringify(graph)});
        setMessage('Workflow is valid.');
      } else if (type === 'save') {
        const saved = await api<Workflow>(endpoint + '/workflows' + (selected ? '/' + selected.id + '/versions' : ''), {
          method:'POST', body:JSON.stringify(selected ? {graph} : {name:name.trim(),slug:'workflow-' + crypto.randomUUID(),graph}),
        });
        setSelected(saved); await refresh(); setMessage('Draft version saved.');
      } else if (selected && type === 'publish') {
        await api(endpoint + '/workflows/' + selected.id + '/publish', { method: 'POST' });
        setSelected((await refresh()).find(item => item.id === selected.id));
        setMessage('Latest saved version published.');
      } else if (selected && type === 'execute') {
        const created = await api<{execution:{id:string}}>(endpoint + '/executions', {method:'POST',body:JSON.stringify({
          workflowId:selected.id, input:{query:input}, idempotencyKey:crypto.randomUUID(),
        })});
        const run = await api<{ status: string }>(endpoint + '/executions/' + created.execution.id + '/run', {method:'POST'});
        setMessage('Execution ' + created.execution.id + ' · ' + run.status);
      }
    } catch (failure) { fail(failure); }
    finally { setBusy(false); }
  }
  const node = nodes.find(candidate => candidate.id === selectedNode);
  const toolArgs = node?.data.config.args as Config | undefined;
  const canEdit = !!identity && !identity.readOnly && ['ORG_OWNER','AI_BUILDER'].includes(identity.role);
  const canModify = canEdit && selected?.evaluatorCanModify !== false;
  const canRun = !!identity && !identity.readOnly && ['ORG_OWNER','AI_BUILDER','WORKFLOW_OPERATOR'].includes(identity.role);
  return <main className="builder">
    <header><Link href="/dashboard">← Workspace</Link><b>Workflow builder</b><div>
      <button disabled={busy} onClick={() => action('validate')}>Validate</button>
      <button disabled={!canModify || busy || name.trim().length < 2} onClick={() => action('save')}>Save draft</button>
      <button disabled={!canModify || busy || !selected || selected.versions?.[0]?.status === 'PUBLISHED'} onClick={() => action('publish')}>Publish</button>
      <button className="publish" disabled={!canRun || busy || !selected?.publishedVersionId} onClick={() => action('execute')}>Execute</button>
    </div></header>
    <section className="builder-body"><aside>
      <label>Workflow library<select value={selected?.id ?? ''} onChange={event => open(event.target.value)}><option value="">New workflow</option>{workflows.map(workflow => <option key={workflow.id} value={workflow.id}>{workflow.name}</option>)}</select></label>
      {!selected && <label>Workflow name<input disabled={!canModify} value={name} maxLength={120} onChange={event => setName(event.target.value)}/></label>}
      <label>Execution input<input disabled={!canRun} value={input} maxLength={4000} onChange={event => setInput(event.target.value)}/></label>
      {canEdit && <button type="button" onClick={example}>Load ticket approval example</button>}
      {!canModify && <p>You can inspect this workflow. In the evaluator, only drafts created in this session can be edited.</p>}
      <h3>Node palette</h3><div className="builder-palette">{Object.entries(palette).map(([kind,label]) => <button disabled={!canModify} key={kind} onClick={() => add(kind as keyof typeof palette)}>＋ {label}</button>)}</div>
      {node && canModify && <section className="builder-config"><h3>Selected node</h3><label>Node label<input value={node.data.label} onChange={event => saveLabel(event.target.value)}/></label>
        {node.data.kind === 'tool' && <label>Authorized tool name<input value={String(node.data.config.toolName ?? '')} onChange={event => saveTool(event.target.value)}/></label>}
        {node.data.kind === 'tool' && node.data.config.toolName === 'create_approved_sandbox_ticket' && <>
          <label>Ticket title<input maxLength={150} value={String(toolArgs?.title ?? '')} onChange={event => saveToolArg('title', event.target.value)}/></label>
          <label>Priority<select value={String(toolArgs?.priority ?? '')} onChange={event => saveToolArg('priority', event.target.value)}><option value="">Choose a priority</option>{['low','medium','high','critical'].map(priority => <option key={priority}>{priority}</option>)}</select></label>
          <label>Ticket summary<input maxLength={2000} value={String(toolArgs?.summary ?? '')} onChange={event => saveToolArg('summary', event.target.value)}/></label>
        </>}
      </section>}
      {(message || busy) && <p role="status">{busy ? 'Working…' : message}</p>}{error && <p role="alert">{error}</p>}
      <Link href="/executions">View execution logs</Link>
    </aside><div className="flow-area"><ReactFlow nodes={nodes} edges={edges} onNodesChange={canModify ? onNodesChange : undefined} onEdgesChange={canModify ? onEdgesChange : undefined}
      nodesDraggable={canModify} nodesConnectable={canModify} onConnect={canModify ? connection => setEdges(previous => addEdge(connection, previous)) : undefined} onNodeClick={(_event, item) => setSelectedNode(item.id)} fitView>
      <Background color="#293146" gap={24}/><Controls/><MiniMap/>
    </ReactFlow></div></section>
  </main>;
}
