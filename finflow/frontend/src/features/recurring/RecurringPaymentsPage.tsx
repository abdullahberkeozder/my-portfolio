import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  PauseCircle,
  PlayCircle,
  Plus,
  Repeat,
  Trash2,
  X,
} from 'lucide-react';
import { api, ApiError, formatMoney } from '../../lib/api';
import type { Account, RecurringOverview, RecurringPayment } from '../../lib/types';
import { categoryPillClass } from '../dashboard/DashboardPage';

interface Props {
  token: string;
  accounts: Account[];
  refreshTick: number;
  onRefresh: () => void;
}

export default function RecurringPaymentsPage({ token, accounts, refreshTick, onRefresh }: Props) {
  const [overview, setOverview] = useState<RecurringOverview | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [pauseTarget, setPauseTarget] = useState<RecurringPayment | null>(null);
  const [pauseDuration, setPauseDuration] = useState('For 1 month');
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api.listRecurringPayments(token).then((res) => {
      if (active) setOverview(res);
    });
    return () => {
      active = false;
    };
  }, [token, refreshTick]);

  async function handlePause() {
    if (!pauseTarget) return;
    setBusyId(pauseTarget.id);
    try {
      await api.pauseRecurringPayment(token, pauseTarget.id, pauseDuration);
      setPauseTarget(null);
      onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleResume(item: RecurringPayment) {
    setBusyId(item.id);
    try {
      await api.resumeRecurringPayment(token, item.id);
      onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(item: RecurringPayment) {
    setBusyId(item.id);
    try {
      await api.deleteRecurringPayment(token, item.id);
      onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Scheduled &amp; Recurring Payments</h1>
          <p className="page-subtitle">Manage subscriptions, automatic transfers, and upcoming bills.</p>
        </div>
        <button className="btn btn-dark" onClick={() => setShowAdd(true)}>
          <Plus size={16} /> Add Recurring Payment
        </button>
      </div>

      {/* 3 KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 18, marginBottom: 22 }}>
        <div className="card">
          <div style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>Monthly Total (USD)</div>
          <div className="tabular" style={{ fontSize: '1.7rem', fontWeight: 800, marginTop: 6 }}>
            {formatMoney(overview?.monthlyTotalUsd ?? 0, 'USD')}
          </div>
        </div>
        <div className="card">
          <div style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>Active Subscriptions</div>
          <div className="tabular" style={{ fontSize: '1.7rem', fontWeight: 800, marginTop: 6 }}>
            {overview?.activeCount ?? 0}
          </div>
        </div>
        <div className="card">
          <div style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>Next Payment Due</div>
          <div className="tabular" style={{ fontSize: '1.45rem', fontWeight: 800, marginTop: 8, color: 'var(--forest-800)' }}>
            {overview?.nextPaymentDue ?? 'None scheduled'}
          </div>
        </div>
      </div>

      {/* Recurring List */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <table className="tx-table">
          <thead>
            <tr>
              <th>Payment / Subscription</th>
              <th>Source Account</th>
              <th>Category</th>
              <th>Status</th>
              <th style={{ textAlign: 'right' }}>Amount</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {overview && overview.items.length === 0 && (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: 32, color: 'var(--muted)' }}>
                  No recurring payments yet. Click &ldquo;Add Recurring Payment&rdquo; to schedule one.
                </td>
              </tr>
            )}
            {(overview?.items ?? []).map((item) => (
              <tr key={item.id} style={{ cursor: 'default' }}>
                <td>
                  <div className="tx-counterparty">
                    <div className="tx-icon" style={{ background: '#f1f5f9', color: 'var(--forest-800)' }}>
                      <Repeat size={16} />
                    </div>
                    <div>
                      <strong>{item.merchantName}</strong>
                      <span className="tx-sub">
                        {item.frequency} • Next: {item.nextPaymentDate}
                      </span>
                    </div>
                  </div>
                </td>
                <td style={{ color: 'var(--muted)' }}>{item.sourceAccountName}</td>
                <td>
                  <span className={categoryPillClass(item.category)}>{item.category}</span>
                </td>
                <td>
                  {item.status === 'ACTIVE' ? (
                    <span className="status-dot SUCCEEDED">Active</span>
                  ) : (
                    <span className="status-dot PENDING">
                      Paused {item.pauseUntil ? `(${item.pauseUntil})` : ''}
                    </span>
                  )}
                </td>
                <td style={{ textAlign: 'right' }} className="tabular amount-out">
                  {formatMoney(item.amount, item.currency)}
                </td>
                <td style={{ textAlign: 'right' }}>
                  <div style={{ display: 'inline-flex', gap: 6 }}>
                    {item.status === 'ACTIVE' ? (
                      <button
                        className="btn"
                        style={{ minHeight: 32, padding: '0 10px', fontSize: '0.76rem' }}
                        disabled={busyId === item.id}
                        onClick={() => setPauseTarget(item)}
                      >
                        <PauseCircle size={14} /> Pause
                      </button>
                    ) : (
                      <button
                        className="btn btn-forest"
                        style={{ minHeight: 32, padding: '0 10px', fontSize: '0.76rem' }}
                        disabled={busyId === item.id}
                        onClick={() => handleResume(item)}
                      >
                        <PlayCircle size={14} /> Resume
                      </button>
                    )}
                    <button
                      className="icon-btn"
                      style={{ width: 32, height: 32 }}
                      title="Delete recurring payment"
                      disabled={busyId === item.id}
                      onClick={() => handleDelete(item)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pause Modal */}
      {pauseTarget && (
        <div className="backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div className="modal-header">
              <h2>Pause Subscription?</h2>
              <button className="icon-btn" onClick={() => setPauseTarget(null)}><X size={16} /></button>
            </div>
            <p style={{ color: 'var(--muted)', marginTop: 0 }}>
              Pause <strong>{pauseTarget.merchantName}</strong> ({formatMoney(pauseTarget.amount, pauseTarget.currency)} / {pauseTarget.frequency.toLowerCase()}).
            </p>
            <div className="field">
              <label>Pause Duration</label>
              <select value={pauseDuration} onChange={(e) => setPauseDuration(e.target.value)}>
                <option value="Until I resume">Until I resume</option>
                <option value="For 1 month">For 1 month</option>
                <option value="For 3 months">For 3 months</option>
                <option value="For 6 months">For 6 months</option>
              </select>
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
              <button className="btn" style={{ flex: 1 }} onClick={() => setPauseTarget(null)}>Cancel</button>
              <button className="btn btn-forest" style={{ flex: 1 }} onClick={handlePause}>Confirm Pause</button>
            </div>
          </div>
        </div>
      )}

      {/* 3-Step Add Recurring Payment Wizard */}
      {showAdd && (
        <AddRecurringWizardModal
          token={token}
          accounts={accounts}
          onCreated={() => {
            onRefresh();
            setShowAdd(false);
          }}
          onClose={() => setShowAdd(false)}
        />
      )}
    </div>
  );
}

function AddRecurringWizardModal({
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
  const [merchantName, setMerchantName] = useState('');
  const [amount, setAmount] = useState('');
  const [frequency, setFrequency] = useState<'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY'>('MONTHLY');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [category, setCategory] = useState('Services');
  const [sourceAccountId, setSourceAccountId] = useState(accounts[0]?.id ?? '');
  const [overdraftProtection, setOverdraftProtection] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const selectedAccount = accounts.find((a) => a.id === sourceAccountId) ?? accounts[0];

  async function handleConfirm() {
    setError('');
    setBusy(true);
    try {
      await api.createRecurringPayment(token, {
        sourceAccountId,
        merchantName,
        amount: Number(amount),
        frequency,
        category,
        startDate,
        overdraftProtection,
      });
      onCreated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not schedule payment.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="backdrop" role="dialog" aria-modal="true" aria-label="Add Recurring Payment">
      <div className="modal-card">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {step > 1 && (
              <button className="icon-btn" onClick={() => setStep((s) => (s - 1) as 1 | 2 | 3)}>
                <ArrowLeft size={16} />
              </button>
            )}
            <div>
              <h2>Add Recurring Payment</h2>
              <span style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>Step {step} of 3</span>
            </div>
          </div>
          <button className="icon-btn" onClick={onClose}><X size={16} /></button>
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
              <label>Merchant or Payment Name</label>
              <input
                required
                placeholder="e.g. Amazon Prime, House Rent"
                value={merchantName}
                onChange={(e) => setMerchantName(e.target.value)}
              />
            </div>
            <div className="dash-mid-row" style={{ gap: 12 }}>
              <div className="field">
                <label>Amount</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  placeholder="14.99"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Frequency</label>
                <select value={frequency} onChange={(e) => setFrequency(e.target.value as typeof frequency)}>
                  <option value="WEEKLY">Weekly</option>
                  <option value="MONTHLY">Monthly</option>
                  <option value="QUARTERLY">Quarterly</option>
                  <option value="YEARLY">Yearly</option>
                </select>
              </div>
            </div>
            <div className="dash-mid-row" style={{ gap: 12 }}>
              <div className="field">
                <label>Start Date</label>
                <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              </div>
              <div className="field">
                <label>Category</label>
                <select value={category} onChange={(e) => setCategory(e.target.value)}>
                  {['Housing', 'Services', 'Health', 'Entertainment', 'Shopping', 'Other'].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-forest"
              style={{ width: '100%', minHeight: 44 }}
              disabled={merchantName.trim().length < 2 || Number(amount) <= 0}
              onClick={() => setStep(2)}
            >
              Next: Payment Source <ArrowRight size={16} />
            </button>
          </div>
        )}

        {step === 2 && (
          <div>
            <div className="field">
              <label>Select Payment Source</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {accounts.map((acc) => (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => setSourceAccountId(acc.id)}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '12px 14px',
                      borderRadius: 12,
                      border: sourceAccountId === acc.id ? '2px solid var(--forest-800)' : '1px solid var(--border)',
                      background: sourceAccountId === acc.id ? '#f0fdf4' : '#ffffff',
                      textAlign: 'left',
                    }}
                  >
                    <div>
                      <strong style={{ display: 'block', fontSize: '0.9rem' }}>{acc.name}</strong>
                      <span style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>{acc.accountNumber}</span>
                    </div>
                    <strong className="tabular">{formatMoney(acc.balance, acc.currency)}</strong>
                  </button>
                ))}
              </div>
            </div>

            <div className="rule-row" style={{ marginBottom: 18 }}>
              <div>
                <strong style={{ display: 'block', fontSize: '0.86rem' }}>Enable Overdraft Protection</strong>
                <span style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>Notify before scheduled debit</span>
              </div>
              <button
                type="button"
                className={`toggle-switch ${overdraftProtection ? 'on' : ''}`}
                onClick={() => setOverdraftProtection(!overdraftProtection)}
              />
            </div>

            <button
              type="button"
              className="btn btn-forest"
              style={{ width: '100%', minHeight: 44 }}
              onClick={() => setStep(3)}
            >
              Next: Review &amp; Confirm <ArrowRight size={16} />
            </button>
          </div>
        )}

        {step === 3 && selectedAccount && (
          <div>
            <div style={{ padding: 16, borderRadius: 14, background: '#f8fafc', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 10, fontSize: '0.88rem', marginBottom: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>Payment For</span>
                <strong>{merchantName}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>Amount</span>
                <strong className="tabular">
                  {formatMoney(Number(amount), selectedAccount.currency)} ({frequency})
                </strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>Category</span>
                <strong>{category}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>Start Date</span>
                <strong>{startDate}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>From</span>
                <strong>{selectedAccount.name}</strong>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-forest"
              disabled={busy}
              style={{ width: '100%', minHeight: 46 }}
              onClick={handleConfirm}
            >
              {busy ? 'Scheduling...' : 'Confirm Recurring Payment'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
