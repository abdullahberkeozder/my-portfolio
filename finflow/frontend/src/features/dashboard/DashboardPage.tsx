import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  Copy,
  Lock,
  Plus,
  Snowflake,
  Target,
  TrendingUp,
  Unlock,
  Wallet,
  Wifi,
} from 'lucide-react';
import { useToast } from '../../components/Toast';
import { formatDateShort, formatMoney } from '../../lib/api';
import type { Account, AccountReport, AuthUser, RecurringPayment, SavingsGoal, Transaction } from '../../lib/types';

interface Props {
  user: AuthUser;
  accounts: Account[];
  activeAccount: Account | null;
  onSelectAccount: (id: string) => void;
  recentTransactions: Transaction[];
  report: AccountReport | null;
  featuredGoal: SavingsGoal | null;
  upcomingPayments: RecurringPayment[];
  onOpenTransfer: () => void;
  onOpenCashAction: (mode: 'deposit' | 'withdraw') => void;
  onOpenNewAccount: () => void;
  onViewAllTransactions: () => void;
  onViewSavings: (goalId?: string) => void;
  onViewRecurring: () => void;
  onInspectTransaction: (tx: Transaction) => void;
  loading?: boolean;
  lastUpdated?: Date | null;
  onToggleAccountStatus?: (account: Account) => Promise<void> | void;
}

export function categoryPillClass(category: string): string {
  const key = category.toLowerCase();
  if (key.includes('service')) return 'pill pill-services';
  if (key.includes('shop')) return 'pill pill-shopping';
  if (key.includes('food')) return 'pill pill-food';
  if (key.includes('entertain')) return 'pill pill-entertainment';
  if (key.includes('income')) return 'pill pill-income';
  if (key.includes('transfer')) return 'pill pill-transfer';
  return 'pill pill-other';
}

function handleActivateKey(e: React.KeyboardEvent, action: () => void) {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    action();
  }
}

