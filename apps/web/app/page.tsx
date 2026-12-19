import Link from 'next/link';
import { ArrowDown, ArrowRight, BookOpen, Bot, CheckCircle2, GitBranch, Layers3, ShieldCheck, Sparkles } from 'lucide-react';
import './landing.css';

const features = [
  { icon: Bot, title: 'Agent workspace', text: 'Configure agents, explore model responses and return to saved conversations.' },
  { icon: BookOpen, title: 'Authorized knowledge', text: 'Index PDF, DOCX and text sources. Retrieve relevant passages with tenant-scoped citations.' },
  { icon: GitBranch, title: 'Versioned workflows', text: 'Build visually, publish a version and inspect its execution checkpoints.' },
  { icon: ShieldCheck, title: 'Human governance', text: 'Review approval requests, monitor usage and enforce access boundaries.' },
];
const nodes = [
  { icon: Sparkles, name: 'Request', detail: 'Receive input', tone: 'lilac' },
  { icon: BookOpen, name: 'Retrieve', detail: 'Search pgvector', tone: 'blue' },
  { icon: Bot, name: 'Generate', detail: 'Call model gateway', tone: 'lilac' },
  { icon: ShieldCheck, name: 'Approve', detail: 'Human review', tone: 'green' },
];

export default function Home() {
  return <main className="as-site">
    <header className="as-top">
      <Link href="/" className="as-brand"><span><Layers3 size={19} /></span>AgentSphere</Link>
      <nav aria-label="Main navigation"><a href="#platform">Platform</a><a href="#architecture">Architecture</a></nav>
      <Link href="/login" className="as-nav-login">Sign in <ArrowRight size={15}/></Link>
    </header>
    <section className="as-hero">
      <div className="as-hero-copy">
        <span className="as-kicker"><span/> Governed AI workspace</span>
        <h1>Build AI agents<br/>with <em>control.</em></h1>
        <p>Design workflows, connect trusted knowledge, and keep human oversight on consequential actions in one workspace.</p>
        <div className="as-actions"><Link href="/login" className="as-primary">Open workspace <ArrowRight size={17}/></Link><a href="https://curious-inches-replace-wanna.trycloudflare.com" className="as-secondary">Explore the demo</a></div>
        <div className="as-trust"><ShieldCheck size={16}/> Tenant isolation <span/> <CheckCircle2 size={16}/> Human approvals</div>
      </div>
      <div className="as-preview" aria-label="Workflow example">
        <div className="as-window"><span/><span/><span/><b>AgentSphere / Workflow studio</b></div>
        <div className="as-preview-content">
          <div className="as-preview-heading"><div><small>WORKFLOW EXAMPLE</small><h2>Support request</h2></div><span><GitBranch size={14}/> Workflow</span></div>
          <div className="as-graph">
            {nodes.map(({ icon: Icon, name, detail, tone }, index) => <div className="as-node-row" key={name}>
              {index > 0 && <ArrowDown className="as-connector" size={14}/>}
              <div className="as-node"><span className={tone}><Icon size={19}/></span><div><strong>{name}</strong><small>{detail}</small></div></div>
            </div>)}
          </div>
          <div className="as-preview-foot"><ShieldCheck size={15}/> Approval required for consequential tool actions</div>
        </div>
      </div>
    </section>
    <section id="platform" className="as-section"><h2>From agent design to execution oversight</h2><div className="as-feature-grid">{features.map(({ icon: Icon, title, text }) => <article key={title}><Icon size={22}/><h3>{title}</h3><p>{text}</p></article>)}</div></section>
    <section id="architecture" className="as-section as-architecture"><div><h2>Architecture</h2><p>The workspace uses scoped APIs for retrieval, orchestration and inference.</p></div><ul><li><b>Workspace</b><span>Next.js and React Flow</span></li><li><b>Authorization and state</b><span>Express and PostgreSQL</span></li><li><b>Jobs and retrieval</b><span>Redis and pgvector</span></li><li><b>Inference</b><span>FastAPI model gateway</span></li></ul></section>
    <footer className="as-footer"><Link href="/" className="as-brand"><span><Layers3 size={19}/></span>AgentSphere</Link><a href="https://github.com/priyanshudangi011/agentsphere">Source on GitHub <ArrowRight size={15}/></a></footer>
  </main>;
}
