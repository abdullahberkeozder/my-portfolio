import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Car,
  Home,
  Plane,
  Plus,
  ShieldAlert,
  Sparkles,
  Target,
  TrendingUp,
  Umbrella,
  X,
} from 'lucide-react';
import { api, ApiError, formatMoney } from '../../lib/api';
import type { Account, Currency, SavingsGoal, SavingsOverview } from '../../lib/types';

interface Props {
  token: string;
  accounts: Account[];
  refreshTick: number;
  onRefresh: () => void;
  onOpenGoal: (goalId: string) => void;
}

export function GoalIcon({ icon, size = 20 }: { icon: string; size?: number }) {
  switch (icon) {
    case 'car':
      return <Car size={size} />;
    case 'shield':
      return <ShieldAlert size={size} />;
    case 'umbrella':
      return <Umbrella size={size} />;
    case 'home':
      return <Home size={size} />;
    case 'plane':
      return <Plane size={size} />;
    default:
      return <Target size={size} />;
  }
}

export function goalIconColors(icon: string): { bg: string; fg: string } {
  switch (icon) {
    case 'car':
      return { bg: '#e0edff', fg: '#2563eb' };
    case 'shield':
      return { bg: '#fee2e2', fg: '#dc2626' };
    case 'umbrella':
      return { bg: '#fef3c7', fg: '#d97706' };
    case 'home':
      return { bg: '#d5f5ec', fg: '#0d9488' };
    default:
      return { bg: '#f3e8ff', fg: '#7e22ce' };
  }
}

