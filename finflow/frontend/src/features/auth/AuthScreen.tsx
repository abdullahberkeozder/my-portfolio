import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Eye, EyeOff, Landmark, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react';
import { api, ApiError } from '../../lib/api';
import type { AuthSession, DemoUserSummary } from '../../lib/types';

interface Props {
  onAuthenticated: (session: AuthSession, rememberMe: boolean) => void;
}

type Mode = 'signin' | 'signup' | 'reset' | 'reset-sent';

interface PasswordCheck {
  label: string;
  met: boolean;
}

function evaluatePassword(password: string): {
  checks: PasswordCheck[];
  score: number;
  strengthLabel: 'Weak' | 'Fair' | 'Strong' | 'Very Strong';
  segmentColor: string;
} {
  const checks: PasswordCheck[] = [
    { label: '8+ characters', met: password.length >= 8 },
    { label: 'Upper & lowercase', met: /[a-z]/.test(password) && /[A-Z]/.test(password) },
    { label: 'Includes a number', met: /\d/.test(password) },
    { label: 'Special char (!@#$%)', met: /[^A-Za-z0-9]/.test(password) },
  ];
  const score = checks.filter((c) => c.met).length;

  if (score <= 1) {
    return { checks, score, strengthLabel: 'Weak', segmentColor: '#dc2626' };
  }
  if (score === 2) {
    return { checks, score, strengthLabel: 'Fair', segmentColor: '#d97706' };
  }
  if (score === 3) {
    return { checks, score, strengthLabel: 'Strong', segmentColor: '#16a34a' };
  }
  return { checks, score, strengthLabel: 'Very Strong', segmentColor: 'var(--forest-800)' };
}

