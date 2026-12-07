import React, { useState } from 'react';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  Copy,
  Plus,
  TrendingUp,
  Wallet,
  Wifi,
} from 'lucide-react';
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
}: Props) {
  const [copied, setCopied] = useState(false);

  if (!activeAccount) {
    return (
      <div className="card">
        <h2>No active account yet</h2>
        <p className="page-subtitle">Open your first USD or TRY account to start transacting.</p>
        <button className="btn btn-forest" style={{ marginTop: 14 }} onClick={onOpenNewAccount}>
          <Plus size={16} /> Open Account
        </button>
      </div>
    );
  }

  const maxSpend = Math.max(
    1,
    ...(report?.weeklySpending.map((p) => p.amount) ?? [1])
  );

  function copyAccountNumber() {
    if (!activeAccount) return;
    navigator.clipboard?.writeText(activeAccount.accountNumber).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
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
        <span style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>
          Last updated: Today, {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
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
            <button className="btn btn-forest" style={{ minHeight: 46, padding: '0 22px' }} onClick={onOpenTransfer}>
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
                    <strong style={{ fontSize: '1rem' }}>{accounts.length} Active Accounts</strong>
                  </div>
                </div>
                <button className="btn" style={{ minHeight: 32, padding: '0 12px', fontSize: '0.78rem' }} onClick={onOpenNewAccount}>
                  <Plus size={14} /> Open
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {accounts.map((acc) => {
                  const selected = acc.id === activeAccount.id;
                  return (
                    <button
                      key={acc.id}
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
                        <strong style={{ display: 'block', fontSize: '0.86rem' }}>{acc.name}</strong>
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
                  <div className="tabular" style={{ fontSize: '1.4rem', fontWeight: 800, marginTop: 4 }}>
                    {formatMoney(report?.weeklySpendingTotal ?? 0, activeAccount.currency)}
                  </div>
                </div>
                <span className="pill pill-other">This Week</span>
              </div>

              <div className="weekly-bars" aria-label="Weekly spending chart">
                {(report?.weeklySpending ?? []).map((pt) => {
                  const pct = Math.max(12, Math.round((pt.amount / maxSpend) * 100));
                  return (
                    <div className="bar-col" key={pt.date} title={`${pt.date}: ${formatMoney(pt.amount, activeAccount.currency)}`}>
                      <div
                        className={`bar-fill ${pt.peak ? 'peak' : ''}`}
                        style={{ height: `${pct}%` }}
                      />
                      <span className="bar-label">{pt.label}</span>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Recent Transactions */}
          <section className="card" style={{ paddingBottom: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <h2 style={{ margin: 0, fontSize: '1.08rem' }}>Recent Transactions</h2>
              <button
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
                    <tr key={tx.id} onClick={() => onInspectTransaction(tx)}>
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
            )}
          </section>
        </div>

        {/* Right Column: Account Card + Quick Actions */}
        <div className="dash-right">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ margin: 0, fontSize: '1.08rem' }}>My Account Card</h2>
            <button className="icon-btn" title="Open new account" onClick={onOpenNewAccount}>
              <Plus size={16} />
            </button>
          </div>

          <div className="virtual-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.84rem', color: '#cbd5e1', fontWeight: 500 }}>
                {activeAccount.currency} Ledger
              </span>
              <Wifi size={18} style={{ transform: 'rotate(90deg)', opacity: 0.8 }} />
            </div>

            <div className="card-chip" style={{ marginTop: 14 }} />

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div className="card-number tabular">{activeAccount.accountNumber}</div>
              <button
                onClick={copyAccountNumber}
                title="Copy account number"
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
                <strong style={{ color: '#e8ff59' }}>{activeAccount.status}</strong>
              </div>
            </div>
          </div>

          <section className="card" style={{ padding: '18px 16px' }}>
            <h3 style={{ margin: '0 8px 10px', fontSize: '0.98rem' }}>Quick Actions</h3>

            <button className="quick-action-row" onClick={() => onOpenCashAction('deposit')}>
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

            <button className="quick-action-row" onClick={() => onOpenCashAction('withdraw')}>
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

            <button className="quick-action-row" onClick={onOpenTransfer}>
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
                      onClick={onViewRecurring}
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
                          <span>{day}</span>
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
          {featuredGoal && (
            <section
              className="card goal-card"
              style={{ padding: '18px 18px' }}
              onClick={() => onViewSavings(featuredGoal.id)}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>Savings Goal</span>
                <strong style={{ color: 'var(--forest-800)' }}>{featuredGoal.progressPercent}%</strong>
              </div>
              <strong style={{ display: 'block', fontSize: '1rem', marginBottom: 10 }}>{featuredGoal.name}</strong>
              <div className="progress-track" style={{ marginBottom: 8 }}>
                <div className="progress-fill" style={{ width: `${featuredGoal.progressPercent}%` }} />
              </div>
              <span style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
                {formatMoney(featuredGoal.savedAmount, featuredGoal.currency)} of{' '}
                {formatMoney(featuredGoal.targetAmount, featuredGoal.currency)}
              </span>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