export default function SavingsPage({ token, accounts, refreshTick, onRefresh, onOpenGoal }: Props) {
  const [overview, setOverview] = useState<SavingsOverview | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  useEffect(() => {
    let active = true;
    api.getSavingsOverview(token).then((data) => {
      if (active) setOverview(data);
    });
    return () => {
      active = false;
    };
  }, [token, refreshTick]);

  const primaryGoal = overview?.goals[0];

  async function toggleGlobalRule(field: 'roundUpsEnabled' | 'monthlyRecurringEnabled' | 'smartStashEnabled') {
    if (!primaryGoal) return;
    await api.updateSavingsGoal(token, primaryGoal.id, { [field]: !primaryGoal[field] });
    onRefresh();
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Savings &amp; Goals</h1>
          <p className="page-subtitle">Automate your savings habits and track milestone progress.</p>
        </div>
        <button className="btn btn-dark" onClick={() => setShowCreate(true)}>
          <Plus size={16} /> Create New Goal
        </button>
      </div>

      {/* Total Savings Balance Hero */}
      <section
        className="card"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 20,
          marginBottom: 20,
        }}
      >
        <div>
          <div style={{ fontSize: '0.84rem', color: 'var(--muted)' }}>Total Savings Balance (USD)</div>
          <div className="tabular" style={{ fontSize: '2.3rem', fontWeight: 800, marginTop: 4, letterSpacing: '-0.03em' }}>
            {formatMoney(overview?.totalSavedUsd ?? 0, 'USD')}
          </div>
          {(overview?.totalSavedTry ?? 0) > 0 && (
            <div style={{ fontSize: '0.84rem', color: 'var(--muted)', marginTop: 4 }}>
              + {formatMoney(overview!.totalSavedTry, 'TRY')} in TRY goals
            </div>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '14px 18px',
            borderRadius: 14,
            border: '1px solid var(--border)',
            background: '#fafcfb',
          }}
        >
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: '50%',
              background: '#ecfccb',
              color: '#15803d',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <TrendingUp size={18} />
          </div>
          <div>
            <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--muted)', letterSpacing: '0.04em' }}>
              EST. MONTHLY INTEREST
            </div>
            <strong className="tabular amount-in" style={{ fontSize: '1.08rem' }}>
              +{formatMoney(overview?.estimatedMonthlyInterestUsd ?? 0, 'USD')}
            </strong>
          </div>
        </div>
      </section>

      {/* 3-Column Goal Cards */}
      <div className="goals-grid">
        {(overview?.goals ?? []).map((goal) => {
          const colors = goalIconColors(goal.icon);
          return (
            <article
              key={goal.id}
              className="card goal-card"
              onClick={() => onOpenGoal(goal.id)}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="quick-icon" style={{ background: colors.bg, color: colors.fg }}>
                  <GoalIcon icon={goal.icon} />
                </div>
                <span style={{ fontSize: '0.78rem', color: 'var(--muted)', fontWeight: 600 }}>
                  {goal.currency}
                </span>
              </div>

              <h3 style={{ margin: '0 0 4px', fontSize: '1.05rem' }}>{goal.name}</h3>
              <div style={{ fontSize: '0.8rem', color: 'var(--muted)', marginBottom: 18 }}>
                Target Date: {goal.targetDate ? goal.targetDate : 'Ongoing'}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
                <span className="tabular">
                  <strong style={{ fontSize: '1.15rem' }}>{formatMoney(goal.savedAmount, goal.currency)}</strong>{' '}
                  <span style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>
                    / {formatMoney(goal.targetAmount, goal.currency)}
                  </span>
                </span>
                <strong style={{ color: 'var(--forest-800)', fontSize: '0.86rem' }}>{goal.progressPercent}%</strong>
              </div>

              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${goal.progressPercent}%` }} />
              </div>
            </article>
          );
        })}
      </div>

      {/* Bottom Row: Savings Insights Chart + Auto-Save Rules */}
      <div className="dash-grid">
        <section className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 18 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.08rem' }}>Savings Insights</h2>
              <p className="page-subtitle">Growth trajectory over the last 6 months</p>
            </div>
            <span className="pill pill-shopping">↗ +12.5% vs last period</span>
          </div>

          <svg viewBox="0 0 560 180" style={{ width: '100%', height: 180 }} aria-label="Savings growth chart">
            <defs>
              <linearGradient id="savingsFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#14b8a6" stopOpacity="0.24" />
                <stop offset="100%" stopColor="#14b8a6" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            {[30, 75, 120, 155].map((y) => (
              <line key={y} x1="20" y1={y} x2="540" y2={y} stroke="#eef2f6" strokeWidth="1" />
            ))}
            <path
              d="M 30 132 L 130 118 L 230 122 L 330 78 L 430 56 L 530 30 L 530 155 L 30 155 Z"
              fill="url(#savingsFill)"
            />
            <path
              d="M 30 132 L 130 118 L 230 122 L 330 78 L 430 56 L 530 30"
              fill="none"
              stroke="#0d9488"
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {[
              [30, 132, 'May'],
              [130, 118, 'Jun'],
              [230, 122, 'Jul'],
              [330, 78, 'Aug'],
              [430, 56, 'Sep'],
              [530, 30, 'Oct'],
            ].map(([x, y, label]) => (
              <g key={String(label)}>
                <circle cx={Number(x)} cy={Number(y)} r="5.5" fill="#ffffff" stroke="#0d9488" strokeWidth="3" />
                <text x={Number(x)} y="174" textAnchor="middle" fontSize="11" fill="#64748b">
                  {label}
                </text>
              </g>
            ))}
          </svg>
        </section>

        <section className="card">
          <h2 style={{ margin: '0 0 4px', fontSize: '1.08rem' }}>Auto-Save Rules</h2>
          <p className="page-subtitle" style={{ marginBottom: 16 }}>
            Automate your primary goal ({primaryGoal?.name ?? 'Default'})
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="rule-row">
              <div>
                <strong style={{ display: 'block', fontSize: '0.88rem' }}>Round-ups</strong>
                <span style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>Save spare change automatically</span>
              </div>
              <button
                type="button"
                aria-label="Toggle Round-ups"
                className={`toggle-switch ${primaryGoal?.roundUpsEnabled ? 'on' : ''}`}
                onClick={() => toggleGlobalRule('roundUpsEnabled')}
              />
            </div>

            <div className="rule-row">
              <div>
                <strong style={{ display: 'block', fontSize: '0.88rem' }}>Monthly Recurring</strong>
                <span style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>Fixed amount transfer</span>
              </div>
              <button
                type="button"
                aria-label="Toggle Monthly Recurring"
                className={`toggle-switch ${primaryGoal?.monthlyRecurringEnabled ? 'on' : ''}`}
                onClick={() => toggleGlobalRule('monthlyRecurringEnabled')}
              />
            </div>

            <div className="rule-row">
              <div>
                <strong style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.88rem' }}>
                  <Sparkles size={14} color="var(--forest-700)" /> Smart Stash
                </strong>
                <span style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>AI-powered surplus saving</span>
              </div>
              <button
                type="button"
                aria-label="Toggle Smart Stash"
                className={`toggle-switch ${primaryGoal?.smartStashEnabled ? 'on' : ''}`}
                onClick={() => toggleGlobalRule('smartStashEnabled')}
              />
            </div>
          </div>
        </section>
      </div>

      {showCreate && (
        <CreateGoalWizardModal
          token={token}
          accounts={accounts}
          onCreated={() => {
            onRefresh();
            setShowCreate(false);
          }}
          onClose={() => setShowCreate(false)}
        />
      )}
    </div>
  );
}

function CreateGoalWizardModal({
  token,
  accounts,
  onCreated,
  onClose,
}: {
  token: string;
  accounts: Account[];
  onCreated: () => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('car');
  const [currency, setCurrency] = useState<Currency>('USD');
  const [linkedAccountId, setLinkedAccountId] = useState(accounts[0]?.id ?? '');
  const [targetAmount, setTargetAmount] = useState('5000');
  const [targetDate, setTargetDate] = useState('');
  const [roundUps, setRoundUps] = useState(true);
  const [monthlyRecurring, setMonthlyRecurring] = useState(true);
  const [monthlyAmount, setMonthlyAmount] = useState('200');
  const [smartStash, setSmartStash] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleFinish() {
    setError('');
    setBusy(true);
    try {
      await api.createSavingsGoal(token, {
        linkedAccountId: linkedAccountId || undefined,
        name,
        icon,
        currency,
        targetAmount: Number(targetAmount),
        targetDate: targetDate || undefined,
        roundUpsEnabled: roundUps,
        monthlyRecurringEnabled: monthlyRecurring,
        monthlyRecurringAmount: monthlyRecurring ? Number(monthlyAmount || 0) : 0,
        smartStashEnabled: smartStash,
      });
      onCreated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create goal.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="backdrop" role="dialog" aria-modal="true" aria-label="Create New Goal">
      <div className="modal-card">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {step > 1 && (
              <button className="icon-btn" onClick={() => setStep((s) => (s - 1) as 1 | 2 | 3)}>
                <ArrowLeft size={16} />
              </button>
            )}
            <div>
              <h2>Create New Goal</h2>
              <span style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>Step {step} of 3</span>
            </div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="step-indicator">
          <div className={`step-pill ${step >= 1 ? 'active' : ''}`} />
          <div className={`step-pill ${step >= 2 ? 'active' : ''}`} />
          <div className={`step-pill ${step >= 3 ? 'active' : ''}`} />
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        {step === 1 && (
          <div>
            <div className="field">
              <label>Goal Name</label>
              <input
                required
                placeholder="e.g. New Car Fund, Home Downpayment"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Choose Icon</label>
              <div style={{ display: 'flex', gap: 10 }}>
                {['car', 'shield', 'umbrella', 'home', 'plane', 'target'].map((ic) => (
                  <button
                    key={ic}
                    type="button"
                    onClick={() => setIcon(ic)}
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 12,
                      border: icon === ic ? '2px solid var(--forest-800)' : '1px solid var(--border)',
                      background: icon === ic ? '#f0fdf4' : '#ffffff',
                      display: 'grid',
                      placeItems: 'center',
                    }}
                  >
                    <GoalIcon icon={ic} size={18} />
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <label>Currency</label>
              <select value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>
                <option value="USD">USD ($)</option>
                <option value="TRY">TRY (₺)</option>
              </select>
            </div>

            <button
              type="button"
              className="btn btn-forest"
              style={{ width: '100%', minHeight: 44 }}
              disabled={name.trim().length < 2}
              onClick={() => setStep(2)}
            >
              Next: Set Amount <ArrowRight size={16} />
            </button>
          </div>
        )}

        {step === 2 && (
          <div>
            <div className="field">
              <label>How much do you want to save? ({currency})</label>
              <input
                type="number"
                min="1"
                step="0.01"
                value={targetAmount}
                onChange={(e) => setTargetAmount(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Target Date (Optional)</label>
              <input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
            </div>

            <div className="field">
              <label>Linked Account</label>
              <select value={linkedAccountId} onChange={(e) => setLinkedAccountId(e.target.value)}>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.currency})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              className="btn btn-forest"
              style={{ width: '100%', minHeight: 44 }}
              disabled={Number(targetAmount) < 1}
              onClick={() => setStep(3)}
            >
              Next: Setup Savings Rules <ArrowRight size={16} />
            </button>
          </div>
        )}

        {step === 3 && (
          <div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
              <div className="rule-row">
                <div>
                  <strong style={{ display: 'block', fontSize: '0.86rem' }}>Monthly Recurring</strong>
                  <span style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>Fixed monthly contribution</span>
                </div>
                <button
                  type="button"
                  className={`toggle-switch ${monthlyRecurring ? 'on' : ''}`}
                  onClick={() => setMonthlyRecurring(!monthlyRecurring)}
                />
              </div>

              {monthlyRecurring && (
                <div className="field" style={{ marginBottom: 4 }}>
                  <label>Monthly Amount ({currency})</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={monthlyAmount}
                    onChange={(e) => setMonthlyAmount(e.target.value)}
                  />
                </div>
              )}

              <div className="rule-row">
                <div>
                  <strong style={{ display: 'block', fontSize: '0.86rem' }}>Round-ups</strong>
                  <span style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>Save spare change</span>
                </div>
                <button
                  type="button"
                  className={`toggle-switch ${roundUps ? 'on' : ''}`}
                  onClick={() => setRoundUps(!roundUps)}
                />
              </div>

              <div className="rule-row">
                <div>
                  <strong style={{ display: 'block', fontSize: '0.86rem' }}>Smart Stash</strong>
                  <span style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>Auto-save surplus</span>
                </div>
                <button
                  type="button"
                  className={`toggle-switch ${smartStash ? 'on' : ''}`}
                  onClick={() => setSmartStash(!smartStash)}
                />
              </div>
            </div>

            <div style={{ padding: 14, borderRadius: 12, background: '#f8fafc', border: '1px solid var(--border)', marginBottom: 18, fontSize: '0.85rem' }}>
              <div style={{ fontWeight: 700, marginBottom: 8 }}>Goal Summary</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <span style={{ color: 'var(--muted)' }}>Goal Name</span>
                <strong>{name}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <span style={{ color: 'var(--muted)' }}>Total Target</span>
                <strong>{formatMoney(Number(targetAmount), currency)}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>Target Date</span>
                <strong>{targetDate || 'Ongoing'}</strong>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-forest"
              disabled={busy}
              style={{ width: '100%', minHeight: 46 }}
              onClick={handleFinish}
            >
              {busy ? 'Creating Goal...' : 'Create Savings Goal'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