export default function AuthScreen({ onAuthenticated }: Props) {
  const [mode, setMode] = useState<Mode>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);

  const [demoUsers, setDemoUsers] = useState<DemoUserSummary[]>([]);
  const [demoLoading, setDemoLoading] = useState(true);
  const [demoError, setDemoError] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const resetHeadingRef = useRef<HTMLHeadingElement>(null);

  const loadDemoUsers = useCallback(async () => {
    setDemoLoading(true);
    setDemoError(false);
    try {
      const list = await api.demoUsers();
      setDemoUsers(list);
    } catch {
      setDemoError(true);
    } finally {
      setDemoLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDemoUsers();
  }, [loadDemoUsers]);

  useEffect(() => {
    if (mode === 'reset-sent') {
      resetHeadingRef.current?.focus();
    }
  }, [mode]);

  function switchMode(nextMode: Mode) {
    setError('');
    setShowPassword(false);
    setMode(nextMode);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'signin') {
        const session = await api.login(email, password);
        onAuthenticated(session, rememberMe);
      } else if (mode === 'signup') {
        const session = await api.register(fullName, email, password);
        onAuthenticated(session, rememberMe);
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
      onAuthenticated(session, rememberMe);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Demo login failed.');
    } finally {
      setBusy(false);
    }
  }

  const strength = evaluatePassword(password);

  return (
    <div className="auth-split">
      <aside className="auth-hero">
        <div className="brand-row" style={{ padding: 0 }}>
          <div className="brand-left">
            <div className="brand-badge">
              <Landmark size={18} />
            </div>
            <span className="brand-name">FinFlow</span>
          </div>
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
              <h1
                ref={resetHeadingRef}
                tabIndex={-1}
                style={{ margin: '0 0 8px', fontSize: '1.75rem', outline: 'none' }}
              >
                Check your email
              </h1>
              <p style={{ color: 'var(--muted)', marginBottom: 24, lineHeight: 1.55 }}>
                We&apos;ve sent a password reset link to <strong>{email}</strong>. Please check your inbox and follow the instructions.
              </p>
              <button
                type="button"
                className="btn btn-forest"
                style={{ width: '100%' }}
                onClick={() => switchMode('signin')}
              >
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

              {error && (
                <div className="alert alert-error" role="alert">
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit}>
                {mode === 'signup' && (
                  <div className="field">
                    <label htmlFor="fullName">Full Name</label>
                    <input
                      id="fullName"
                      required
                      autoComplete="name"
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
                    autoComplete="email"
                    placeholder="name@company.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>

                {mode !== 'reset' && (
                  <div className="field">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <label htmlFor="password">Password</label>
                      {mode === 'signin' && (
                        <button
                          type="button"
                          onClick={() => switchMode('reset')}
                          style={{ border: 0, background: 'none', color: 'var(--forest-800)', fontSize: '0.8rem', fontWeight: 600 }}
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <div className="password-wrap">
                      <input
                        id="password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                        placeholder="••••••••"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                      <button
                        type="button"
                        className="password-eye"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        aria-pressed={showPassword}
                        onClick={() => setShowPassword((prev) => !prev)}
                      >
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>

                    {mode === 'signup' && (
                      <div aria-live="polite">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, fontSize: '0.76rem' }}>
                          <span style={{ color: 'var(--muted)' }}>Password strength</span>
                          <strong style={{ color: password ? strength.segmentColor : 'var(--muted)' }}>
                            {password ? strength.strengthLabel : 'Enter a password'}
                          </strong>
                        </div>
                        <div className="strength-bars" aria-hidden="true">
                          {[0, 1, 2, 3].map((idx) => (
                            <div
                              key={idx}
                              className="strength-seg"
                              style={{
                                background: password && idx < strength.score ? strength.segmentColor : undefined,
                              }}
                            />
                          ))}
                        </div>
                        <div className="strength-checklist">
                          {strength.checks.map((check) => (
                            <span
                              key={check.label}
                              className={`strength-check ${check.met ? 'met' : ''}`}
                            >
                              <Check size={13} aria-hidden="true" style={{ opacity: check.met ? 1 : 0.35 }} />
                              {check.label}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {mode === 'signin' && (
                  <label
                    htmlFor="rememberMe"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                      fontSize: '0.84rem',
                      color: 'var(--ink-secondary)',
                      marginBottom: 14,
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      id="rememberMe"
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                    />
                    Keep me signed in
                  </label>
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
                      onClick={() => switchMode('signup')}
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
                      onClick={() => switchMode('signin')}
                      style={{ border: 0, background: 'none', color: 'var(--forest-800)', fontWeight: 700 }}
                    >
                      Sign in
                    </button>
                  </>
                )}
              </p>

              <div style={{ marginTop: 26, paddingTop: 20, borderTop: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', fontWeight: 700, color: 'var(--ink-secondary)' }}>
                  <Sparkles size={14} color="var(--forest-700)" /> Instant Demo Access (USD &amp; TRY pre-seeded)
                </div>

                {demoLoading && (
                  <div className="demo-grid" aria-label="Loading demo accounts">
                    <div className="skeleton" style={{ height: 58, borderRadius: 12 }} />
                    <div className="skeleton" style={{ height: 58, borderRadius: 12 }} />
                  </div>
                )}

                {!demoLoading && demoError && (
                  <div
                    role="alert"
                    style={{
                      marginTop: 12,
                      padding: '10px 12px',
                      borderRadius: 12,
                      border: '1px solid var(--border)',
                      background: 'var(--canvas)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      fontSize: '0.8rem',
                      color: 'var(--muted)',
                    }}
                  >
                    <span>Demo accounts unavailable right now.</span>
                    <button
                      type="button"
                      className="btn"
                      style={{ minHeight: 30, padding: '0 10px', fontSize: '0.76rem' }}
                      onClick={() => void loadDemoUsers()}
                    >
                      <RefreshCw size={12} /> Retry
                    </button>
                  </div>
                )}

                {!demoLoading && !demoError && demoUsers.length > 0 && (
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
                )}
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
