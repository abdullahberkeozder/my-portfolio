import React, { useEffect, useState } from 'react';
import { ArrowRight, Landmark, ShieldCheck, Sparkles } from 'lucide-react';
import { api, ApiError } from '../../lib/api';
import type { AuthSession, DemoUserSummary } from '../../lib/types';

interface Props {
  onAuthenticated: (session: AuthSession) => void;
}

type Mode = 'signin' | 'signup' | 'reset' | 'reset-sent';

export default function AuthScreen({ onAuthenticated }: Props) {
  const [mode, setMode] = useState<Mode>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [demoUsers, setDemoUsers] = useState<DemoUserSummary[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api.demoUsers().then(setDemoUsers).catch(() => {});
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'signin') {
        const session = await api.login(email, password);
        onAuthenticated(session);
      } else if (mode === 'signup') {
        const session = await api.register(fullName, email, password);
        onAuthenticated(session);
      } else if (mode === 'reset') {
        await api.resetPassword(email);
        setMode('reset-sent');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to reach FinFlow API.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDemoLogin(demoEmail: string) {
    setError('');
    setBusy(true);
    try {
      const session = await api.demoLogin(demoEmail);
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Demo login failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-split">
      <aside className="auth-hero">
        <div className="brand-row" style={{ padding: 0 }}>
          <div className="brand-badge">
            <Landmark size={18} />
          </div>
          <span className="brand-name">FinFlow</span>
        </div>

        <div className="auth-hero-card">
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: '#e8ff59', fontSize: '0.82rem', fontWeight: 600, marginBottom: 12 }}>
            <ShieldCheck size={16} /> Idempotent Multi-Currency Ledger
          </div>
          <h2 style={{ margin: '0 0 12px', fontSize: '1.85rem', lineHeight: 1.2, letterSpacing: '-0.03em' }}>
            {mode === 'signup'
              ? 'Join the future of modern banking'
              : mode === 'reset' || mode === 'reset-sent'
              ? 'Security First. Always.'
              : 'Secure banking for the modern world'}
          </h2>
          <p style={{ margin: 0, color: '#cde3da', fontSize: '0.92rem', lineHeight: 1.6 }}>
            Manage USD &amp; TRY accounts, execute deadlock-free atomic transfers with{' '}
            <code>Idempotency-Key</code> guarantees, and inspect real-time cash flow analytics.
          </p>
        </div>

        <small style={{ color: '#9dc4b5' }}>© {new Date().getFullYear()} FinFlow. Open-source portfolio project.</small>
      </aside>

      <main className="auth-main">
        <div className="auth-box">
          {mode === 'reset-sent' ? (
            <div>
              <h1 style={{ margin: '0 0 8px', fontSize: '1.75rem' }}>Check your email</h1>
              <p style={{ color: 'var(--muted)', marginBottom: 24, lineHeight: 1.55 }}>
                We&apos;ve sent a password reset link to <strong>{email}</strong>. Please check your inbox and follow the instructions.
              </p>
              <button className="btn btn-forest" style={{ width: '100%' }} onClick={() => setMode('signin')}>
                Back to Sign In
              </button>
            </div>
          ) : (
            <>
              <h1 style={{ margin: '0 0 6px', fontSize: '1.8rem', letterSpacing: '-0.03em' }}>
                {mode === 'signin' && 'Welcome back'}
                {mode === 'signup' && 'Create your account'}
                {mode === 'reset' && 'Reset your password'}
              </h1>
              <p style={{ margin: '0 0 24px', color: 'var(--muted)', fontSize: '0.92rem' }}>
                {mode === 'signin' && 'Enter your credentials to access your FinFlow dashboard.'}
                {mode === 'signup' && 'Start with instant USD and TRY accounts in seconds.'}
                {mode === 'reset' && 'Enter the email associated with your account to receive a reset link.'}
              </p>

              {error && <div className="alert alert-error">{error}</div>}

              <form onSubmit={handleSubmit}>
                {mode === 'signup' && (
                  <div className="field">
                    <label htmlFor="fullName">Full Name</label>
                    <input
                      id="fullName"
                      required
                      placeholder="Alex Johnson"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                    />
                  </div>
                )}

                <div className="field">
                  <label htmlFor="email">Email Address</label>
                  <input
                    id="email"
                    type="email"
                    required
                    placeholder="name@company.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>

                {mode !== 'reset' && (
                  <div className="field">
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <label htmlFor="password">Password</label>
                      {mode === 'signin' && (
                        <button
                          type="button"
                          onClick={() => { setError(''); setMode('reset'); }}
                          style={{ border: 0, background: 'none', color: 'var(--forest-800)', fontSize: '0.8rem', fontWeight: 600 }}
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <input
                      id="password"
                      type="password"
                      required
                      minLength={8}
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </div>
                )}

                <button
                  type="submit"
                  className="btn btn-forest"
                  disabled={busy}
                  style={{ width: '100%', minHeight: 46, marginTop: 6 }}
                >
                  {busy ? 'Please wait...' : mode === 'signin' ? 'Sign In' : mode === 'signup' ? 'Create Account' : 'Send Reset Link'}
                  <ArrowRight size={16} />
                </button>
              </form>

              <p style={{ textAlign: 'center', fontSize: '0.86rem', color: 'var(--muted)', marginTop: 18 }}>
                {mode === 'signin' ? (
                  <>
                    Don&apos;t have an account?{' '}
                    <button
                      type="button"
                      onClick={() => { setError(''); setMode('signup'); }}
                      style={{ border: 0, background: 'none', color: 'var(--forest-800)', fontWeight: 700 }}
                    >
                      Sign up
                    </button>
                  </>
                ) : (
                  <>
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => { setError(''); setMode('signin'); }}
                      style={{ border: 0, background: 'none', color: 'var(--forest-800)', fontWeight: 700 }}
                    >
                      Sign in
                    </button>
                  </>
                )}
              </p>

              {demoUsers.length > 0 && (
                <div style={{ marginTop: 26, paddingTop: 20, borderTop: '1px solid var(--border)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', fontWeight: 700, color: 'var(--ink-secondary)' }}>
                    <Sparkles size={14} color="var(--forest-700)" /> Instant Demo Access (USD &amp; TRY pre-seeded)
                  </div>
                  <div className="demo-grid">
                    {demoUsers.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        className="demo-btn"
                        disabled={busy}
                        onClick={() => handleDemoLogin(u.email)}
                      >
                        <strong style={{ display: 'block', fontSize: '0.88rem' }}>{u.fullName}</strong>
                        <span style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>{u.email}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
