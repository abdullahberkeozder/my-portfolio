import React, { useEffect, useState } from 'react';
import { api, formatMoney } from '../../lib/api';
import type { Account, AccountReport } from '../../lib/types';

interface Props {
  token: string;
  account: Account;
  refreshTick: number;
}

export default function ReportsPage({ token, account, refreshTick }: Props) {
  const [groupBy, setGroupBy] = useState<'day' | 'week' | 'month'>('day');
  const [days, setDays] = useState(30);
  const [report, setReport] = useState<AccountReport | null>(null);

  useEffect(() => {
    let active = true;
    api.getAccountReport(token, account.id, groupBy, days).then((r) => {
      if (active) setReport(r);
    });
    return () => {
      active = false;
    };
  }, [token, account.id, groupBy, days, refreshTick]);

  const maxCat = Math.max(1, ...(report?.categoryBreakdown.map((c) => c.amount) ?? [1]));

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Account Reports &amp; Analytics</h1>
          <p className="page-subtitle">
            Cash flow &amp; execution reliability for <strong>{account.name}</strong> ({account.currency})
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          {(['day', 'week', 'month'] as const).map((g) => (
            <button
              key={g}
              className={`btn ${groupBy === g ? 'btn-forest' : ''}`}
              style={{ minHeight: 36, padding: '0 14px', fontSize: '0.82rem', textTransform: 'capitalize' }}
              onClick={() => setGroupBy(g)}
            >
              {g}ly
            </button>
          ))}
          <select
            className="filter-input"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            aria-label="Date range"
          >
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </select>
        </div>
      </div>

      {/* Cash Flow KPI Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 18, marginBottom: 18 }}>
        <div className="card">
          <div style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>Total Inflow</div>
          <div className="tabular amount-in" style={{ fontSize: '1.6rem', marginTop: 6 }}>
            +{formatMoney(report?.totalInflow ?? 0, account.currency)}
          </div>
        </div>
        <div className="card">
          <div style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>Total Outflow</div>
          <div className="tabular" style={{ fontSize: '1.6rem', fontWeight: 800, marginTop: 6 }}>
            -{formatMoney(report?.totalOutflow ?? 0, account.currency)}
          </div>
        </div>
        <div className="card">
          <div style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>Net Cash Flow</div>
          <div
            className={`tabular ${(report?.netFlow ?? 0) >= 0 ? 'amount-in' : ''}`}
            style={{ fontSize: '1.6rem', fontWeight: 800, marginTop: 6 }}
          >
            {(report?.netFlow ?? 0) >= 0 ? '+' : ''}
            {formatMoney(report?.netFlow ?? 0, account.currency)}
          </div>
        </div>
        <div className="card">
          <div style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>Success Rate</div>
          <div className="tabular" style={{ fontSize: '1.6rem', fontWeight: 800, marginTop: 6, color: 'var(--forest-800)' }}>
            {report ? `${report.successRate.toFixed(1)}%` : '100.0%'}
          </div>
          <div style={{ fontSize: '0.76rem', color: 'var(--muted)', marginTop: 4 }}>
            <strong style={{ color: 'var(--positive)' }}>{report?.succeededCount ?? 0}</strong> succeeded ·{' '}
            <strong style={{ color: 'var(--danger)' }}>{report?.failedCount ?? 0}</strong> failed ·{' '}
            <strong>{report?.pendingCount ?? 0}</strong> pending
          </div>
        </div>
      </div>

      <div className="dash-mid-row">
        {/* Category Spending Breakdown */}
        <section className="card">
          <h2 style={{ margin: '0 0 16px', fontSize: '1.05rem' }}>Spending by Category</h2>
          {!report || report.categoryBreakdown.length === 0 ? (
            <p className="page-subtitle">No outgoing transactions in this period.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {report.categoryBreakdown.map((c) => {
                const pct = Math.max(6, Math.round((c.amount / maxCat) * 100));
                return (
                  <div key={c.category}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.86rem', marginBottom: 6 }}>
                      <strong>
                        {c.category} <span style={{ color: 'var(--muted)', fontWeight: 400 }}>({c.count})</span>
                      </strong>
                      <span className="tabular" style={{ fontWeight: 700 }}>
                        {formatMoney(c.amount, account.currency)}
                      </span>
                    </div>
                    <div style={{ height: 9, borderRadius: 999, background: '#edf1f5', overflow: 'hidden' }}>
                      <div style={{ width: `${pct}%`, height: '100%', background: 'var(--lime)', borderRadius: 999 }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Period Buckets Table */}
        <section className="card" style={{ paddingBottom: 10 }}>
          <h2 style={{ margin: '0 0 12px', fontSize: '1.05rem' }}>Period Cash Flow</h2>
          {!report || report.buckets.length === 0 ? (
            <p className="page-subtitle">No activity recorded in this window.</p>
          ) : (
            <table className="tx-table">
              <thead>
                <tr>
                  <th>Period</th>
                  <th style={{ textAlign: 'right' }}>Inflow</th>
                  <th style={{ textAlign: 'right' }}>Outflow</th>
                  <th style={{ textAlign: 'right' }}>Net</th>
                </tr>
              </thead>
              <tbody>
                {report.buckets.map((b) => (
                  <tr key={b.period} style={{ cursor: 'default' }}>
                    <td className="tabular">{b.period}</td>
                    <td style={{ textAlign: 'right' }} className="tabular amount-in">
                      +{formatMoney(b.inflow, account.currency)}
                    </td>
                    <td style={{ textAlign: 'right' }} className="tabular">
                      -{formatMoney(b.outflow, account.currency)}
                    </td>
                    <td
                      style={{ textAlign: 'right' }}
                      className={`tabular ${b.net >= 0 ? 'amount-in' : 'amount-out'}`}
                    >
                      {b.net >= 0 ? '+' : ''}
                      {formatMoney(b.net, account.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}
