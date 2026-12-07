import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Calendar, Plus, RefreshCw, Sparkles, Trash2, X } from 'lucide-react';
import { useToast } from '../../components/Toast';
import { api, ApiError, formatDateShort, formatMoney } from '../../lib/api';
import type { Account, SavingsGoalDetail } from '../../lib/types';
import { GoalIcon, goalIconColors } from './SavingsPage';

interface Props {
  token: string;
  goalId: string;
  accounts: Account[];
  refreshTick: number;
  onRefresh: () => void;
  onBack: () => void;
}

const ICON_OPTIONS = [
  { id: 'car', label: 'Car' },
  { id: 'shield', label: 'Emergency Shield' },
  { id: 'umbrella', label: 'Rainy Day Umbrella' },
  { id: 'home', label: 'Home' },
  { id: 'plane', label: 'Travel' },
  { id: 'target', label: 'Target' },
];

export default function SavingsDetailPage({ token, goalId, accounts, refreshTick, onRefresh, onBack }: Props) {
  const toast = useToast();
  const [detail, setDetail] = useState<SavingsGoalDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [showContribute, setShowContribute] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [togglingRule, setTogglingRule] = useState<string | null>(null);

  // Contribute state
  const [sourceAccId, setSourceAccId] = useState('');
  const [contribAmount, setContribAmount] = useState('250');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Edit state
  const [editName, setEditName] = useState('');
  const [editIcon, setEditIcon] = useState('target');
  const [editTarget, setEditTarget] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editMonthlyAmount, setEditMonthlyAmount] = useState('0');

  const syncFormState = useCallback(
    (res: SavingsGoalDetail) => {
      setDetail(res);
      setEditName(res.goal.name);
      setEditIcon(res.goal.icon || 'target');
      setEditTarget(String(res.goal.targetAmount));
      setEditDate(res.goal.targetDate ?? '');
      setEditMonthlyAmount(String(res.goal.monthlyRecurringAmount ?? 0));
      const matchingAcc = accounts.find((a) => a.currency === res.goal.currency && a.status === 'ACTIVE')
        ?? accounts.find((a) => a.currency === res.goal.currency);
      setSourceAccId(matchingAcc?.id ?? '');
    },
    [accounts]
  );

  const loadDetail = useCallback(async () => {
    setLoadError('');
    setLoading(true);
    try {
      const res = await api.getSavingsDetail(token, goalId);
      syncFormState(res);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : 'Could not load goal details.');
    } finally {
      setLoading(false);
    }
  }, [token, goalId, syncFormState]);

  useEffect(() => {
    let active = true;
    setLoadError('');
    api
      .getSavingsDetail(token, goalId)
      .then((res) => {
        if (!active) return;
        syncFormState(res);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof ApiError ? err.message : 'Could not load goal details.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, goalId, refreshTick]);

  // Escape dismissal for open modals
  useEffect(() => {
    if (!showContribute && !showEdit && !showDelete) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        setShowContribute(false);
        setShowEdit(false);
        setShowDelete(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showContribute, showEdit, showDelete, busy]);

  const projection = useMemo(() => {
    if (!detail) {
      return { linePath: '', areaPath: '', projected6Mo: 0, monthlyPace: 0, targetY: 18 };
    }
    const { goal } = detail;
    const monthlyPace = goal.monthlyRecurringEnabled ? goal.monthlyRecurringAmount : 0;
    const values = Array.from({ length: 6 }, (_, i) =>
      Math.min(goal.savedAmount + monthlyPace * i, Math.max(goal.targetAmount * 1.15, goal.savedAmount + monthlyPace * 5))
    );
    const maxV = Math.max(goal.targetAmount, ...values, 1);
    const minV = Math.min(goal.savedAmount * 0.8, 0);
    const span = Math.max(maxV - minV, 1);

    const xs = [12, 60, 108, 156, 204, 250];
    const topY = 14;
    const bottomY = 80;
    const pts = values.map((v, idx) => ({
      x: xs[idx],
      y: Number((bottomY - ((v - minV) / span) * (bottomY - topY)).toFixed(1)),
    }));

    let linePath = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const cx = (pts[i].x + pts[i + 1].x) / 2;
      linePath += ` C ${cx} ${pts[i].y}, ${cx} ${pts[i + 1].y}, ${pts[i + 1].x} ${pts[i + 1].y}`;
    }
    const areaPath = `${linePath} L ${pts[pts.length - 1].x} 86 L ${pts[0].x} 86 Z`;
    const targetY = Number((bottomY - ((goal.targetAmount - minV) / span) * (bottomY - topY)).toFixed(1));

    return {
      linePath,
      areaPath,
      projected6Mo: values[5],
      monthlyPace,
      targetY,
    };
  }, [detail]);

  if (loading && !detail) {
    return (
      <div>
        <div className="page-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button type="button" className="icon-btn" onClick={onBack} aria-label="Back to Savings">
              <ArrowLeft size={16} />
            </button>
            <div className="skeleton" style={{ width: 220, height: 30 }} />
          </div>
        </div>
        <div className="dash-grid" style={{ marginBottom: 20 }}>
          <div className="card">
            <div className="skeleton" style={{ height: 20, width: 120, marginBottom: 12 }} />
            <div className="skeleton" style={{ height: 38, width: 240, marginBottom: 16 }} />
            <div className="skeleton" style={{ height: 14, width: '100%' }} />
          </div>
          <div className="card">
            <div className="skeleton" style={{ height: 120, width: '100%' }} />
          </div>
        </div>
      </div>
    );
  }

  if (loadError && !detail) {
    return (
      <div className="card">
        <div className="alert alert-error" role="alert">{loadError}</div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button type="button" className="btn" onClick={onBack}>
            <ArrowLeft size={15} /> Back to Savings
          </button>
          <button type="button" className="btn btn-forest" onClick={loadDetail}>
            <RefreshCw size={15} /> Retry
          </button>
        </div>
      </div>
    );
  }

  if (!detail) return null;

  const { goal, activities } = detail;
  const colors = goalIconColors(goal.icon);
  const matchingAccounts = accounts.filter((a) => a.currency === goal.currency);
  const remainingToTarget = Math.max(Number((goal.targetAmount - goal.savedAmount).toFixed(2)), 0);

  const statusPill =
    goal.progressPercent >= 100 || goal.savedAmount >= goal.targetAmount
      ? { label: '✓ COMPLETED', cls: 'pill-income' }
      : goal.progressPercent >= 25 || goal.monthlyRecurringEnabled || activities.length > 0
      ? { label: '↗ ON TRACK', cls: 'pill-income' }
      : { label: '• GETTING STARTED', cls: 'pill-other' };

  async function toggleRule(field: 'roundUpsEnabled' | 'monthlyRecurringEnabled', label: string) {
    if (togglingRule) return;
    const nextVal = !goal[field];
    setTogglingRule(field);
    try {
      const updated = await api.updateSavingsGoal(token, goal.id, { [field]: nextVal });
      setDetail((prev) => (prev ? { ...prev, goal: updated } : prev));
      onRefresh();
      toast.success(`${label} ${nextVal ? 'enabled' : 'disabled'}.`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : `Could not update ${label}.`);
    } finally {
      setTogglingRule(null);
    }
  }

  async function handleContribute(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!sourceAccId) {
      setError(`No ${goal.currency} account selected.`);
      return;
    }
    const amt = Number(contribAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Enter a contribution amount greater than 0.');
      return;
    }
    setBusy(true);
    try {
      await api.contributeToGoal(token, goal.id, sourceAccId, amt);
      onRefresh();
      setShowContribute(false);
      toast.success(`Added ${formatMoney(amt, goal.currency)} to ${goal.name}.`);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Transfer failed.';
      setError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  async function handleEdit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const targetNum = Number(editTarget);
    const monthlyNum = Number(editMonthlyAmount || 0);
    if (!editName.trim()) {
      setError('Goal name is required.');
      return;
    }
    if (!Number.isFinite(targetNum) || targetNum < 1) {
      setError('Target amount must be at least 1.');
      return;
    }
    setBusy(true);
    try {
      const updated = await api.updateSavingsGoal(token, goal.id, {
        name: editName.trim(),
        icon: editIcon,
        targetAmount: targetNum,
        targetDate: editDate || undefined,
        monthlyRecurringAmount: Math.max(0, monthlyNum),
      });
      setDetail((prev) => (prev ? { ...prev, goal: updated } : prev));
      onRefresh();
      setShowEdit(false);
      toast.success('Goal settings saved.');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Update failed.';
      setError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    setBusy(true);
    try {
      await api.deleteSavingsGoal(token, goal.id);
      toast.success(`Deleted "${goal.name}".`);
      onRefresh();
      onBack();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not delete goal.');
    } finally {
      setBusy(false);
    }
  }

  function openContributeModal() {
    setError('');
    if (matchingAccounts.length > 0 && !matchingAccounts.some((a) => a.id === sourceAccId)) {
      setSourceAccId(matchingAccounts[0].id);
    }
    setShowContribute(true);
  }

  function openEditModal() {
    setError('');
    setEditName(goal.name);
    setEditIcon(goal.icon || 'target');
    setEditTarget(String(goal.targetAmount));
    setEditDate(goal.targetDate ?? '');
    setEditMonthlyAmount(String(goal.monthlyRecurringAmount ?? 0));
    setShowEdit(true);
  }

  return (
    <div>
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button type="button" className="icon-btn" onClick={onBack} aria-label="Back to Savings">
            <ArrowLeft size={16} />
          </button>
          <div className="quick-icon" style={{ background: colors.bg, color: colors.fg }}>
            <GoalIcon icon={goal.icon} />
          </div>
          <h1>{goal.name}</h1>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-forest" onClick={openContributeModal}>
            <Plus size={15} /> Add Funds
          </button>
          <button type="button" className="btn" onClick={openEditModal}>
            Edit Goal
          </button>
          <button type="button" className="btn btn-danger" onClick={() => setShowDelete(true)}>
            <Trash2 size={15} /> Delete Goal
          </button>
        </div>
      </div>

      {/* Top Row: Progress + Projected Growth */}
      <div className="dash-grid" style={{ marginBottom: 20 }}>
        <section className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 }}>
            <div>
              <div style={{ fontSize: '0.84rem', color: 'var(--muted)' }}>Progress</div>
              <div className="tabular" style={{ marginTop: 4 }}>
                <strong style={{ fontSize: '2rem', fontWeight: 800 }}>
                  {formatMoney(goal.savedAmount, goal.currency)}
                </strong>{' '}
                <span style={{ color: 'var(--muted)' }}>
                  of {formatMoney(goal.targetAmount, goal.currency)} saved
                </span>
              </div>
            </div>
            <strong className="tabular" style={{ fontSize: '1.6rem', color: 'var(--forest-800)' }}>
              {goal.progressPercent}%
            </strong>
          </div>

          <div className="progress-track" style={{ height: 14, marginBottom: 18 }}>
            <div className="progress-fill" style={{ width: `${Math.min(goal.progressPercent, 100)}%` }} />
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.84rem', flexWrap: 'wrap', gap: 8 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
              <Calendar size={15} color="var(--muted)" />
              Est. Completion: {goal.targetDate ?? 'Ongoing'}
            </span>
            <span className={`pill ${statusPill.cls}`}>{statusPill.label}</span>
          </div>
        </section>

        <section className="card">
          <h3 style={{ margin: '0 0 4px', fontSize: '1rem' }}>Projected Growth</h3>
          <p className="page-subtitle" style={{ marginBottom: 12 }}>
            {projection.monthlyPace > 0
              ? `6-month outlook at ${formatMoney(projection.monthlyPace, goal.currency)}/mo`
              : 'Enable monthly recurring to project growth'}
          </p>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.86rem', marginBottom: 10 }}>
            <span style={{ color: 'var(--muted)' }}>Projected in 6 Months</span>
            <strong className="tabular">
              {formatMoney(projection.projected6Mo, goal.currency)}
            </strong>
          </div>
          <svg viewBox="0 0 260 95" style={{ width: '100%', height: 95 }} aria-label="Projected goal growth curve">
            <defs>
              <linearGradient id="projGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#84cc16" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#84cc16" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            <line
              x1="10"
              y1={projection.targetY}
              x2="250"
              y2={projection.targetY}
              stroke="#0f4c3a"
              strokeDasharray="4 4"
              strokeOpacity="0.28"
            />
            {projection.areaPath && <path d={projection.areaPath} fill="url(#projGrad)" />}
            {projection.linePath && (
              <path d={projection.linePath} fill="none" stroke="#65a30d" strokeWidth="3.5" strokeLinecap="round" />
            )}
          </svg>
        </section>
      </div>

      {/* Savings Strategy */}
      <section className="card" style={{ marginBottom: 20 }}>
        <h2 style={{ margin: '0 0 4px', fontSize: '1.05rem' }}>Savings Strategy</h2>
        <p className="page-subtitle" style={{ marginBottom: 14 }}>How you&apos;re automating your progress</p>
        <div className="dash-mid-row">
          <div className="rule-row">
            <div>
              <strong style={{ display: 'block', fontSize: '0.9rem' }}>Round-ups</strong>
              <span style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>Spare change savings</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={goal.roundUpsEnabled}
              aria-label="Toggle Round-ups"
              disabled={togglingRule !== null}
              className={`toggle-switch ${goal.roundUpsEnabled ? 'on' : ''}`}
              onClick={() => toggleRule('roundUpsEnabled', 'Round-ups')}
            />
          </div>

          <div className="rule-row">
            <div>
              <strong className="tabular" style={{ display: 'block', fontSize: '0.9rem' }}>
                Monthly Recurring: {formatMoney(goal.monthlyRecurringAmount, goal.currency)}
              </strong>
              <span style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>Transfer on 1st of month</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={goal.monthlyRecurringEnabled}
              aria-label="Toggle Monthly Recurring"
              disabled={togglingRule !== null}
              className={`toggle-switch ${goal.monthlyRecurringEnabled ? 'on' : ''}`}
              onClick={() => toggleRule('monthlyRecurringEnabled', 'Monthly Recurring')}
            />
          </div>
        </div>
      </section>

      {/* Recent Activity */}
      <section className="card" style={{ paddingBottom: 16 }}>
        <h2 style={{ margin: '0 0 12px', fontSize: '1.05rem' }}>Recent Activity</h2>
        {activities.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '24px 12px' }}>
            <Sparkles size={24} color="var(--muted)" style={{ marginBottom: 8 }} />
            <p className="page-subtitle" style={{ marginBottom: 14 }}>
              No contributions or milestone activity recorded yet. Add funds to kick off this goal.
            </p>
            <button type="button" className="btn btn-forest" onClick={openContributeModal}>
              <Plus size={15} /> Add First Contribution
            </button>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="tx-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Description</th>
                  <th>Type</th>
                  <th style={{ textAlign: 'right' }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {activities.map((act) => (
                  <tr key={act.id} style={{ cursor: 'default' }}>
                    <td style={{ color: 'var(--muted)' }}>{formatDateShort(act.createdAt)}</td>
                    <td><strong>{act.description}</strong></td>
                    <td>
                      <span
                        className={`pill ${
                          act.activityType === 'MILESTONE'
                            ? 'pill-food'
                            : act.activityType === 'INTEREST'
                            ? 'pill-income'
                            : 'pill-services'
                        }`}
                      >
                        {act.activityType.replace('_', '-')}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }} className="tabular amount-in">
                      {act.amount > 0 ? `+${formatMoney(act.amount, goal.currency)}` : '--'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Contribute Modal */}
      {showContribute && (
        <div
          className="backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Add Funds to ${goal.name}`}
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setShowContribute(false);
          }}
        >
          <div className="modal-card">
            <div className="modal-header">
              <h2>Add Funds to {goal.name}</h2>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close"
                disabled={busy}
                onClick={() => setShowContribute(false)}
              >
                <X size={16} />
              </button>
            </div>
            {error && <div className="alert alert-error" role="alert">{error}</div>}
            <form onSubmit={handleContribute}>
              <div className="field">
                <label htmlFor="contrib-source-acc">From Account ({goal.currency})</label>
                {matchingAccounts.length === 0 ? (
                  <div className="alert alert-error" role="alert" style={{ marginBottom: 0 }}>
                    No active {goal.currency} account available. Open a {goal.currency} account first to fund this goal.
                  </div>
                ) : (
                  <select
                    id="contrib-source-acc"
                    value={sourceAccId}
                    onChange={(e) => setSourceAccId(e.target.value)}
                  >
                    {matchingAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} — {formatMoney(a.balance, a.currency)}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="field">
                <label htmlFor="contrib-amount">Contribution Amount ({goal.currency})</label>
                <input
                  id="contrib-amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={contribAmount}
                  onChange={(e) => setContribAmount(e.target.value)}
                />
              </div>

              <div className="filter-chips" style={{ marginBottom: 18 }}>
                {[100, 250, 500].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className="filter-chip tabular"
                    onClick={() => setContribAmount(String(preset))}
                  >
                    +{preset}
                  </button>
                ))}
                <button
                  type="button"
                  className="filter-chip tabular"
                  disabled={remainingToTarget <= 0}
                  onClick={() => setContribAmount(remainingToTarget.toFixed(2))}
                >
                  Remaining to Target ({formatMoney(remainingToTarget, goal.currency)})
                </button>
              </div>

              <button
                type="submit"
                className="btn btn-forest"
                disabled={busy || matchingAccounts.length === 0}
                style={{ width: '100%', minHeight: 44 }}
              >
                {busy ? 'Transferring...' : 'Transfer to Goal'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Edit Goal Modal */}
      {showEdit && (
        <div
          className="backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Edit Goal Settings"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setShowEdit(false);
          }}
        >
          <div className="modal-card">
            <div className="modal-header">
              <h2>Edit Goal Settings</h2>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close"
                disabled={busy}
                onClick={() => setShowEdit(false)}
              >
                <X size={16} />
              </button>
            </div>
            {error && <div className="alert alert-error" role="alert">{error}</div>}
            <form onSubmit={handleEdit}>
              <div className="field">
                <label htmlFor="edit-goal-name">Goal Name</label>
                <input
                  id="edit-goal-name"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                />
              </div>

              <div className="field">
                <label>Goal Icon</label>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  {ICON_OPTIONS.map((ic) => (
                    <button
                      key={ic.id}
                      type="button"
                      aria-label={ic.label}
                      aria-pressed={editIcon === ic.id}
                      onClick={() => setEditIcon(ic.id)}
                      style={{
                        width: 42,
                        height: 42,
                        borderRadius: 12,
                        border: editIcon === ic.id ? '2px solid var(--forest-800)' : '1px solid var(--border)',
                        background: editIcon === ic.id ? '#f0fdf4' : '#ffffff',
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
                <label htmlFor="edit-goal-target">Target Amount ({goal.currency})</label>
                <input
                  id="edit-goal-target"
                  type="number"
                  min="1"
                  step="0.01"
                  required
                  value={editTarget}
                  onChange={(e) => setEditTarget(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="edit-goal-monthly">Monthly Recurring Amount ({goal.currency})</label>
                <input
                  id="edit-goal-monthly"
                  type="number"
                  min="0"
                  step="0.01"
                  value={editMonthlyAmount}
                  onChange={(e) => setEditMonthlyAmount(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="edit-goal-date">Target Date</label>
                <input
                  id="edit-goal-date"
                  type="date"
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                />
              </div>
              <button type="submit" className="btn btn-forest" disabled={busy} style={{ width: '100%', minHeight: 44 }}>
                {busy ? 'Saving...' : 'Save Changes'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Delete Goal Confirmation Modal */}
      {showDelete && (
        <div
          className="backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Delete Goal Confirmation"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setShowDelete(false);
          }}
        >
          <div className="modal-card">
            <div className="modal-header">
              <h2>Delete Goal?</h2>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close"
                disabled={busy}
                onClick={() => setShowDelete(false)}
              >
                <X size={16} />
              </button>
            </div>
            <p style={{ color: 'var(--muted)', lineHeight: 1.55, marginTop: 0 }}>
              Are you sure you want to delete <strong>&ldquo;{goal.name}&rdquo;</strong>? This action cannot be undone. All saved funds (
              <strong className="tabular">{formatMoney(goal.savedAmount, goal.currency)}</strong>) will be transferred back to your linked account.
            </p>
            <div style={{ display: 'flex', gap: 10, marginTop: 20 }}>
              <button type="button" className="btn" style={{ flex: 1 }} disabled={busy} onClick={() => setShowDelete(false)}>
                Cancel
              </button>
              <button type="button" className="btn btn-danger" style={{ flex: 1 }} disabled={busy} onClick={handleDelete}>
                {busy ? 'Deleting...' : 'Delete Goal'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
