import React, { useEffect, useState } from 'react';
import { ChevronDown, Download, Filter, Search, X } from 'lucide-react';
import { api, formatDateShort, formatDateTime, formatMoney } from '../../lib/api';
import type { Account, Transaction, TransactionPage } from '../../lib/types';
import { categoryPillClass } from '../dashboard/DashboardPage';

interface Props {
  token: string;
  account: Account;
  externalSearch: string;
  refreshTick: number;
  selectedTransaction: Transaction | null;
  onSelectTransaction: (tx: Transaction | null) => void;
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
}: Props) {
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

  useEffect(() => {
    setSearch(externalSearch);
    setPage(0);
  }, [externalSearch]);

  useEffect(() => {
    let active = true;
    setLoading(true);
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
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, account.id, search, types, categories, statuses, minAmount, maxAmount, fromDate, toDate, sortBy, sortDir, page, refreshTick]);

  function toggleItem(list: string[], value: string, setter: (v: string[]) => void) {
    setPage(0);
    setter(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  }

  const total = data?.totalCount ?? 0;
  const startIdx = total === 0 ? 0 : page * 8 + 1;
  const endIdx = Math.min(total, (page + 1) * 8);

  const hasFilters = Boolean(
    search || types.length || categories.length || statuses.length || minAmount || maxAmount || fromDate || toDate
  );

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

        <button
          className="btn"
          onClick={() =>
            api.downloadTransactionsCsv(token, account.id, {
              search: search.trim() || undefined,
              types: types.length ? types : undefined,
              categories: categories.length ? categories : undefined,
              statuses: statuses.length ? statuses : undefined,
              minAmount: minAmount ? Number(minAmount) : undefined,
              maxAmount: maxAmount ? Number(maxAmount) : undefined,
            })
          }
        >
          <Download size={15} /> Export CSV
        </button>
      </div>

      {/* Unified Filter Bar */}
      <div className="card filter-bar">
        <div className="search-box" style={{ width: 230 }}>
          <Search size={15} />
          <input
            placeholder="Search name, ref, note"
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

        {/* Multi-select Type */}
        <div className="dropdown-wrap">
          <button
            type="button"
            className="btn"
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
            onClick={() => {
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
            }}
          >
            Clear filters
          </button>
        )}
      </div>

      {/* Transactions Table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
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
            {loading && !data && (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: 28, color: 'var(--muted)' }}>
                  Loading transactions...
                </td>
              </tr>
            )}
            {data && data.items.length === 0 && (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: 32, color: 'var(--muted)' }}>
                  No transactions match the selected filters.
                </td>
              </tr>
            )}
            {data?.items.map((tx) => (
              <tr key={tx.id} onClick={() => onSelectTransaction(tx)}>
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
          <span>
            Showing {startIdx} to {endIdx} of {total} transactions
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              className="btn"
              style={{ minHeight: 34, padding: '0 14px', fontSize: '0.82rem' }}
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              Previous
            </button>
            <button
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
              <button className="icon-btn" onClick={() => onSelectTransaction(null)} aria-label="Close">
                <X size={16} />
              </button>
            </div>

            <div style={{ textAlign: 'center', padding: '16px 0 20px', borderBottom: '1px solid var(--border)' }}>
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
              <div className="alert alert-error" style={{ marginBottom: 0 }}>
                <strong>Failure Reason:</strong> {selectedTransaction.failureReason}
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, fontSize: '0.9rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>Counterparty</span>
                <strong>{selectedTransaction.counterpartyName}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>Reference</span>
                <strong className="tabular">#{selectedTransaction.referenceCode}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>Type</span>
                <strong>{selectedTransaction.type}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>Category</span>
                <span className={categoryPillClass(selectedTransaction.category)}>
                  {selectedTransaction.category}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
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
          </aside>
        </div>
      )}
    </div>
  );
}
