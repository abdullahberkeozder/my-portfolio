import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  Download,
  Filter,
  Receipt,
  Repeat,
  Search,
  X,
} from 'lucide-react';
import { useToast } from '../../components/Toast';
import { api, ApiError, formatDateShort, formatDateTime, formatMoney } from '../../lib/api';
import type { Account, Transaction, TransactionPage } from '../../lib/types';
import { categoryPillClass } from '../dashboard/DashboardPage';

interface Props {
  token: string;
  account: Account;
  externalSearch: string;
  refreshTick: number;
  selectedTransaction: Transaction | null;
  onSelectTransaction: (tx: Transaction | null) => void;
  recurringMonthlyTotalUsd?: number;
  recurringActiveCount?: number;
  onManageRecurring?: () => void;
}

const ALL_TYPES = ['DEPOSIT', 'WITHDRAWAL', 'TRANSFER'];
const ALL_CATEGORIES = ['Shopping', 'Services', 'Food', 'Entertainment', 'Income', 'Transfer', 'Other'];
const ALL_STATUSES = ['SUCCEEDED', 'PENDING', 'FAILED'];

export default function TransactionsPage({
  token,
  account,
  externalSearch,
  refreshTick,
  selectedTransaction,
  onSelectTransaction,
  recurringMonthlyTotalUsd,
  recurringActiveCount,
  onManageRecurring,
}: Props) {
  const toast = useToast();
  const [search, setSearch] = useState(externalSearch);
  const [types, setTypes] = useState<string[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [statuses, setStatuses] = useState<string[]>([]);
  const [minAmount, setMinAmount] = useState('');
  const [maxAmount, setMaxAmount] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sortBy, setSortBy] = useState<'date' | 'amount'>('date');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [page, setPage] = useState(0);
  const [openMenu, setOpenMenu] = useState<'type' | 'cat' | 'status' | null>(null);
  const [data, setData] = useState<TransactionPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [retryTick, setRetryTick] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const [copiedReceipt, setCopiedReceipt] = useState(false);

  const menusRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSearch(externalSearch);
    setPage(0);
  }, [externalSearch]);

  useEffect(() => {
    setCopiedRef(false);
    setCopiedReceipt(false);
  }, [selectedTransaction?.id]);

  // Outside-click dismissal for filter dropdown menus
  useEffect(() => {
    if (!openMenu) return;
    function handlePointerDown(e: MouseEvent) {
      if (menusRef.current && !menusRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    }
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [openMenu]);

  // Escape key dismissal for open filter menu or 488px detail drawer
  useEffect(() => {
    if (!openMenu && !selectedTransaction) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (openMenu) {
          setOpenMenu(null);
        } else if (selectedTransaction) {
          onSelectTransaction(null);
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [openMenu, selectedTransaction, onSelectTransaction]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    api
      .listTransactions(token, account.id, {
        search: search.trim() || undefined,
        types: types.length ? types : undefined,
        categories: categories.length ? categories : undefined,
        statuses: statuses.length ? statuses : undefined,
        minAmount: minAmount ? Number(minAmount) : undefined,
        maxAmount: maxAmount ? Number(maxAmount) : undefined,
        from: fromDate ? new Date(fromDate + 'T00:00:00Z').toISOString() : undefined,
        to: toDate ? new Date(toDate + 'T23:59:59Z').toISOString() : undefined,
        sortBy,
        sortDir,
        page,
        size: 8,
      })
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (!active) return;
        const msg = err instanceof ApiError ? err.message : 'Could not load transactions.';
        setLoadError(msg);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    token,
    account.id,
    search,
    types,
    categories,
    statuses,
    minAmount,
    maxAmount,
    fromDate,
    toDate,
    sortBy,
    sortDir,
    page,
    refreshTick,
    retryTick,
  ]);

  function toggleItem(list: string[], value: string, setter: (v: string[]) => void) {
    setPage(0);
    setter(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  }

  function clearAllFilters() {
    setSearch('');
    setTypes([]);
    setCategories([]);
    setStatuses([]);
    setMinAmount('');
    setMaxAmount('');
    setFromDate('');
    setToDate('');
    setPage(0);
    setOpenMenu(null);
  }

  async function handleExportCsv() {
    setExporting(true);
    try {
      await api.downloadTransactionsCsv(token, account.id, {
        search: search.trim() || undefined,
        types: types.length ? types : undefined,
        categories: categories.length ? categories : undefined,
        statuses: statuses.length ? statuses : undefined,
        minAmount: minAmount ? Number(minAmount) : undefined,
        maxAmount: maxAmount ? Number(maxAmount) : undefined,
      });
      toast.success('Transactions exported to CSV.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not export CSV.');
    } finally {
      setExporting(false);
    }
  }

  async function handleCopyReference(tx: Transaction) {
    const refText = `#${tx.referenceCode}`;
    try {
      await navigator.clipboard.writeText(refText);
      setCopiedRef(true);
      toast.success(`Copied ${refText} to clipboard.`);
      window.setTimeout(() => setCopiedRef(false), 2000);
    } catch {
      toast.error('Unable to copy reference to clipboard.');
    }
  }

  async function handleCopyReceipt(tx: Transaction) {
    const sign = tx.direction === 'IN' ? '+' : '-';
    const statusLabel = tx.status === 'SUCCEEDED' ? 'Completed' : tx.status;
    const lines = [
      'FinFlow Transaction Receipt',
      `Counterparty: ${tx.counterpartyName}`,
      `Amount: ${sign}${formatMoney(tx.amount, tx.currency)} (${tx.direction === 'IN' ? 'Incoming' : 'Outgoing'})`,
      `Status: ${statusLabel}`,
      `Reference: #${tx.referenceCode}`,
      `Type: ${tx.type}`,
      `Category: ${tx.category}`,
      `Date: ${formatDateTime(tx.createdAt)}`,
      ...(tx.description ? [`Note: ${tx.description}`] : []),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedReceipt(true);
      toast.success('Receipt copied to clipboard.');
      window.setTimeout(() => setCopiedReceipt(false), 2000);
    } catch {
      toast.error('Unable to copy receipt to clipboard.');
    }
  }

  const total = data?.totalCount ?? 0;
  const startIdx = total === 0 ? 0 : page * 8 + 1;
  const endIdx = Math.min(total, (page + 1) * 8);

  const hasFilters = Boolean(
    search.trim() ||
      types.length ||
      categories.length ||
      statuses.length ||
      minAmount ||
      maxAmount ||
      fromDate ||
      toDate
  );

  const activeChips: Array<{ key: string; label: string; onRemove: () => void }> = [];
  if (search.trim()) {
    activeChips.push({
      key: 'search',
      label: `Search: "${search.trim()}"`,
      onRemove: () => {
        setSearch('');
        setPage(0);
      },
    });
  }
  if (fromDate) {
    activeChips.push({
      key: 'fromDate',
      label: `From: ${fromDate}`,
      onRemove: () => {
        setFromDate('');
        setPage(0);
      },
    });
  }
  if (toDate) {
    activeChips.push({
      key: 'toDate',
      label: `To: ${toDate}`,
      onRemove: () => {
        setToDate('');
        setPage(0);
      },
    });
  }
  if (minAmount) {
    activeChips.push({
      key: 'minAmount',
      label: `Min: ${formatMoney(Number(minAmount), account.currency)}`,
      onRemove: () => {
        setMinAmount('');
        setPage(0);
      },
    });
  }
  if (maxAmount) {
    activeChips.push({
      key: 'maxAmount',
      label: `Max: ${formatMoney(Number(maxAmount), account.currency)}`,
      onRemove: () => {
        setMaxAmount('');
        setPage(0);
      },
    });
  }
  types.forEach((t) =>
    activeChips.push({
      key: `type-${t}`,
      label: `Type: ${t}`,
      onRemove: () => toggleItem(types, t, setTypes),
    })
  );
  categories.forEach((c) =>
    activeChips.push({
      key: `cat-${c}`,
      label: `Category: ${c}`,
      onRemove: () => toggleItem(categories, c, setCategories),
    })
  );
  statuses.forEach((s) =>
    activeChips.push({
      key: `status-${s}`,
      label: `Status: ${s === 'SUCCEEDED' ? 'Completed' : s}`,
      onRemove: () => toggleItem(statuses, s, setStatuses),
    })
  );

  const activePlans = recurringActiveCount ?? 0;
  const monthlyTotal = recurringMonthlyTotalUsd ?? 0;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Transactions</h1>
          <p className="page-subtitle">
            Total spending in view:{' '}
            <strong className="tabular" style={{ color: 'var(--ink)' }}>
              {formatMoney(data?.periodSpending ?? 0, account.currency)}
            </strong>
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button
            type="button"
            className="btn"
            onClick={() => onManageRecurring?.()}
          >
            <Repeat size={15} /> Manage Recurring
          </button>
          <button
            type="button"
            className="btn"
            disabled={exporting}
            onClick={handleExportCsv}
          >
            <Download size={15} /> {exporting ? 'Exporting...' : 'Export CSV'}
          </button>
        </div>
      </div>

      {/* Manage your subscriptions summary banner */}
      <div
        className="card"
        style={{
          marginBottom: 16,
          padding: '16px 20px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 14,
          background:
            'linear-gradient(120deg, rgba(15, 76, 58, 0.06) 0%, rgba(232, 255, 89, 0.16) 100%), var(--surface)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: 12,
              background: 'var(--forest-800)',
              color: 'var(--lime)',
              display: 'grid',
              placeItems: 'center',
              flexShrink: 0,
            }}
          >
            <Repeat size={18} />
          </div>
          <div>
            <strong style={{ display: 'block', fontSize: '0.96rem' }}>Manage your subscriptions</strong>
            <span style={{ fontSize: '0.84rem', color: 'var(--muted)' }}>
              <strong className="tabular" style={{ color: 'var(--ink)' }}>
                {activePlans}
              </strong>{' '}
              active {activePlans === 1 ? 'plan' : 'plans'} ·{' '}
              <strong className="tabular" style={{ color: 'var(--forest-800)' }}>
                {formatMoney(monthlyTotal, 'USD')}
              </strong>
              /month estimated recurring spend
            </span>
          </div>
        </div>
        <button
          type="button"
          className="btn btn-forest"
          style={{ minHeight: 36, padding: '0 16px', fontSize: '0.83rem' }}
          onClick={() => onManageRecurring?.()}
        >
          View All <ArrowRight size={14} />
        </button>
      </div>

      {/* Unified Filter Bar */}
      <div className="card filter-bar">
        <div className="search-box" style={{ width: 230 }}>
          <Search size={15} className="search-lead" aria-hidden="true" />
          <input
            aria-label="Search transactions"
            placeholder="Search name, ref, note"
            style={{ paddingRight: 14 }}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
          />
        </div>

        <input
          type="date"
          aria-label="From date"
          className="filter-input"
          value={fromDate}
          onChange={(e) => {
            setFromDate(e.target.value);
            setPage(0);
          }}
        />
        <input
          type="date"
          aria-label="To date"
          className="filter-input"
          value={toDate}
          onChange={(e) => {
            setToDate(e.target.value);
            setPage(0);
          }}
        />

        <input
          type="number"
          min="0"
          step="0.01"
          aria-label="Minimum amount"
          placeholder={`Min (${account.currency})`}
          className="filter-input"
          style={{ width: 112 }}
          value={minAmount}
          onChange={(e) => {
            setMinAmount(e.target.value);
            setPage(0);
          }}
        />
        <input
          type="number"
          min="0"
          step="0.01"
          aria-label="Maximum amount"
          placeholder={`Max (${account.currency})`}
          className="filter-input"
          style={{ width: 112 }}
          value={maxAmount}
          onChange={(e) => {
            setMaxAmount(e.target.value);
            setPage(0);
          }}
        />

        <div
          ref={menusRef}
          style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}
        >
          {/* Multi-select Type */}
          <div className="dropdown-wrap">
            <button
              type="button"
              className="btn"
              aria-expanded={openMenu === 'type'}
              style={{ minHeight: 38, padding: '0 14px', fontSize: '0.84rem' }}
              onClick={() => setOpenMenu(openMenu === 'type' ? null : 'type')}
            >
              {types.length ? `Type (${types.length})` : 'All Types'}
              <ChevronDown size={14} />
            </button>
            {openMenu === 'type' && (
              <div className="dropdown-menu">
                {ALL_TYPES.map((t) => (
                  <label className="dropdown-check" key={t}>
                    <input
                      type="checkbox"
                      checked={types.includes(t)}
                      onChange={() => toggleItem(types, t, setTypes)}
                    />
                    {t}
                  </label>
                ))}
              </div>
            )}
          </div>

          {/* Multi-select Categories */}
          <div className="dropdown-wrap">
            <button
              type="button"
              className="btn"
              aria-expanded={openMenu === 'cat'}
              style={{ minHeight: 38, padding: '0 14px', fontSize: '0.84rem' }}
              onClick={() => setOpenMenu(openMenu === 'cat' ? null : 'cat')}
            >
              {categories.length ? `Categories (${categories.length})` : 'All Categories'}
              <ChevronDown size={14} />
            </button>
            {openMenu === 'cat' && (
              <div className="dropdown-menu">
                {ALL_CATEGORIES.map((c) => (
                  <label className="dropdown-check" key={c}>
                    <input
                      type="checkbox"
                      checked={categories.includes(c)}
                      onChange={() => toggleItem(categories, c, setCategories)}
                    />
                    {c}
                  </label>
                ))}
              </div>
            )}
          </div>

          {/* Multi-select Status */}
          <div className="dropdown-wrap">
            <button
              type="button"
              className="btn"
              aria-expanded={openMenu === 'status'}
              style={{ minHeight: 38, padding: '0 14px', fontSize: '0.84rem' }}
              onClick={() => setOpenMenu(openMenu === 'status' ? null : 'status')}
            >
              <Filter size={13} />
              {statuses.length ? `Status (${statuses.length})` : 'Status'}
              <ChevronDown size={14} />
            </button>
            {openMenu === 'status' && (
              <div className="dropdown-menu">
                {ALL_STATUSES.map((s) => (
                  <label className="dropdown-check" key={s}>
                    <input
                      type="checkbox"
                      checked={statuses.includes(s)}
                      onChange={() => toggleItem(statuses, s, setStatuses)}
                    />
                    {s === 'SUCCEEDED' ? 'Completed' : s}
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>

        <select
          aria-label="Sort transactions"
          className="filter-input"
          value={`${sortBy}:${sortDir}`}
          onChange={(e) => {
            const [sb, sd] = e.target.value.split(':') as ['date' | 'amount', 'asc' | 'desc'];
            setSortBy(sb);
            setSortDir(sd);
            setPage(0);
          }}
        >
          <option value="date:desc">Newest first</option>
          <option value="date:asc">Oldest first</option>
          <option value="amount:desc">Highest amount</option>
          <option value="amount:asc">Lowest amount</option>
        </select>

        {hasFilters && (
          <button
            type="button"
            style={{ border: 0, background: 'none', color: 'var(--forest-800)', fontWeight: 600, fontSize: '0.82rem' }}
            onClick={clearAllFilters}
          >
            Clear filters
          </button>
        )}
      </div>

      {/* Removable Active Filter Chips */}
      {activeChips.length > 0 && (
        <div className="filter-chips" aria-label="Active filters">
          {activeChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              className="filter-chip"
              aria-label={`Remove ${chip.label} filter`}
              onClick={chip.onRemove}
            >
              <span>{chip.label}</span>
              <X size={12} aria-hidden="true" />
            </button>
          ))}
        </div>
      )}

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

      {/* Transactions Table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-scroll">
          <table className="tx-table">
            <thead>
              <tr>
                <th>Transaction</th>
                <th>Type</th>
                <th>Date</th>
                <th>Category</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {loading &&
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={`skeleton-${idx}`} style={{ cursor: 'default' }}>
                    <td>
                      <div className="tx-counterparty">
                        <div className="skeleton" style={{ width: 38, height: 38, borderRadius: '50%' }} />
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <div className="skeleton" style={{ width: 130, height: 13 }} />
                          <div className="skeleton" style={{ width: 92, height: 10 }} />
                        </div>
                      </div>
                    </td>
                    <td><div className="skeleton" style={{ width: 64, height: 13 }} /></td>
                    <td><div className="skeleton" style={{ width: 82, height: 13 }} /></td>
                    <td><div className="skeleton" style={{ width: 78, height: 22, borderRadius: 999 }} /></td>
                    <td><div className="skeleton" style={{ width: 76, height: 13 }} /></td>
                    <td style={{ textAlign: 'right' }}>
                      <div className="skeleton" style={{ width: 86, height: 14, marginLeft: 'auto' }} />
                    </td>
                  </tr>
                ))}

              {!loading && data && data.items.length === 0 && (
                <tr style={{ cursor: 'default' }}>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 32, color: 'var(--muted)' }}>
                    No transactions match the selected filters.
                  </td>
                </tr>
              )}

              {!loading &&
                data?.items.map((tx) => (
                  <tr
                    key={tx.id}
                    tabIndex={0}
                    aria-label={`View details for ${tx.counterpartyName}`}
                    onClick={() => onSelectTransaction(tx)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectTransaction(tx);
                      }
                    }}
                  >
                    <td>
                      <div className="tx-counterparty">
                        <div
                          className="tx-icon"
                          style={{
                            background: tx.status === 'FAILED' ? '#fee2e2' : tx.direction === 'IN' ? '#dcfce7' : '#f1f5f9',
                            color: tx.status === 'FAILED' ? '#dc2626' : tx.direction === 'IN' ? '#15803d' : '#334155',
                          }}
                        >
                          {tx.counterpartyName.slice(0, 1).toUpperCase()}
                        </div>
                        <div>
                          <strong>{tx.counterpartyName}</strong>
                          <span className="tx-sub">{tx.description || tx.referenceCode}</span>
                        </div>
                      </div>
                    </td>
                    <td style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--ink-secondary)' }}>{tx.type}</td>
                    <td style={{ color: 'var(--muted)' }}>{formatDateShort(tx.createdAt)}</td>
                    <td>
                      <span className={categoryPillClass(tx.category)}>{tx.category}</span>
                    </td>
                    <td>
                      <span className={`status-dot ${tx.status}`}>
                        {tx.status === 'SUCCEEDED' ? 'Completed' : tx.status}
                      </span>
                    </td>
                    <td
                      style={{ textAlign: 'right' }}
                      className={`tabular ${tx.direction === 'IN' ? 'amount-in' : 'amount-out'}`}
                    >
                      {tx.direction === 'IN' ? '+' : '-'}
                      {formatMoney(tx.amount, tx.currency)}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '14px 20px',
            borderTop: '1px solid var(--border)',
            fontSize: '0.84rem',
            color: 'var(--muted)',
          }}
        >
          <span className="tabular">
            Showing {startIdx} to {endIdx} of {total} transactions
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn"
              style={{ minHeight: 34, padding: '0 14px', fontSize: '0.82rem' }}
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              Previous
            </button>
            <button
              type="button"
              className="btn"
              style={{ minHeight: 34, padding: '0 14px', fontSize: '0.82rem' }}
              disabled={endIdx >= total}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* 488px Slide-Over Transaction Details Drawer */}
      {selectedTransaction && (
        <div
          className="drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Transaction Details"
          onClick={() => onSelectTransaction(null)}
        >
          <aside className="drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Transaction Details</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => onSelectTransaction(null)}
                aria-label="Close transaction details"
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ textAlign: 'center', padding: '16px 0 20px', borderBottom: '1px solid var(--border)' }}>
              <div style={{ marginBottom: 10 }}>
                <span
                  className="pill"
                  style={{
                    background: selectedTransaction.direction === 'IN' ? 'var(--positive-bg)' : '#f1f5f9',
                    color: selectedTransaction.direction === 'IN' ? 'var(--positive)' : 'var(--ink-secondary)',
                  }}
                >
                  {selectedTransaction.direction === 'IN' ? (
                    <>
                      <ArrowDownLeft size={13} aria-hidden="true" /> Incoming
                    </>
                  ) : (
                    <>
                      <ArrowUpRight size={13} aria-hidden="true" /> Outgoing
                    </>
                  )}
                </span>
              </div>
              <div
                className={`tabular ${selectedTransaction.direction === 'IN' ? 'amount-in' : 'amount-out'}`}
                style={{ fontSize: '2rem', fontWeight: 800 }}
              >
                {selectedTransaction.direction === 'IN' ? '+' : '-'}
                {formatMoney(selectedTransaction.amount, selectedTransaction.currency)}
              </div>
              <div style={{ marginTop: 8 }}>
                <span className={`status-dot ${selectedTransaction.status}`}>
                  {selectedTransaction.status === 'SUCCEEDED' ? 'Completed' : selectedTransaction.status}
                </span>
              </div>
            </div>

            {selectedTransaction.failureReason && (
              <div className="alert alert-error" role="alert" style={{ marginBottom: 0 }}>
                <strong>Failure Reason:</strong> {selectedTransaction.failureReason}
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, fontSize: '0.9rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: 'var(--muted)' }}>Counterparty</span>
                <strong>{selectedTransaction.counterpartyName}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <span style={{ color: 'var(--muted)' }}>Reference</span>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <strong className="tabular">#{selectedTransaction.referenceCode}</strong>
                  <button
                    type="button"
                    className="btn"
                    style={{ minHeight: 28, padding: '0 10px', fontSize: '0.75rem' }}
                    aria-label={`Copy reference #${selectedTransaction.referenceCode}`}
                    onClick={() => handleCopyReference(selectedTransaction)}
                  >
                    {copiedRef ? <Check size={12} /> : <Copy size={12} />}
                    {copiedRef ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: 'var(--muted)' }}>Type</span>
                <strong>{selectedTransaction.type}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: 'var(--muted)' }}>Category</span>
                <span className={categoryPillClass(selectedTransaction.category)}>
                  {selectedTransaction.category}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: 'var(--muted)' }}>Date &amp; Time</span>
                <strong>{formatDateTime(selectedTransaction.createdAt)}</strong>
              </div>
              {selectedTransaction.description && (
                <div style={{ padding: 14, borderRadius: 12, background: '#f8fafc', border: '1px solid var(--border)' }}>
                  <div style={{ fontSize: '0.76rem', color: 'var(--muted)', marginBottom: 4 }}>Note</div>
                  <div>{selectedTransaction.description}</div>
                </div>
              )}
            </div>

            <div style={{ marginTop: 'auto', paddingTop: 12, borderTop: '1px solid var(--border)', display: 'flex', gap: 10 }}>
              <button
                type="button"
                className="btn btn-forest"
                style={{ flex: 1 }}
                onClick={() => handleCopyReceipt(selectedTransaction)}
              >
                {copiedReceipt ? <Check size={15} /> : <Receipt size={15} />}
                {copiedReceipt ? 'Receipt Copied' : 'Copy Receipt'}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => onSelectTransaction(null)}
              >
                Close
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
