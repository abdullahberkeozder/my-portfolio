import React, { useEffect, useState } from 'react';
import { ArrowLeft, Calendar, Plus, Trash2, X } from 'lucide-react';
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

export default function SavingsDetailPage({ token, goalId, accounts, refreshTick, onRefresh, onBack }: Props) {
  const [detail, setDetail] = useState<SavingsGoalDetail | null>(null);
  const [showContribute, setShowContribute] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [showDelete, setShowDelete] = useState(false);

  // Contribute state
  const [sourceAccId, setSourceAccId] = useState(accounts[0]?.id ?? '');
  const [contribAmount, setContribAmount] = useState('250');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Edit state
  const [editName, setEditName] = useState('');
  const [editTarget, setEditTarget] = useState('');
  const [editDate, setEditDate] = useState('');

  useEffect(() => {
    let active = true;
    api.getSavingsDetail(token, goalId).then((res) => {
      if (!active) return;
      setDetail(res);
      setEditName(res.goal.name);
      setEditTarget(String(res.goal.targetAmount));
      setEditDate(res.goal.targetDate ?? '');
      const matchingAcc = accounts.find((a) => a.currency === res.goal.currency);
      if (matchingAcc) setSourceAccId(matchingAcc.id);
    });
    return () => {
      active = false;
    };
  }, [token, goalId, refreshTick]);

  if (!detail) {
    return <div className="card">Loading goal details...</div>;
  }

  const { goal, activities } = detail;
  const colors = goalIconColors(goal.icon);

  async function toggleRule(field: 'roundUpsEnabled' | 'monthlyRecurringEnabled') {
    await api.updateSavingsGoal(token, goal.id, { [field]: !goal[field] });
    onRefresh();
  }

  async function handleContribute(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api.contributeToGoal(token, goal.id, sourceAccId, Number(contribAmount));
      onRefresh();
      setShowContribute(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Transfer failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleEdit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api.updateSavingsGoal(token, goal.id, {
        name: editName,
        targetAmount: Number(editTarget),
        targetDate: editDate || undefined,
      });
      onRefresh();
      setShowEdit(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Update failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    setBusy(true);
    try {
      await api.deleteSavingsGoal(token, goal.id);
      onRefresh();
      onBack();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button className="icon-btn" onClick={onBack} aria-label="Back to Savings">
            <ArrowLeft size={16} />
          </button>
          <div className="quick-icon" style={{ background: colors.bg, color: colors.fg }}>
            <GoalIcon icon={goal.icon} />
          </div>
          <h1>{goal.name}</h1>
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          <button className="btn btn-forest" onClick={() => { setError(''); setShowContribute(true); }}>
            <Plus size={15} /> Add Funds
          </button>
          <button className="btn" onClick={() => { setError(''); setShowEdit(true); }}>
            Edit Goal
          </button>
          <button className="btn btn-danger" onClick={() => setShowDelete(true)}>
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
            <strong style={{ fontSize: '1.6rem', color: 'var(--forest-800)' }}>{goal.progressPercent}%</strong>
          </div>

          <div className="progress-track" style={{ height: 14, marginBottom: 18 }}>
            <div className="progress-fill" style={{ width: `${goal.progressPercent}%` }} />
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.84rem' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
              <Calendar size={15} color="var(--muted)" />
              Est. Completion: {goal.targetDate ?? 'Ongoing'}
            </span>
            <span className="pill pill-income">↗ ON TRACK</span>
          </div>
        </section>

        <section className="card">
          <h3 style={{ margin: '0 0 4px', fontSize: '1rem' }}>Projected Growth</h3>
          <p className="page-subtitle" style={{ marginBottom: 12 }}>Based on monthly contributions</p>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.86rem', marginBottom: 10 }}>
            <span style={{ color: 'var(--muted)' }}>Monthly Contribution</span>
            <strong className="tabular">
              {formatMoney(goal.monthlyRecurringAmount || 200, goal.currency)}/mo
            </strong>
          </div>
          <svg viewBox="0 0 260 95" style={{ width: '100%', height: 95 }}>
            <defs>
              <linearGradient id="projGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#d9f99d" stopOpacity="0.65" />
                <stop offset="100%" stopColor="#d9f99d" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            <path d="M 10 72 Q 110 58 250 18 L 250 85 L 10 85 Z" fill="url(#projGrad)" />
            <path d="M 10 72 Q 110 58 250 18" fill="none" stroke="#bef264" strokeWidth="4" strokeLinecap="round" />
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
              className={`toggle-switch ${goal.roundUpsEnabled ? 'on' : ''}`}
              onClick={() => toggleRule('roundUpsEnabled')}
            />
          </div>

          <div className="rule-row">
            <div>
              <strong style={{ display: 'block', fontSize: '0.9rem' }}>
                Monthly Recurring: {formatMoney(goal.monthlyRecurringAmount, goal.currency)}
              </strong>
              <span style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>Transfer on 1st of month</span>
            </div>
            <button
              type="button"
              className={`toggle-switch ${goal.monthlyRecurringEnabled ? 'on' : ''}`}
              onClick={() => toggleRule('monthlyRecurringEnabled')}
            />
          </div>
        </div>
      </section>

      {/* Recent Activity */}
      <section className="card" style={{ paddingBottom: 10 }}>
        <h2 style={{ margin: '0 0 12px', fontSize: '1.05rem' }}>Recent Activity</h2>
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
      </section>

      {/* Contribute Modal */}
      {showContribute && (
        <div className="backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div className="modal-header">
              <h2>Add Funds to {goal.name}</h2>
              <button className="icon-btn" onClick={() => setShowContribute(false)}><X size={16} /></button>
            </div>
            {error && <div className="alert alert-error">{error}</div>}
            <form onSubmit={handleContribute}>
              <div className="field">
                <label>From Account ({goal.currency})</label>
                <select value={sourceAccId} onChange={(e) => setSourceAccId(e.target.value)}>
                  {accounts
                    .filter((a) => a.currency === goal.currency)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} — {formatMoney(a.balance, a.currency)}
                      </option>
                    ))}
                </select>
              </div>
              <div className="field">
                <label>Contribution Amount ({goal.currency})</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={contribAmount}
                  onChange={(e) => setContribAmount(e.target.value)}
                />
              </div>
              <button type="submit" className="btn btn-forest" disabled={busy} style={{ width: '100%', minHeight: 44 }}>
                {busy ? 'Transferring...' : 'Transfer to Goal'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Edit Goal Modal */}
      {showEdit && (
        <div className="backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div className="modal-header">
              <h2>Edit Goal Settings</h2>
              <button className="icon-btn" onClick={() => setShowEdit(false)}><X size={16} /></button>
            </div>
            {error && <div className="alert alert-error">{error}</div>}
            <form onSubmit={handleEdit}>
              <div className="field">
                <label>Goal Name</label>
                <input required value={editName} onChange={(e) => setEditName(e.target.value)} />
              </div>
              <div className="field">
                <label>Target Amount ({goal.currency})</label>
                <input type="number" min="1" step="0.01" required value={editTarget} onChange={(e) => setEditTarget(e.target.value)} />
              </div>
              <div className="field">
                <label>Target Date</label>
                <input type="date" value={editDate} onChange={(e) => setEditDate(e.target.value)} />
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
        <div className="backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div className="modal-header">
              <h2>Delete Goal?</h2>
              <button className="icon-btn" onClick={() => setShowDelete(false)}><X size={16} /></button>
            </div>
            <p style={{ color: 'var(--muted)', lineHeight: 1.55, marginTop: 0 }}>
              Are you sure you want to delete <strong>&ldquo;{goal.name}&rdquo;</strong>? This action cannot be undone. All saved funds (
              <strong>{formatMoney(goal.savedAmount, goal.currency)}</strong>) will be transferred back to your linked account.
            </p>
            <div style={{ display: 'flex', gap: 10, marginTop: 20 }}>
              <button className="btn" style={{ flex: 1 }} onClick={() => setShowDelete(false)}>Cancel</button>
              <button className="btn btn-danger" style={{ flex: 1 }} disabled={busy} onClick={handleDelete}>
                {busy ? 'Deleting...' : 'Delete Goal'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
