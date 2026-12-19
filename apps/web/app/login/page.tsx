'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { ArrowRight, Layers3 } from 'lucide-react';
import { api } from '../lib/api';
import './login.css';

export default function Login() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const result = await api<{ accessToken: string; tenant: { id: string } }>('/auth/login', {
        method: 'POST', body: JSON.stringify({ email: form.get('email'), password: form.get('password') }),
      });
      localStorage.setItem('agentsphere_access_token', result.accessToken);
      localStorage.setItem('agentsphere_tenant_id', result.tenant.id);
      router.replace('/dashboard');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to sign in.');
      setBusy(false);
    }
  }
  return <main className="as-login">
    <Link href="/" className="as-login-brand"><Layers3 size={22}/> AgentSphere</Link>
    <section className="as-login-box">
      <h1>Sign in</h1><p>Access your AgentSphere workspace.</p>
      <form onSubmit={signIn}>
        <label>Email<input name="email" type="email" autoComplete="username" required /></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
        {error && <p role="alert">{error}</p>}
        <button disabled={busy}>{busy ? 'Signing in…' : 'Sign in'} <ArrowRight size={17}/></button>
      </form>
    </section>
  </main>;
}