export default function DashboardPage({
  user,
  accounts,
  activeAccount,
  onSelectAccount,
  recentTransactions,
  report,
  featuredGoal,
  upcomingPayments,
  onOpenTransfer,
  onOpenCashAction,
  onOpenNewAccount,
  onViewAllTransactions,
  onViewSavings,
  onViewRecurring,
  onInspectTransaction,
  loading = false,
  lastUpdated = null,
  onToggleAccountStatus,
}: Props) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const [togglingStatus, setTogglingStatus] = useState(false);
  const [activeBarDate, setActiveBarDate] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  if (loading && !activeAccount) {
    return (
      <div aria-busy="true" aria-label="Loading dashboard">
        <div className="page-header">
          <div>
            <div className="skeleton" style={{ width: 220, height: 28, marginBottom: 8 }} />
            <div className="skeleton" style={{ width: 290, height: 16 }} />
          </div>
          <div className="skeleton" style={{ width: 160, height: 18 }} />
        </div>
        <div className="dash-grid">
          <div className="dash-left">
            <div className="card balance-hero">
              <div style={{ flex: 1 }}>
                <div className="skeleton" style={{ width: 140, height: 16, marginBottom: 12 }} />
                <div className="skeleton" style={{ width: 220, height: 38, marginBottom: 10 }} />
                <div className="skeleton" style={{ width: 180, height: 16 }} />
              </div>
              <div className="skeleton" style={{ width: 140, height: 46, borderRadius: 999 }} />
            </div>
            <div className="dash-mid-row">
              <div className="card">
                <div className="skeleton" style={{ width: '60%', height: 20, marginBottom: 16 }} />
                <div className="skeleton" style={{ width: '100%', height: 52, marginBottom: 8 }} />
                <div className="skeleton" style={{ width: '100%', height: 52 }} />
              </div>
              <div className="card">
                <div className="skeleton" style={{ width: '50%', height: 20, marginBottom: 10 }} />
                <div className="skeleton" style={{ width: '40%', height: 28, marginBottom: 18 }} />
                <div className="skeleton" style={{ width: '100%', height: 110 }} />
              </div>
            </div>
            <div className="card">
              <div className="skeleton" style={{ width: 180, height: 22, marginBottom: 16 }} />
              <div className="skeleton" style={{ width: '100%', height: 46, marginBottom: 10 }} />
              <div className="skeleton" style={{ width: '100%', height: 46, marginBottom: 10 }} />
              <div className="skeleton" style={{ width: '100%', height: 46 }} />
            </div>
          </div>
          <div className="dash-right">
            <div className="skeleton" style={{ width: '100%', height: 196, borderRadius: 18 }} />
            <div className="card">
              <div className="skeleton" style={{ width: 120, height: 20, marginBottom: 14 }} />
              <div className="skeleton" style={{ width: '100%', height: 48, marginBottom: 8 }} />
              <div className="skeleton" style={{ width: '100%', height: 48, marginBottom: 8 }} />
              <div className="skeleton" style={{ width: '100%', height: 48 }} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!activeAccount) {
    return (
      <div className="card">
        <h2>No active account yet</h2>
        <p className="page-subtitle">Open your first USD or TRY account to start transacting.</p>
        <button type="button" className="btn btn-forest" style={{ marginTop: 14 }} onClick={onOpenNewAccount}>
          <Plus size={16} /> Open Account
        </button>
      </div>
    );
  }

  const accountInactive = activeAccount.status !== 'ACTIVE';
  const isFrozen = activeAccount.status === 'FROZEN';

  const weeklyPoints = report?.weeklySpending ?? [];
  const weeklyTotal = report?.weeklySpendingTotal ?? 0;
  const maxSpend = Math.max(1, ...weeklyPoints.map((p) => p.amount));
  const avgSpend =
    weeklyPoints.length > 0
      ? weeklyPoints.reduce((sum, pt) => sum + pt.amount, 0) / weeklyPoints.length
      : 0;
  const avgBottomPct =
    avgSpend > 0 ? Math.min(92, Math.max(20, Math.round((avgSpend / maxSpend) * 78) + 18)) : 0;

  function copyAccountNumber() {
    if (!activeAccount) return;
    navigator.clipboard?.writeText(activeAccount.accountNumber).catch(() => {});
    setCopied(true);
    toast.success('Account number copied to clipboard');
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      copyTimerRef.current = null;
    }, 1800);
  }

  async function handleToggleStatus() {
    if (!activeAccount || !onToggleAccountStatus || activeAccount.status === 'CLOSED') return;
    setTogglingStatus(true);
    try {
      await onToggleAccountStatus(activeAccount);
    } finally {
      setTogglingStatus(false);
    }
  }

  function handleCardMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    e.currentTarget.style.setProperty('--mouse-x', `${x.toFixed(1)}%`);
    e.currentTarget.style.setProperty('--mouse-y', `${y.toFixed(1)}%`);
  }

  function handleCardMouseLeave(e: React.MouseEvent<HTMLDivElement>) {
    e.currentTarget.style.removeProperty('--mouse-x');
    e.currentTarget.style.removeProperty('--mouse-y');
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Dashboard Overview</h1>
          <p className="page-subtitle">
            Active ledger: <strong>{activeAccount.name}</strong> ({activeAccount.accountNumber})
          </p>
        </div>
        <span className="sync-badge">
          <span className="sync-dot" aria-hidden="true" />
          {lastUpdated
            ? `Last updated: ${lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
            : 'Live ledger synced'}
        </span>
      </div>

      <div className="dash-grid">
        <div className="dash-left">
          {/* Total Balance Hero Card */}
          <section className="card balance-hero">
            <div>
              <div className="balance-label">Total Balance ({activeAccount.currency})</div>
              <div className="balance-value tabular">
                {formatMoney(activeAccount.balance, activeAccount.currency)}
              </div>
              <div className="trend-positive">
                <TrendingUp size={15} />
                {report
                  ? `Net 30d flow: ${report.netFlow >= 0 ? '+' : ''}${formatMoney(report.netFlow, activeAccount.currency)}`
                  : 'Real-time PostgreSQL ledger'}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-forest"
              disabled={accountInactive}
              title={accountInactive ? 'Unfreeze account to send money' : undefined}
              style={{ minHeight: 46, padding: '0 22px' }}
              onClick={onOpenTransfer}
            >
              Send Money <ArrowRight size={16} />
            </button>
          </section>

          {/* Middle 2-Card Row: Multi-Currency Accounts + Weekly Spending */}
          <div className="dash-mid-row">
            <section className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div className="quick-icon" style={{ background: '#f1f5f9', color: 'var(--forest-800)' }}>
                    <Wallet size={18} />
                  </div>
                  <div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>Multi-Currency Wallets</div>
                    <strong className="tabular" style={{ fontSize: '1rem' }}>
                      {accounts.length} {accounts.length === 1 ? 'Account' : 'Accounts'}
                    </strong>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn"
                  style={{ minHeight: 32, padding: '0 12px', fontSize: '0.78rem' }}
                  onClick={onOpenNewAccount}
                >
                  <Plus size={14} /> Open
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {accounts.map((acc) => {
                  const selected = acc.id === activeAccount.id;
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => onSelectAccount(acc.id)}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '10px 12px',
                        borderRadius: 12,
                        border: selected ? '1.5px solid var(--forest-800)' : '1px solid var(--border)',
                        background: selected ? '#f0fdf4' : '#ffffff',
                        textAlign: 'left',
                      }}
                    >
                      <div>
                        <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.86rem' }}>
                          {acc.name}
                          {acc.status !== 'ACTIVE' && (
                            <span
                              style={{
                                fontSize: '0.66rem',
                                padding: '1px 6px',
                                borderRadius: 999,
                                background: 'var(--warning-bg)',
                                color: 'var(--warning)',
                                fontWeight: 700,
                              }}
                            >
                              {acc.status}
                            </span>
                          )}
                        </strong>
                        <span style={{ fontSize: '0.74rem', color: 'var(--muted)' }}>{acc.accountNumber}</span>
                      </div>
                      <strong className="tabular" style={{ fontSize: '0.9rem' }}>
                        {formatMoney(acc.balance, acc.currency)}
                      </strong>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <div style={{ fontSize: '0.84rem', color: 'var(--muted)' }}>Weekly Spending</div>
                  {report === null ? (
                    <div className="skeleton" style={{ width: 120, height: 28, marginTop: 6 }} />
                  ) : (
                    <div className="tabular" style={{ fontSize: '1.4rem', fontWeight: 800, marginTop: 4 }}>
                      {formatMoney(weeklyTotal, activeAccount.currency)}
                    </div>
                  )}
                </div>
                <span className="pill pill-other">This Week</span>
              </div>

              {report === null ? (
                <div className="weekly-bars" aria-label="Loading weekly spending chart">
                  {[42, 68, 35, 84, 54, 72, 46].map((h, idx) => (
                    <div className="bar-col" key={idx}>
                      <div className="skeleton" style={{ width: '100%', height: `${h}%`, borderRadius: '6px 6px 3px 3px' }} />
                      <div className="skeleton" style={{ width: 22, height: 10 }} />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="weekly-bars" aria-label="Weekly spending chart">
                  {avgSpend > 0 && (
                    <div
                      className="weekly-avg-line"
                      style={{ bottom: `${avgBottomPct}%` }}
                      title={`Daily avg: ${formatMoney(avgSpend, activeAccount.currency)}`}
                    />
                  )}
                  {weeklyPoints.map((pt) => {
                    const pct = Math.max(12, Math.round((pt.amount / maxSpend) * 100));
                    const sharePct = weeklyTotal > 0 ? Math.round((pt.amount / weeklyTotal) * 100) : 0;
                    const isActive = activeBarDate === pt.date;
                    return (
                      <div
                        className="bar-col"
                        key={pt.date}
                        tabIndex={0}
                        role="button"
                        data-active={isActive ? 'true' : undefined}
                        aria-label={`${pt.date}: ${formatMoney(pt.amount, activeAccount.currency)}, ${sharePct}% of weekly total`}
                        onMouseEnter={() => setActiveBarDate(pt.date)}
                        onMouseLeave={() => setActiveBarDate((prev) => (prev === pt.date ? null : prev))}
                        onFocus={() => setActiveBarDate(pt.date)}
                        onBlur={() => setActiveBarDate((prev) => (prev === pt.date ? null : prev))}
                        onClick={() => setActiveBarDate((prev) => (prev === pt.date ? null : pt.date))}
                        onKeyDown={(e) =>
                          handleActivateKey(e, () => setActiveBarDate((prev) => (prev === pt.date ? null : pt.date)))
                        }
                      >
                        {isActive && (
                          <div className="chart-tooltip" role="status">
                            <strong className="tabular">{formatMoney(pt.amount, activeAccount.currency)}</strong>
                            <span className="tabular">
                              {pt.date} • {sharePct}% of week
                            </span>
                          </div>
                        )}
                        <div
                          className={`bar-fill ${pt.peak ? 'peak' : ''}`}
                          style={{ height: `${pct}%` }}
                        />
                        <span className="bar-label">{pt.label}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Recent Transactions */}
          <section className="card" style={{ paddingBottom: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <h2 style={{ margin: 0, fontSize: '1.08rem' }}>Recent Transactions</h2>
              <button
                type="button"
                onClick={onViewAllTransactions}
                style={{ border: 0, background: 'none', color: 'var(--forest-800)', fontWeight: 600, fontSize: '0.86rem' }}
              >
                View All
              </button>
            </div>

            {recentTransactions.length === 0 ? (
              <p className="page-subtitle" style={{ padding: '16px 0' }}>
                No transactions on this account yet. Try depositing funds or sending a transfer.
              </p>
            ) : (
              <div className="table-scroll">
                <table className="tx-table">
                  <thead>
                    <tr>
                      <th>Recipient</th>
                      <th>Category</th>
                      <th>Date</th>
                      <th style={{ textAlign: 'right' }}>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentTransactions.slice(0, 5).map((tx) => (
                      <tr
                        key={tx.id}
                        tabIndex={0}
                        role="button"
                        aria-label={`Inspect transaction ${tx.counterpartyName}, ${formatMoney(tx.amount, tx.currency)}`}
                        onClick={() => onInspectTransaction(tx)}
                        onKeyDown={(e) => handleActivateKey(e, () => onInspectTransaction(tx))}
                      >
                        <td>
                          <div className="tx-counterparty">
                            <div
                              className="tx-icon"
                              style={{
                                background: tx.direction === 'IN' ? '#dcfce7' : '#f1f5f9',
                                color: tx.direction === 'IN' ? '#15803d' : '#334155',
                              }}
                            >
                              {tx.counterpartyName.slice(0, 1).toUpperCase()}
                            </div>
                            <div>
                              <strong>{tx.counterpartyName}</strong>
                              <span className="tx-sub">{tx.referenceCode}</span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className={categoryPillClass(tx.category)}>{tx.category}</span>
                        </td>
                        <td style={{ color: 'var(--muted)' }}>{formatDateShort(tx.createdAt)}</td>
                        <td style={{ textAlign: 'right' }} className={`tabular ${tx.direction === 'IN' ? 'amount-in' : 'amount-out'}`}>
                          {tx.direction === 'IN' ? '+' : '-'}
                          {formatMoney(tx.amount, tx.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Account Card + Quick Actions */}
        <div className="dash-right">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <h2 style={{ margin: 0, fontSize: '1.08rem' }}>My Account Card</h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {onToggleAccountStatus && activeAccount.status !== 'CLOSED' && (
                <button
                  type="button"
                  className="btn"
                  disabled={togglingStatus}
                  onClick={() => void handleToggleStatus()}
                  style={{ minHeight: 32, padding: '0 11px', fontSize: '0.76rem' }}
                  title={isFrozen ? 'Unfreeze this account' : 'Temporarily freeze this account'}
                >
                  {isFrozen ? <Unlock size={13} /> : <Snowflake size={13} />}
                  {togglingStatus ? 'Updating...' : isFrozen ? 'Unfreeze' : 'Freeze'}
                </button>
              )}
              <button
                type="button"
                className="icon-btn"
                title="Open new account"
                aria-label="Open new account"
                onClick={onOpenNewAccount}
              >
                <Plus size={16} />
              </button>
            </div>
          </div>

          <div
            className={`virtual-card ${accountInactive ? 'frozen' : ''}`}
            onMouseMove={handleCardMouseMove}
            onMouseLeave={handleCardMouseLeave}
          >
            <div className="ff-card-glare" aria-hidden="true" />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.84rem', color: '#cbd5e1', fontWeight: 500, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                {activeAccount.currency} Ledger
                {accountInactive && (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      fontSize: '0.68rem',
                      fontWeight: 700,
                      padding: '2px 7px',
                      borderRadius: 999,
                      background: 'rgba(254, 243, 199, 0.2)',
                      color: '#fde68a',
                    }}
                  >
                    <Lock size={10} /> {activeAccount.status}
                  </span>
                )}
              </span>
              <Wifi size={18} style={{ transform: 'rotate(90deg)', opacity: 0.8 }} />
            </div>

            <div className="card-chip" style={{ marginTop: 14 }} />

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div className="card-number tabular">{activeAccount.accountNumber}</div>
              <button
                type="button"
                onClick={copyAccountNumber}
                title="Copy account number"
                aria-label="Copy account number"
                style={{
                  border: '1px solid rgba(255,255,255,0.2)',
                  background: 'rgba(255,255,255,0.08)',
                  color: '#fff',
                  borderRadius: 8,
                  padding: '5px 8px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: '0.72rem',
                }}
              >
                {copied ? <Check size={13} /> : <Copy size={13} />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>

            <div className="card-footer-meta">
              <div>
                ACCOUNT HOLDER
                <strong>{user.fullName.toUpperCase()}</strong>
              </div>
              <div style={{ textAlign: 'right' }}>
                STATUS
                <strong style={{ color: accountInactive ? '#fde68a' : '#e8ff59' }}>{activeAccount.status}</strong>
              </div>
            </div>
          </div>

          {accountInactive && (
            <div
              role="alert"
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10,
                padding: '12px 14px',
                borderRadius: 14,
                background: 'var(--warning-bg)',
                color: 'var(--warning)',
                border: '1px solid #fde68a',
                fontSize: '0.82rem',
                lineHeight: 1.45,
              }}
            >
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                This account is <strong>{activeAccount.status}</strong>. Quick deposits, withdrawals, and transfers are disabled until it is active.
              </span>
            </div>
          )}

          <section className="card" style={{ padding: '18px 16px' }}>
            <h3 style={{ margin: '0 8px 10px', fontSize: '0.98rem' }}>Quick Actions</h3>

            <button
              type="button"
              className="quick-action-row"
              disabled={accountInactive}
              onClick={() => onOpenCashAction('deposit')}
            >
              <span className="quick-action-left">
                <span className="quick-icon" style={{ background: '#dcfce7', color: '#15803d' }}>
                  <ArrowDownLeft size={18} />
                </span>
                <span>
                  <strong style={{ display: 'block', fontSize: '0.88rem' }}>Deposit Funds</strong>
                  <span style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>Add money instantly</span>
                </span>
              </span>
              <ArrowRight size={15} color="var(--muted)" />
            </button>

            <button
              type="button"
              className="quick-action-row"
              disabled={accountInactive}
              onClick={() => onOpenCashAction('withdraw')}
            >
              <span className="quick-action-left">
                <span className="quick-icon" style={{ background: '#ffedd5', color: '#c2410c' }}>
                  <ArrowUpRight size={18} />
                </span>
                <span>
                  <strong style={{ display: 'block', fontSize: '0.88rem' }}>Withdraw Funds</strong>
                  <span style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>Record an outgoing expense</span>
                </span>
              </span>
              <ArrowRight size={15} color="var(--muted)" />
            </button>

            <button
              type="button"
              className="quick-action-row"
              disabled={accountInactive}
              onClick={onOpenTransfer}
            >
              <span className="quick-action-left">
                <span className="quick-icon" style={{ background: '#e0edff', color: '#2563eb' }}>
                  <ArrowRight size={18} />
                </span>
                <span>
                  <strong style={{ display: 'block', fontSize: '0.88rem' }}>Send Transfer</strong>
                  <span style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>Idempotent atomic transfer</span>
                </span>
              </span>
              <ArrowRight size={15} color="var(--muted)" />
            </button>
          </section>

          {/* Upcoming Payments Widget (from Phase 2 Recurring Payments) */}
          <section className="card" style={{ padding: '18px 18px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: '0.98rem' }}>Upcoming Payments</h3>
              <button
                type="button"
                onClick={onViewRecurring}
                className="pill pill-income"
                style={{ border: 0, cursor: 'pointer' }}
              >
                Manage
              </button>
            </div>

            {upcomingPayments.length === 0 ? (
              <p className="page-subtitle" style={{ fontSize: '0.82rem' }}>No upcoming scheduled payments.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {upcomingPayments.slice(0, 3).map((item, idx) => {
                  const d = new Date(item.nextPaymentDate + 'T00:00:00');
                  const mon = d.toLocaleString('en-US', { month: 'short' });
                  const day = String(d.getDate()).padStart(2, '0');
                  return (
                    <div
                      key={item.id}
                      tabIndex={0}
                      role="button"
                      aria-label={`Manage upcoming payment ${item.merchantName}, ${formatMoney(item.amount, item.currency)}`}
                      onClick={onViewRecurring}
                      onKeyDown={(e) => handleActivateKey(e, onViewRecurring)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        padding: 10,
                        borderRadius: 14,
                        background: idx === 0 ? '#fafdf5' : 'transparent',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div className={`date-badge ${idx === 0 ? 'highlight' : ''}`}>
                          <small>{mon}</small>
                          <span className="tabular">{day}</span>
                        </div>
                        <div>
                          <strong style={{ display: 'block', fontSize: '0.88rem' }}>{item.merchantName}</strong>
                          <span style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
                            {item.subtitle || item.frequency}
                          </span>
                        </div>
                      </div>
                      <strong className="tabular" style={{ fontSize: '0.9rem' }}>
                        {formatMoney(item.amount, item.currency)}
                      </strong>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Featured Savings Goal Widget */}
          {featuredGoal ? (
            <section
              className="card goal-card"
              style={{ padding: '18px 18px' }}
              tabIndex={0}
              role="button"
              aria-label={`View savings goal ${featuredGoal.name}, ${featuredGoal.progressPercent}% complete`}
              onClick={() => onViewSavings(featuredGoal.id)}
              onKeyDown={(e) => handleActivateKey(e, () => onViewSavings(featuredGoal.id))}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>Savings Goal</span>
                <strong className="tabular" style={{ color: 'var(--forest-800)' }}>{featuredGoal.progressPercent}%</strong>
              </div>
              <strong style={{ display: 'block', fontSize: '1rem', marginBottom: 10 }}>{featuredGoal.name}</strong>
              <div className="progress-track" style={{ marginBottom: 8 }}>
                <div className="progress-fill" style={{ width: `${featuredGoal.progressPercent}%` }} />
              </div>
              <span className="tabular" style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
                {formatMoney(featuredGoal.savedAmount, featuredGoal.currency)} of{' '}
                {formatMoney(featuredGoal.targetAmount, featuredGoal.currency)}
              </span>
            </section>
          ) : (
            <section
              className="card goal-card"
              style={{ padding: '18px 18px', border: '1px dashed var(--border-strong)', background: '#fafdf9' }}
              tabIndex={0}
              role="button"
              aria-label="Create your first savings goal"
              onClick={() => onViewSavings()}
              onKeyDown={(e) => handleActivateKey(e, () => onViewSavings())}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <div className="quick-icon" style={{ background: '#dcfce7', color: 'var(--forest-800)', width: 34, height: 34 }}>
                  <Target size={17} />
                </div>
                <strong style={{ fontSize: '0.96rem' }}>Start a Savings Goal</strong>
              </div>
              <p style={{ margin: '0 0 12px', fontSize: '0.8rem', color: 'var(--muted)', lineHeight: 1.45 }}>
                Automate round-ups and recurring stashes toward your next financial milestone.
              </p>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.82rem', fontWeight: 700, color: 'var(--forest-800)' }}>
                Create Goal <ArrowRight size={14} />
              </span>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
