import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  Repeat,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useToast } from '../../components/Toast';
import { api, ApiError, formatMoney } from '../../lib/api';
import type { Account, RecurringOverview, RecurringPayment } from '../../lib/types';
import { categoryPillClass } from '../dashboard/DashboardPage';

interface Props {
  token: string;
  accounts: Account[];
  refreshTick: number;
  onRefresh: () => void;
}

type StatusFilter = 'ALL' | 'ACTIVE' | 'PAUSED';

const FREQUENCY_LABELS: Record<RecurringPayment['frequency'], string> = {
  WEEKLY: 'Weekly',
  MONTHLY: 'Monthly',
  QUARTERLY: 'Quarterly',
  YEARLY: 'Yearly',
};

const CATEGORIES = ['Housing', 'Services', 'Health', 'Entertainment', 'Shopping', 'Other'];

export default function RecurringPaymentsPage({ token, accounts, refreshTick, onRefresh }: Props) {
  const toast = useToast();
  const [overview, setOverview] = useState<RecurringOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [retryTick, setRetryTick] = useState(0);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');

  const [showAdd, setShowAdd] = useState(false);
  const [detailTarget, setDetailTarget] = useState<RecurringPayment | null>(null);
  const [editTarget, setEditTarget] = useState<RecurringPayment | null>(null);
  const [pauseTarget, setPauseTarget] = useState<RecurringPayment | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RecurringPayment | null>(null);
  const [pauseDuration, setPauseDuration] = useState('For 1 month');
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    api
      .listRecurringPayments(token)
      .then((res) => {
        if (active) setOverview(res);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof ApiError ? err.message : 'Could not load recurring payments.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, refreshTick, retryTick]);

  // Escape dismissal for inline Pause, Delete, and Detail modals
  useEffect(() => {
    if (!pauseTarget && !deleteTarget && !detailTarget) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      if (busyId) return;
      if (pauseTarget) setPauseTarget(null);
      else if (deleteTarget) setDeleteTarget(null);
      else if (detailTarget) setDetailTarget(null);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pauseTarget, deleteTarget, detailTarget, busyId]);

  async function handlePause() {
    if (!pauseTarget) return;
    setBusyId(pauseTarget.id);
    try {
      await api.pauseRecurringPayment(token, pauseTarget.id, pauseDuration);
      toast.success(`Paused ${pauseTarget.merchantName} (${pauseDuration.toLowerCase()}).`);
      setPauseTarget(null);
      onRefresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not pause recurring payment.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleResume(item: RecurringPayment) {
    setBusyId(item.id);
    try {
      await api.resumeRecurringPayment(token, item.id);
      toast.success(`Resumed ${item.merchantName}.`);
      setDetailTarget((prev) => (prev?.id === item.id ? null : prev));
      onRefresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not resume recurring payment.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      await api.deleteRecurringPayment(token, deleteTarget.id);
      toast.success(`Deleted ${deleteTarget.merchantName}.`);
      setDeleteTarget(null);
      setDetailTarget((prev) => (prev?.id === deleteTarget.id ? null : prev));
      onRefresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not delete recurring payment.');
    } finally {
      setBusyId(null);
    }
  }

  const allItems = overview?.items ?? [];
  const filteredItems = allItems.filter((item) => {
    if (statusFilter === 'ACTIVE' && item.status !== 'ACTIVE') return false;
    if (statusFilter === 'PAUSED' && item.status !== 'PAUSED') return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      item.merchantName.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q) ||
      (item.subtitle?.toLowerCase().includes(q) ?? false) ||
      item.sourceAccountName.toLowerCase().includes(q)
    );
  });

  const pausedCount = allItems.filter((i) => i.status === 'PAUSED').length;
  const monthlyTotal = overview?.monthlyTotalUsd ?? 0;
  const annualProjection = monthlyTotal * 12;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Scheduled &amp; Recurring Payments</h1>
          <p className="page-subtitle">Manage subscriptions, automatic transfers, and upcoming bills.</p>
        </div>
        <button type="button" className="btn btn-dark" onClick={() => setShowAdd(true)}>
          <Plus size={16} /> Add Recurring Payment
        </button>
      </div>

      {/* 3 KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 18, marginBottom: 18 }}>
        {loading && !overview ? (
          Array.from({ length: 3 }).map((_, i) => (
            <div className="card" key={`kpi-skel-${i}`}>
              <div className="skeleton" style={{ width: 130, height: 13 }} />
              <div className="skeleton" style={{ width: 160, height: 28, marginTop: 10 }} />
            </div>
          ))
        ) : (
          <>
            <div className="card">
              <div style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>Monthly Total (USD)</div>
              <div className="tabular" style={{ fontSize: '1.7rem', fontWeight: 800, marginTop: 6 }}>
                {formatMoney(monthlyTotal, 'USD')}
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
          </>
        )}
      </div>

      {/* Compact Subscription Spend & Saving Tip Banner */}
      <div
        className="card"
        style={{
          marginBottom: 18,
          padding: '14px 20px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          background:
            'linear-gradient(120deg, rgba(15, 76, 58, 0.05) 0%, rgba(232, 255, 89, 0.16) 100%), var(--surface)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              background: 'var(--forest-800)',
              color: 'var(--lime)',
              display: 'grid',
              placeItems: 'center',
              flexShrink: 0,
            }}
          >
            <Sparkles size={16} aria-hidden="true" />
          </div>
          <div style={{ fontSize: '0.85rem', lineHeight: 1.45 }}>
            <strong style={{ color: 'var(--ink)' }}>Subscription Spend &amp; Saving Tip:</strong>{' '}
            <span style={{ color: 'var(--muted)' }}>
              At <strong className="tabular" style={{ color: 'var(--ink)' }}>{formatMoney(monthlyTotal, 'USD')}/mo</strong>,
              your annual recurring run rate is{' '}
              <strong className="tabular" style={{ color: 'var(--forest-800)' }}>
                {formatMoney(annualProjection, 'USD')}
              </strong>
              .{' '}
              {pausedCount > 0
                ? `You currently have ${pausedCount} paused ${pausedCount === 1 ? 'plan' : 'plans'} saving you money.`
                : 'Pause unused seasonal subscriptions for 1–3 months to trim annual spend without losing setup.'}
            </span>
          </div>
        </div>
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
            style={{ minHeight: 32, padding: '0 12px', fontSize: '0.78rem' }}
            onClick={() => setRetryTick((t) => t + 1)}
          >
            Retry
          </button>
        </div>
      )}

      {/* Search & Status Filter Bar */}
      <div className="card filter-bar">
        <div className="search-box" style={{ width: 260 }}>
          <Search size={15} className="search-lead" aria-hidden="true" />
          <input
            aria-label="Search recurring payments"
            placeholder="Search payments or categories..."
            style={{ paddingRight: 14 }}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }} role="group" aria-label="Filter by status">
          {([
            { id: 'ALL', label: `All (${allItems.length})` },
            { id: 'ACTIVE', label: `Active (${allItems.filter((i) => i.status === 'ACTIVE').length})` },
            { id: 'PAUSED', label: `Paused (${pausedCount})` },
          ] as const).map((pill) => (
            <button
              key={pill.id}
              type="button"
              aria-pressed={statusFilter === pill.id}
              className={`btn ${statusFilter === pill.id ? 'btn-forest' : ''}`}
              style={{ minHeight: 36, padding: '0 14px', fontSize: '0.82rem' }}
              onClick={() => setStatusFilter(pill.id)}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </div>

      {/* Recurring List */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-scroll">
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
              {loading &&
                !overview &&
                Array.from({ length: 4 }).map((_, idx) => (
                  <tr key={`rec-skel-${idx}`} style={{ cursor: 'default' }}>
                    <td>
                      <div className="tx-counterparty">
                        <div className="skeleton" style={{ width: 38, height: 38, borderRadius: '50%' }} />
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <div className="skeleton" style={{ width: 130, height: 13 }} />
                          <div className="skeleton" style={{ width: 100, height: 10 }} />
                        </div>
                      </div>
                    </td>
                    <td><div className="skeleton" style={{ width: 110, height: 13 }} /></td>
                    <td><div className="skeleton" style={{ width: 78, height: 22, borderRadius: 999 }} /></td>
                    <td><div className="skeleton" style={{ width: 72, height: 13 }} /></td>
                    <td style={{ textAlign: 'right' }}>
                      <div className="skeleton" style={{ width: 78, height: 14, marginLeft: 'auto' }} />
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div className="skeleton" style={{ width: 118, height: 30, borderRadius: 999, marginLeft: 'auto' }} />
                    </td>
                  </tr>
                ))}

              {!loading && overview && allItems.length === 0 && (
                <tr style={{ cursor: 'default' }}>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 32, color: 'var(--muted)' }}>
                    No recurring payments yet. Click &ldquo;Add Recurring Payment&rdquo; to schedule one.
                  </td>
                </tr>
              )}

              {!loading && overview && allItems.length > 0 && filteredItems.length === 0 && (
                <tr style={{ cursor: 'default' }}>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 32, color: 'var(--muted)' }}>
                    No recurring payments match your search or status filter.
                  </td>
                </tr>
              )}

              {filteredItems.map((item) => (
                <tr
                  key={item.id}
                  tabIndex={0}
                  aria-label={`View details for ${item.merchantName}`}
                  onClick={() => setDetailTarget(item)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setDetailTarget(item);
                    }
                  }}
                >
                  <td>
                    <div className="tx-counterparty">
                      <div className="tx-icon" style={{ background: '#f1f5f9', color: 'var(--forest-800)' }}>
                        <Repeat size={16} />
                      </div>
                      <div>
                        <strong>{item.merchantName}</strong>
                        <span className="tx-sub">
                          {item.subtitle ? `${item.subtitle} • ` : ''}
                          {FREQUENCY_LABELS[item.frequency]} • Next: {item.nextPaymentDate}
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
                    <div
                      style={{ display: 'inline-flex', gap: 6 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 32, height: 32 }}
                        aria-label={`Edit ${item.merchantName}`}
                        title="Edit recurring payment"
                        disabled={busyId === item.id}
                        onClick={() => setEditTarget(item)}
                      >
                        <Pencil size={14} />
                      </button>
                      {item.status === 'ACTIVE' ? (
                        <button
                          type="button"
                          className="btn"
                          style={{ minHeight: 32, padding: '0 10px', fontSize: '0.76rem' }}
                          disabled={busyId === item.id}
                          onClick={() => setPauseTarget(item)}
                        >
                          <PauseCircle size={14} /> Pause
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-forest"
                          style={{ minHeight: 32, padding: '0 10px', fontSize: '0.76rem' }}
                          disabled={busyId === item.id}
                          onClick={() => handleResume(item)}
                        >
                          <PlayCircle size={14} /> Resume
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 32, height: 32 }}
                        aria-label={`Delete ${item.merchantName}`}
                        title="Delete recurring payment"
                        disabled={busyId === item.id}
                        onClick={() => setDeleteTarget(item)}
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
      </div>

      {/* Payment Detail Modal */}
      {detailTarget && (
        <RecurringDetailModal
          item={detailTarget}
          busy={busyId === detailTarget.id}
          onClose={() => setDetailTarget(null)}
          onEdit={() => {
            const target = detailTarget;
            setDetailTarget(null);
            setEditTarget(target);
          }}
          onPause={() => {
            const target = detailTarget;
            setDetailTarget(null);
            setPauseTarget(target);
          }}
          onResume={() => handleResume(detailTarget)}
        />
      )}

      {/* Edit Recurring Payment Modal */}
      {editTarget && (
        <EditRecurringModal
          token={token}
          item={editTarget}
          accounts={accounts}
          onUpdated={() => {
            toast.success(`Updated ${editTarget.merchantName}.`);
            setEditTarget(null);
            onRefresh();
          }}
          onClose={() => setEditTarget(null)}
        />
      )}

      {/* Pause Modal */}
      {pauseTarget && (
        <div
          className="backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Pause Subscription"
          onClick={() => {
            if (!busyId) setPauseTarget(null);
          }}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Pause Subscription?</h2>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close pause modal"
                disabled={busyId === pauseTarget.id}
                onClick={() => setPauseTarget(null)}
              >
                <X size={16} />
              </button>
            </div>
            <p style={{ color: 'var(--muted)', marginTop: 0 }}>
              Pause <strong>{pauseTarget.merchantName}</strong> (
              <span className="tabular">{formatMoney(pauseTarget.amount, pauseTarget.currency)}</span> /{' '}
              {pauseTarget.frequency.toLowerCase()}).
            </p>
            <div className="field">
              <label htmlFor="pause-duration-select">Pause Duration</label>
              <select
                id="pause-duration-select"
                value={pauseDuration}
                onChange={(e) => setPauseDuration(e.target.value)}
              >
                <option value="Until I resume">Until I resume</option>
                <option value="For 1 month">For 1 month</option>
                <option value="For 3 months">For 3 months</option>
                <option value="For 6 months">For 6 months</option>
              </select>
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
              <button
                type="button"
                className="btn"
                style={{ flex: 1 }}
                disabled={busyId === pauseTarget.id}
                onClick={() => setPauseTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-forest"
                style={{ flex: 1 }}
                disabled={busyId === pauseTarget.id}
                onClick={handlePause}
              >
                {busyId === pauseTarget.id ? 'Pausing...' : 'Confirm Pause'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Delete Recurring Payment"
          onClick={() => {
            if (!busyId) setDeleteTarget(null);
          }}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Delete Recurring Payment?</h2>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close delete confirmation"
                disabled={busyId === deleteTarget.id}
                onClick={() => setDeleteTarget(null)}
              >
                <X size={16} />
              </button>
            </div>
            <p style={{ color: 'var(--muted)', marginTop: 0, lineHeight: 1.5 }}>
              Are you sure you want to delete <strong>{deleteTarget.merchantName}</strong> (
              <span className="tabular">{formatMoney(deleteTarget.amount, deleteTarget.currency)}</span> ·{' '}
              {FREQUENCY_LABELS[deleteTarget.frequency]})? Future scheduled debits will be stopped.
            </p>
            <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
              <button
                type="button"
                className="btn"
                style={{ flex: 1 }}
                disabled={busyId === deleteTarget.id}
                onClick={() => setDeleteTarget(null)}
              >
                Keep Payment
              </button>
              <button
                type="button"
                className="btn btn-danger"
                style={{ flex: 1 }}
                disabled={busyId === deleteTarget.id}
                onClick={handleConfirmDelete}
              >
                {busyId === deleteTarget.id ? 'Deleting...' : 'Delete Payment'}
              </button>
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
            toast.success('Recurring payment scheduled.');
            onRefresh();
            setShowAdd(false);
          }}
          onClose={() => setShowAdd(false)}
        />
      )}
    </div>
  );
}

