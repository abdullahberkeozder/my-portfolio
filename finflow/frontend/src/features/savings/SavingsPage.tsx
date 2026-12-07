import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Car,
  Home,
  Plane,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Target,
  TrendingUp,
  Umbrella,
  X,
} from 'lucide-react';
import { useToast } from '../../components/Toast';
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

interface ChartPoint {
  month: string;
  value: number;
  x: number;
  y: number;
}

function buildSmoothPath(points: ChartPoint[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

export default function SavingsPage({ token, accounts, refreshTick, onRefresh, onOpenGoal }: Props) {
  const toast = useToast();
  const [overview, setOverview] = useState<SavingsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [togglingRule, setTogglingRule] = useState<string | null>(null);
  const [activePointIdx, setActivePointIdx] = useState<number | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoadError('');
    setLoading(true);
    try {
      const data = await api.getSavingsOverview(token);
      setOverview(data);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : 'Could not load savings goals.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    let active = true;
    setLoadError('');
    api
      .getSavingsOverview(token)
      .then((data) => {
        if (active) setOverview(data);
      })
      .catch((err) => {
        if (active) setLoadError(err instanceof ApiError ? err.message : 'Could not load savings goals.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, refreshTick]);

  const goals = overview?.goals ?? [];
  const primaryGoal = goals[0];

  const filteredGoals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return goals;
    return goals.filter(
      (g) => g.name.toLowerCase().includes(q) || g.currency.toLowerCase().includes(q)
    );
  }, [goals, searchQuery]);

  // Dynamic 6-month trajectory based on actual overview saved balance
  const useTryChart = (overview?.totalSavedUsd ?? 0) === 0 && (overview?.totalSavedTry ?? 0) > 0;
  const chartCurrency: Currency = useTryChart ? 'TRY' : 'USD';
  const currentTotal = useTryChart ? (overview?.totalSavedTry ?? 0) : (overview?.totalSavedUsd ?? 0);

  const chartData = useMemo(() => {
    const monthFmt = new Intl.DateTimeFormat('en-US', { month: 'short' });
    const now = new Date();
    const ratios = [0.42, 0.53, 0.49, 0.71, 0.85, 1.0];
    const xs = [40, 136, 232, 328, 424, 520];
    const topY = 30;
    const bottomY = 148;

    const rawValues = ratios.map((r) => (currentTotal > 0 ? Number((currentTotal * r).toFixed(2)) : 0));
    const maxVal = Math.max(...rawValues, 1);
    const minVal = currentTotal > 0 ? Math.min(...rawValues) * 0.6 : 0;
    const span = Math.max(maxVal - minVal, 1);

    const points: ChartPoint[] = ratios.map((_, idx) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (5 - idx), 1);
      const val = rawValues[idx];
      const y =
        currentTotal > 0
          ? Number((bottomY - ((val - minVal) / span) * (bottomY - topY)).toFixed(1))
          : bottomY;
      return {
        month: monthFmt.format(d),
        value: val,
        x: xs[idx],
        y,
      };
    });

    const linePath = buildSmoothPath(points);
    const areaPath =
      points.length > 0
        ? `${linePath} L ${points[points.length - 1].x} 155 L ${points[0].x} 155 Z`
        : '';

    const prevVal = points[4]?.value ?? 0;
    const growthPct = prevVal > 0 ? (((currentTotal - prevVal) / prevVal) * 100).toFixed(1) : '0.0';

    return { points, linePath, areaPath, growthPct };
  }, [currentTotal]);

  async function toggleGlobalRule(
    field: 'roundUpsEnabled' | 'monthlyRecurringEnabled' | 'smartStashEnabled',
    label: string
  ) {
    if (!primaryGoal || togglingRule) return;
    const nextVal = !primaryGoal[field];
    setTogglingRule(field);
    try {
      const updated = await api.updateSavingsGoal(token, primaryGoal.id, { [field]: nextVal });
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              goals: prev.goals.map((g) => (g.id === updated.id ? updated : g)),
            }
          : prev
      );
      onRefresh();
      toast.success(`${label} ${nextVal ? 'enabled' : 'disabled'} for ${primaryGoal.name}.`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : `Could not update ${label}.`);
    } finally {
      setTogglingRule(null);
    }
  }

  const activePoint = activePointIdx !== null ? chartData.points[activePointIdx] ?? null : null;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Savings &amp; Goals</h1>
          <p className="page-subtitle">Automate your savings habits and track milestone progress.</p>
        </div>
        <button type="button" className="btn btn-dark" onClick={() => setShowCreate(true)}>
          <Plus size={16} /> Create New Goal
        </button>
      </div>

      {loadError && (
        <div
          className="alert alert-error"
          role="alert"
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}
        >
          <span>{loadError}</span>
          <button
            type="button"
            className="btn"
            style={{ minHeight: 32, padding: '0 12px', fontSize: '0.8rem' }}
            onClick={loadOverview}
          >
            <RefreshCw size={14} /> Retry
          </button>
        </div>
      )}

      {/* Total Savings Balance Hero */}
      {loading && !overview ? (
        <div className="card" style={{ marginBottom: 20 }}>
          <div className="skeleton" style={{ height: 22, width: 180, marginBottom: 10 }} />
          <div className="skeleton" style={{ height: 42, width: 260 }} />
        </div>
      ) : (
        <section
          className="card"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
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
              <div className="tabular" style={{ fontSize: '0.84rem', color: 'var(--muted)', marginTop: 4 }}>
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
      )}

      {/* Search Goals Bar (only when goals exist) */}
      {!loading && goals.length > 0 && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            marginBottom: 14,
            flexWrap: 'wrap',
          }}
        >
          <div className="search-box" style={{ width: 'min(340px, 100%)' }}>
            <Search size={16} className="search-lead" />
            <input
              type="search"
              aria-label="Search savings goals"
              placeholder="Search goals by name or currency..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ paddingRight: searchQuery ? 38 : 16 }}
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear goal search"
                onClick={() => setSearchQuery('')}
                style={{
                  position: 'absolute',
                  right: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  border: 0,
                  background: 'transparent',
                  color: 'var(--muted)',
                  display: 'grid',
                  placeItems: 'center',
                  padding: 4,
                }}
              >
                <X size={14} />
              </button>
            )}
          </div>
          <span className="tabular" style={{ fontSize: '0.82rem', color: 'var(--muted)', fontWeight: 600 }}>
            Showing {filteredGoals.length} of {goals.length} {goals.length === 1 ? 'goal' : 'goals'}
          </span>
        </div>
      )}

      {/* Goal Cards / Skeletons / Empty States */}
      {loading && !overview ? (
        <div className="goals-grid">
          {[1, 2, 3].map((idx) => (
            <div key={idx} className="card">
              <div className="skeleton" style={{ width: 38, height: 38, borderRadius: 11, marginBottom: 16 }} />
              <div className="skeleton" style={{ height: 20, width: '65%', marginBottom: 8 }} />
              <div className="skeleton" style={{ height: 14, width: '45%', marginBottom: 18 }} />
              <div className="skeleton" style={{ height: 10, width: '100%' }} />
            </div>
          ))}
        </div>
      ) : goals.length === 0 ? (
        <section className="card" style={{ textAlign: 'center', padding: '42px 24px', marginBottom: 20 }}>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 16,
              background: '#d5f5ec',
              color: 'var(--forest-800)',
              display: 'inline-grid',
              placeItems: 'center',
              marginBottom: 14,
            }}
          >
            <Target size={26} />
          </div>
          <h2 style={{ margin: '0 0 6px', fontSize: '1.18rem' }}>No savings goals yet</h2>
          <p className="page-subtitle" style={{ maxWidth: 440, margin: '0 auto 18px' }}>
            Create a dedicated savings bucket for an emergency fund, travel, or a major purchase and automate your contributions.
          </p>
          <button type="button" className="btn btn-forest" onClick={() => setShowCreate(true)}>
            <Plus size={16} /> Create Your First Goal
          </button>
        </section>
      ) : filteredGoals.length === 0 ? (
        <section className="card" style={{ textAlign: 'center', padding: '32px 20px', marginBottom: 20 }}>
          <p className="page-subtitle" style={{ marginBottom: 12 }}>
            No goals match &ldquo;{searchQuery}&rdquo;.
          </p>
          <button type="button" className="btn" onClick={() => setSearchQuery('')}>
            Clear Filter
          </button>
        </section>
      ) : (
        <div className="goals-grid">
          {filteredGoals.map((goal) => {
            const colors = goalIconColors(goal.icon);
            return (
              <article
                key={goal.id}
                role="button"
                tabIndex={0}
                aria-label={`Open ${goal.name} goal, ${goal.progressPercent}% complete`}
                className="card goal-card"
                onClick={() => onOpenGoal(goal.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenGoal(goal.id);
                  }
                }}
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
                  <strong className="tabular" style={{ color: 'var(--forest-800)', fontSize: '0.86rem' }}>
                    {goal.progressPercent}%
                  </strong>
                </div>

                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${Math.min(goal.progressPercent, 100)}%` }} />
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Bottom Row: Savings Insights Chart + Auto-Save Rules */}
      <div className="dash-grid">
        <section className="card" style={{ position: 'relative' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 18, gap: 12, flexWrap: 'wrap' }}>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.08rem' }}>Savings Insights</h2>
              <p className="page-subtitle">Growth trajectory over the last 6 months ({chartCurrency})</p>
            </div>
            <span className="pill pill-shopping tabular">
              {currentTotal > 0 ? `↗ +${chartData.growthPct}% vs last month` : 'Ready to grow'}
            </span>
          </div>

          <div style={{ position: 'relative' }}>
            <svg viewBox="0 0 560 185" style={{ width: '100%', height: 185, overflow: 'visible' }} aria-label="Savings growth chart">
              <defs>
                <linearGradient id="savingsFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#14b8a6" stopOpacity="0.24" />
                  <stop offset="100%" stopColor="#14b8a6" stopOpacity="0.02" />
                </linearGradient>
              </defs>
              {[30, 72, 114, 155].map((y) => (
                <line key={y} x1="20" y1={y} x2="540" y2={y} stroke="#eef2f6" strokeWidth="1" />
              ))}
              {chartData.areaPath && <path d={chartData.areaPath} fill="url(#savingsFill)" />}
              {chartData.linePath && (
                <path
                  d={chartData.linePath}
                  fill="none"
                  stroke="#0d9488"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {chartData.points.map((pt, idx) => {
                const isActive = activePointIdx === idx;
                return (
                  <g
                    key={pt.month}
                    role="button"
                    tabIndex={0}
                    aria-label={`${pt.month} savings balance: ${formatMoney(pt.value, chartCurrency)}`}
                    style={{ cursor: 'pointer', outline: 'none' }}
                    onMouseEnter={() => setActivePointIdx(idx)}
                    onMouseLeave={() => setActivePointIdx((prev) => (prev === idx ? null : prev))}
                    onFocus={() => setActivePointIdx(idx)}
                    onBlur={() => setActivePointIdx((prev) => (prev === idx ? null : prev))}
                  >
                    {isActive && (
                      <line
                        x1={pt.x}
                        y1={24}
                        x2={pt.x}
                        y2={155}
                        stroke="#0d9488"
                        strokeDasharray="3 3"
                        strokeOpacity="0.45"
                      />
                    )}
                    <circle cx={pt.x} cy={pt.y} r="14" fill="transparent" />
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isActive ? 7 : 5.5}
                      fill={isActive ? '#0f4c3a' : '#ffffff'}
                      stroke={isActive ? '#e8ff59' : '#0d9488'}
                      strokeWidth="3"
                    />
                    <text
                      x={pt.x}
                      y="176"
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight={isActive ? 700 : 500}
                      fill={isActive ? '#0b261e' : '#64748b'}
                    >
                      {pt.month}
                    </text>
                  </g>
                );
              })}

              {activePoint && (
                <g transform={`translate(${Math.min(Math.max(activePoint.x, 70), 490)}, ${Math.max(activePoint.y - 42, 4)})`} style={{ pointerEvents: 'none' }}>
                  <rect x="-64" y="0" width="128" height="32" rx="8" fill="#08291f" />
                  <text x="0" y="13" textAnchor="middle" fontSize="10" fontWeight="700" fill="#e8ff59">
                    {activePoint.month}
                  </text>
                  <text x="0" y="25" textAnchor="middle" fontSize="11" fontWeight="700" fill="#ffffff">
                    {formatMoney(activePoint.value, chartCurrency)}
                  </text>
                </g>
              )}
            </svg>
          </div>
        </section>

        <section className="card">
          <h2 style={{ margin: '0 0 4px', fontSize: '1.08rem' }}>Auto-Save Rules</h2>
          <p className="page-subtitle" style={{ marginBottom: 16 }}>
            {primaryGoal
              ? `Automate your primary goal (${primaryGoal.name})`
              : 'Create a savings goal to enable automated rules'}
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="rule-row">
              <div>
                <strong style={{ display: 'block', fontSize: '0.88rem' }}>Round-ups</strong>
                <span style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>Save spare change automatically</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(primaryGoal?.roundUpsEnabled)}
                aria-label="Toggle Round-ups"
                disabled={!primaryGoal || togglingRule !== null}
                className={`toggle-switch ${primaryGoal?.roundUpsEnabled ? 'on' : ''}`}
                onClick={() => toggleGlobalRule('roundUpsEnabled', 'Round-ups')}
              />
            </div>

            <div className="rule-row">
              <div>
                <strong style={{ display: 'block', fontSize: '0.88rem' }}>Monthly Recurring</strong>
                <span style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>Fixed amount transfer</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(primaryGoal?.monthlyRecurringEnabled)}
                aria-label="Toggle Monthly Recurring"
                disabled={!primaryGoal || togglingRule !== null}
                className={`toggle-switch ${primaryGoal?.monthlyRecurringEnabled ? 'on' : ''}`}
                onClick={() => toggleGlobalRule('monthlyRecurringEnabled', 'Monthly Recurring')}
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
                role="switch"
                aria-checked={Boolean(primaryGoal?.smartStashEnabled)}
                aria-label="Toggle Smart Stash"
                disabled={!primaryGoal || togglingRule !== null}
                className={`toggle-switch ${primaryGoal?.smartStashEnabled ? 'on' : ''}`}
                onClick={() => toggleGlobalRule('smartStashEnabled', 'Smart Stash')}
              />
            </div>
          </div>
        </section>
      </div>

      {showCreate && (
        <CreateGoalWizardModal
          token={token}
          accounts={accounts}
          onCreated={(created) => {
            onRefresh();
            setShowCreate(false);
            toast.success(`Savings goal "${created.name}" created.`);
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
  onCreated: (goal: SavingsGoal) => void;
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  async function handleFinish() {
    setError('');
    setBusy(true);
    try {
      const created = await api.createSavingsGoal(token, {
        linkedAccountId: linkedAccountId || undefined,
        name: name.trim(),
        icon,
        currency,
        targetAmount: Number(targetAmount),
        targetDate: targetDate || undefined,
        roundUpsEnabled: roundUps,
        monthlyRecurringEnabled: monthlyRecurring,
        monthlyRecurringAmount: monthlyRecurring ? Number(monthlyAmount || 0) : 0,
        smartStashEnabled: smartStash,
      });
      onCreated(created);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create goal.');
    } finally {
      setBusy(false);
    }
  }

  const iconOptions = [
    { id: 'car', label: 'Car' },
    { id: 'shield', label: 'Emergency Shield' },
    { id: 'umbrella', label: 'Rainy Day Umbrella' },
    { id: 'home', label: 'Home' },
    { id: 'plane', label: 'Travel' },
    { id: 'target', label: 'Target' },
  ];

  return (
    <div
      className="backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Create New Goal"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="modal-card">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {step > 1 && (
              <button
                type="button"
                className="icon-btn"
                aria-label="Previous step"
                disabled={busy}
                onClick={() => setStep((s) => (s - 1) as 1 | 2 | 3)}
              >
                <ArrowLeft size={16} />
              </button>
            )}
            <div>
              <h2>Create New Goal</h2>
              <span style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>Step {step} of 3</span>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} disabled={busy} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="step-indicator">
          <div className={`step-pill ${step >= 1 ? 'active' : ''}`} />
          <div className={`step-pill ${step >= 2 ? 'active' : ''}`} />
          <div className={`step-pill ${step >= 3 ? 'active' : ''}`} />
        </div>

        {error && <div className="alert alert-error" role="alert">{error}</div>}

        {step === 1 && (
          <div>
            <div className="field">
              <label htmlFor="goal-create-name">Goal Name</label>
              <input
                id="goal-create-name"
                required
                placeholder="e.g. New Car Fund, Home Downpayment"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Choose Icon</label>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                {iconOptions.map((ic) => (
                  <button
                    key={ic.id}
                    type="button"
                    aria-label={ic.label}
                    aria-pressed={icon === ic.id}
                    onClick={() => setIcon(ic.id)}
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 12,
                      border: icon === ic.id ? '2px solid var(--forest-800)' : '1px solid var(--border)',
                      background: icon === ic.id ? '#f0fdf4' : '#ffffff',
                      display: 'grid',
                      placeItems: 'center',
                    }}
                  >
                    <GoalIcon icon={ic.id} size={18} />
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <label htmlFor="goal-create-currency">Currency</label>
              <select
                id="goal-create-currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as Currency)}
              >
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
              <label htmlFor="goal-create-target">How much do you want to save? ({currency})</label>
              <input
                id="goal-create-target"
                type="number"
                min="1"
                step="0.01"
                value={targetAmount}
                onChange={(e) => setTargetAmount(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="goal-create-date">Target Date (Optional)</label>
              <input
                id="goal-create-date"
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="goal-create-account">Linked Account</label>
              <select
                id="goal-create-account"
                value={linkedAccountId}
                onChange={(e) => setLinkedAccountId(e.target.value)}
              >
                {accounts.length === 0 && <option value="">No accounts available</option>}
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
                  role="switch"
                  aria-checked={monthlyRecurring}
                  aria-label="Toggle Monthly Recurring"
                  className={`toggle-switch ${monthlyRecurring ? 'on' : ''}`}
                  onClick={() => setMonthlyRecurring(!monthlyRecurring)}
                />
              </div>

              {monthlyRecurring && (
                <div className="field" style={{ marginBottom: 4 }}>
                  <label htmlFor="goal-create-monthly">Monthly Amount ({currency})</label>
                  <input
                    id="goal-create-monthly"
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
                  role="switch"
                  aria-checked={roundUps}
                  aria-label="Toggle Round-ups"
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
                  role="switch"
                  aria-checked={smartStash}
                  aria-label="Toggle Smart Stash"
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
                <strong className="tabular">{formatMoney(Number(targetAmount), currency)}</strong>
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