function RecurringDetailModal({
  item,
  busy,
  onClose,
  onEdit,
  onPause,
  onResume,
}: {
  item: RecurringPayment;
  busy: boolean;
  onClose: () => void;
  onEdit: () => void;
  onPause: () => void;
  onResume: () => void;
}) {
  return (
    <div
      className="backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Details for ${item.merchantName}`}
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>{item.merchantName}</h2>
            {item.subtitle && (
              <span style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>{item.subtitle}</span>
            )}
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close payment details"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        <div
          style={{
            padding: 16,
            borderRadius: 14,
            background: '#f8fafc',
            border: '1px solid var(--border)',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            fontSize: '0.88rem',
            marginBottom: 18,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ color: 'var(--muted)' }}>Amount</span>
            <strong className="tabular" style={{ fontSize: '1.05rem' }}>
              {formatMoney(item.amount, item.currency)}
            </strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ color: 'var(--muted)' }}>Frequency</span>
            <strong>{FREQUENCY_LABELS[item.frequency]}</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ color: 'var(--muted)' }}>Category</span>
            <span className={categoryPillClass(item.category)}>{item.category}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ color: 'var(--muted)' }}>Source Account</span>
            <strong>{item.sourceAccountName}</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ color: 'var(--muted)' }}>Next Due Date</span>
            <strong className="tabular">{item.nextPaymentDate}</strong>
          </div>
          {item.endDate && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ color: 'var(--muted)' }}>End Date</span>
              <strong className="tabular">{item.endDate}</strong>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ color: 'var(--muted)' }}>Status</span>
            {item.status === 'ACTIVE' ? (
              <span className="status-dot SUCCEEDED">Active</span>
            ) : (
              <span className="status-dot PENDING">
                Paused {item.pauseUntil ? `(${item.pauseUntil})` : ''}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ color: 'var(--muted)' }}>Overdraft Protection</span>
            <span
              className="pill"
              style={{
                background: item.overdraftProtection ? 'var(--positive-bg)' : 'var(--surface-subtle)',
                color: item.overdraftProtection ? 'var(--positive)' : 'var(--muted)',
              }}
            >
              <ShieldCheck size={13} aria-hidden="true" />
              {item.overdraftProtection ? 'Enabled' : 'Disabled'}
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button type="button" className="btn" style={{ flex: 1 }} onClick={onEdit}>
            <Pencil size={14} /> Edit
          </button>
          {item.status === 'ACTIVE' ? (
            <button type="button" className="btn" style={{ flex: 1 }} onClick={onPause}>
              <PauseCircle size={14} /> Pause
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-forest"
              style={{ flex: 1 }}
              disabled={busy}
              onClick={onResume}
            >
              <PlayCircle size={14} /> {busy ? 'Resuming...' : 'Resume'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function EditRecurringModal({
  token,
  item,
  accounts,
  onUpdated,
  onClose,
}: {
  token: string;
  item: RecurringPayment;
  accounts: Account[];
  onUpdated: () => void;
  onClose: () => void;
}) {
  const [sourceAccountId, setSourceAccountId] = useState(item.sourceAccountId);
  const [amount, setAmount] = useState(String(item.amount));
  const [frequency, setFrequency] = useState<RecurringPayment['frequency']>(item.frequency);
  const [category, setCategory] = useState(item.category);
  const [nextPaymentDate, setNextPaymentDate] = useState(item.nextPaymentDate);
  const [endDate, setEndDate] = useState(item.endDate ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !busy) onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setError('Please enter an amount greater than zero.');
      return;
    }
    if (!nextPaymentDate) {
      setError('Next payment date is required.');
      return;
    }
    setBusy(true);
    try {
      await api.updateRecurringPayment(token, item.id, {
        sourceAccountId,
        amount: numAmount,
        frequency,
        category,
        nextPaymentDate,
        endDate: endDate || undefined,
      });
      onUpdated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update recurring payment.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Edit ${item.merchantName}`}
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Edit Recurring Payment</h2>
            <span style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>{item.merchantName}</span>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close edit modal"
            disabled={busy}
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="dash-mid-row" style={{ gap: 12 }}>
            <div className="field">
              <label htmlFor="edit-rec-amount">Amount ({item.currency})</label>
              <input
                id="edit-rec-amount"
                type="number"
                min="0.01"
                step="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="edit-rec-freq">Frequency</label>
              <select
                id="edit-rec-freq"
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as RecurringPayment['frequency'])}
              >
                <option value="WEEKLY">Weekly</option>
                <option value="MONTHLY">Monthly</option>
                <option value="QUARTERLY">Quarterly</option>
                <option value="YEARLY">Yearly</option>
              </select>
            </div>
          </div>

          <div className="dash-mid-row" style={{ gap: 12 }}>
            <div className="field">
              <label htmlFor="edit-rec-category">Category</label>
              <select
                id="edit-rec-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="edit-rec-account">Source Account</label>
              <select
                id="edit-rec-account"
                value={sourceAccountId}
                onChange={(e) => setSourceAccountId(e.target.value)}
              >
                {accounts.length === 0 ? (
                  <option value={item.sourceAccountId}>{item.sourceAccountName}</option>
                ) : (
                  accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({formatMoney(acc.balance, acc.currency)})
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          <div className="dash-mid-row" style={{ gap: 12 }}>
            <div className="field">
              <label htmlFor="edit-rec-next-date">Next Payment Date</label>
              <input
                id="edit-rec-next-date"
                type="date"
                required
                value={nextPaymentDate}
                onChange={(e) => setNextPaymentDate(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="edit-rec-end-date">End Date (optional)</label>
              <input
                id="edit-rec-end-date"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
            <button type="button" className="btn" style={{ flex: 1 }} disabled={busy} onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-forest" style={{ flex: 1 }} disabled={busy}>
              {busy ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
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
  const [subtitle, setSubtitle] = useState('');
  const [amount, setAmount] = useState('');
  const [frequency, setFrequency] = useState<'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY'>('MONTHLY');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState('');
  const [category, setCategory] = useState('Services');
  const [sourceAccountId, setSourceAccountId] = useState(accounts[0]?.id ?? '');
  const [overdraftProtection, setOverdraftProtection] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!sourceAccountId && accounts[0]?.id) {
      setSourceAccountId(accounts[0].id);
    }
  }, [accounts, sourceAccountId]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !busy) onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  const selectedAccount = accounts.find((a) => a.id === sourceAccountId) ?? accounts[0];

  async function handleConfirm() {
    if (!sourceAccountId) {
      setError('Please select a source account.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await api.createRecurringPayment(token, {
        sourceAccountId,
        merchantName: merchantName.trim(),
        subtitle: subtitle.trim() || undefined,
        amount: Number(amount),
        frequency,
        category,
        startDate,
        endDate: endDate || undefined,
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
    <div
      className="backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Add Recurring Payment"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {step > 1 && (
              <button
                type="button"
                className="icon-btn"
                aria-label="Go to previous step"
                disabled={busy}
                onClick={() => setStep((s) => (s - 1) as 1 | 2 | 3)}
              >
                <ArrowLeft size={16} />
              </button>
            )}
            <div>
              <h2>Add Recurring Payment</h2>
              <span style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>Step {step} of 3</span>
            </div>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close modal"
            disabled={busy}
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        <div className="step-indicator">
          <div className={`step-pill ${step >= 1 ? 'active' : ''}`} />
          <div className={`step-pill ${step >= 2 ? 'active' : ''}`} />
          <div className={`step-pill ${step >= 3 ? 'active' : ''}`} />
        </div>

        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}

        {step === 1 && (
          <div>
            <div className="field">
              <label htmlFor="add-rec-merchant">Merchant or Payment Name</label>
              <input
                id="add-rec-merchant"
                required
                placeholder="e.g. Amazon Prime, House Rent"
                value={merchantName}
                onChange={(e) => setMerchantName(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="add-rec-subtitle">Plan or Memo (optional)</label>
              <input
                id="add-rec-subtitle"
                placeholder="e.g. Family Plan, Apartment 4B"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
              />
            </div>
            <div className="dash-mid-row" style={{ gap: 12 }}>
              <div className="field">
                <label htmlFor="add-rec-amount">Amount</label>
                <input
                  id="add-rec-amount"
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
                <label htmlFor="add-rec-freq">Frequency</label>
                <select
                  id="add-rec-freq"
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value as typeof frequency)}
                >
                  <option value="WEEKLY">Weekly</option>
                  <option value="MONTHLY">Monthly</option>
                  <option value="QUARTERLY">Quarterly</option>
                  <option value="YEARLY">Yearly</option>
                </select>
              </div>
            </div>
            <div className="dash-mid-row" style={{ gap: 12 }}>
              <div className="field">
                <label htmlFor="add-rec-start">Start Date</label>
                <input
                  id="add-rec-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="add-rec-end">End Date (optional)</label>
                <input
                  id="add-rec-end"
                  type="date"
                  value={endDate}
                  min={startDate || undefined}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
            </div>
            <div className="field">
              <label htmlFor="add-rec-cat">Category</label>
              <select
                id="add-rec-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              className="btn btn-forest"
              style={{ width: '100%', minHeight: 44 }}
              disabled={merchantName.trim().length < 2 || Number(amount) <= 0 || !startDate}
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
              {accounts.length === 0 ? (
                <div className="alert alert-error" role="alert" style={{ marginBottom: 0 }}>
                  No accounts available. Create an account first to schedule recurring payments.
                </div>
              ) : (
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
              )}
            </div>

            <div className="rule-row" style={{ marginBottom: 18 }}>
              <div>
                <strong style={{ display: 'block', fontSize: '0.86rem' }}>Enable Overdraft Protection</strong>
                <span style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>Notify before scheduled debit</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={overdraftProtection}
                aria-label="Enable Overdraft Protection"
                className={`toggle-switch ${overdraftProtection ? 'on' : ''}`}
                onClick={() => setOverdraftProtection(!overdraftProtection)}
              />
            </div>

            <button
              type="button"
              className="btn btn-forest"
              style={{ width: '100%', minHeight: 44 }}
              disabled={accounts.length === 0 || !sourceAccountId}
              onClick={() => setStep(3)}
            >
              Next: Review &amp; Confirm <ArrowRight size={16} />
            </button>
          </div>
        )}

        {step === 3 && selectedAccount && (
          <div>
            <div
              style={{
                padding: 16,
                borderRadius: 14,
                background: '#f8fafc',
                border: '1px solid var(--border)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
                fontSize: '0.88rem',
                marginBottom: 20,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>Payment For</span>
                <strong>{merchantName}</strong>
              </div>
              {subtitle.trim() && (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--muted)' }}>Plan / Memo</span>
                  <strong>{subtitle.trim()}</strong>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>Amount</span>
                <strong className="tabular">
                  {formatMoney(Number(amount), selectedAccount.currency)} ({FREQUENCY_LABELS[frequency]})
                </strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>Category</span>
                <strong>{category}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>Start Date</span>
                <strong className="tabular">{startDate}</strong>
              </div>
              {endDate && (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--muted)' }}>End Date</span>
                  <strong className="tabular">{endDate}</strong>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>From</span>
                <strong>{selectedAccount.name}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>Overdraft Protection</span>
                <strong>{overdraftProtection ? 'Enabled' : 'Disabled'}</strong>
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
