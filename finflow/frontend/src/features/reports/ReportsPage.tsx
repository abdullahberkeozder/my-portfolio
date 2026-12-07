import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { useToast } from '../../components/Toast';
import { api, ApiError, formatMoney } from '../../lib/api';
import type { Account, AccountReport } from '../../lib/types';

interface Props {
  token: string;
  account: Account;
  refreshTick: number;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export default function ReportsPage({ token, account, refreshTick }: Props) {
  const toast = useToast();
  const [groupBy, setGroupBy] = useState<'day' | 'week' | 'month'>('day');
  const [days, setDays] = useState(30);
  const [report, setReport] = useState<AccountReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [retryTick, setRetryTick] = useState(0);
  const [activePeriod, setActivePeriod] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    api
      .getAccountReport(token, account.id, groupBy, days)
      .then((r) => {
        if (active) setReport(r);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof ApiError ? err.message : 'Could not load account report.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, account.id, groupBy, days, refreshTick, retryTick]);

  function handleExportReportCsv() {
    if (!report) return;
    const rows: string[] = [
      ['FinFlow Account Report', account.name, account.currency, `Last ${days} days`, `Grouped by ${groupBy}`]
        .map(escapeCsvCell)
        .join(','),
      '',
      ['Summary Metric', 'Value'].map(escapeCsvCell).join(','),
      ['Total Inflow', report.totalInflow.toFixed(2)].map(escapeCsvCell).join(','),
      ['Total Outflow', report.totalOutflow.toFixed(2)].map(escapeCsvCell).join(','),
      ['Net Cash Flow', report.netFlow.toFixed(2)].map(escapeCsvCell).join(','),
      ['Success Rate (%)', report.successRate.toFixed(1)].map(escapeCsvCell).join(','),
      ['Succeeded Count', report.succeededCount].map(escapeCsvCell).join(','),
      ['Failed Count', report.failedCount].map(escapeCsvCell).join(','),
      ['Pending Count', report.pendingCount].map(escapeCsvCell).join(','),
      '',
      ['Period Cash Flow', 'Inflow', 'Outflow', 'Net'].map(escapeCsvCell).join(','),
      ...report.buckets.map((b) =>
        [b.period, b.inflow.toFixed(2), b.outflow.toFixed(2), b.net.toFixed(2)].map(escapeCsvCell).join(',')
      ),
      '',
      ['Category Breakdown', 'Transactions', 'Amount'].map(escapeCsvCell).join(','),
      ...report.categoryBreakdown.map((c) =>
        [c.category, c.count, c.amount.toFixed(2)].map(escapeCsvCell).join(',')
      ),
    ];

    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'finflow-report.csv';
    link.click();
    URL.revokeObjectURL(url);
    toast.success('Report exported to finflow-report.csv.');
  }

  const maxCat = Math.max(1, ...(report?.categoryBreakdown.map((c) => c.amount) ?? [1]));
  const buckets = report?.buckets ?? [];
  const maxFlow = Math.max(1, ...buckets.flatMap((b) => [b.inflow, b.outflow]));

  const successRate = report ? Math.max(0, Math.min(100, report.successRate)) : 100;
  const ringRadius = 26;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference - (successRate / 100) * ringCircumference;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Account Reports &amp; Analytics</h1>
          <p className="page-subtitle">
            Cash flow &amp; execution reliability for <strong>{account.name}</strong> ({account.currency})
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          {(['day', 'week', 'month'] as const).map((g) => (
            <button
              key={g}
              type="button"
              aria-pressed={groupBy === g}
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
          <button
            type="button"
            className="btn"
            style={{ minHeight: 38 }}
            disabled={loading || !report}
            onClick={handleExportReportCsv}
          >
            <Download size={15} /> Export Report CSV
          </button>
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

      {/* Cash Flow KPI Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 18, marginBottom: 18 }}>
        {loading && !report ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div className="card" key={`rep-kpi-skel-${i}`}>
              <div className="skeleton" style={{ width: 110, height: 13 }} />
              <div className="skeleton" style={{ width: 150, height: 28, marginTop: 10 }} />
              {i === 3 && <div className="skeleton" style={{ width: 170, height: 12, marginTop: 10 }} />}
            </div>
          ))
        ) : (
          <>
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
            <div className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
              <div>
                <div style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>Success Rate</div>
                <div className="tabular" style={{ fontSize: '1.6rem', fontWeight: 800, marginTop: 4, color: 'var(--forest-800)' }}>
                  {report ? `${report.successRate.toFixed(1)}%` : '100.0%'}
                </div>
                <div style={{ fontSize: '0.76rem', color: 'var(--muted)', marginTop: 4 }}>
                  <strong className="tabular" style={{ color: 'var(--positive)' }}>
                    {report?.succeededCount ?? 0}
                  </strong>{' '}
                  succeeded ·{' '}
                  <strong className="tabular" style={{ color: 'var(--danger)' }}>
                    {report?.failedCount ?? 0}
                  </strong>{' '}
                  failed ·{' '}
                  <strong className="tabular">{report?.pendingCount ?? 0}</strong> pending
                </div>
              </div>
              <svg
                width="68"
                height="68"
                viewBox="0 0 68 68"
                role="img"
                aria-label={`Transaction success rate ${successRate.toFixed(1)}%`}
                style={{ flexShrink: 0 }}
              >
                <circle
                  cx="34"
                  cy="34"
                  r={ringRadius}
                  fill="none"
                  stroke="#e5ebe8"
                  strokeWidth="6"
                />
                <circle
                  cx="34"
                  cy="34"
                  r={ringRadius}
                  fill="none"
                  stroke={(report?.failedCount ?? 0) > 0 && successRate < 90 ? '#d97706' : 'var(--forest-800)'}
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  transform="rotate(-90 34 34)"
                  style={{ transition: 'stroke-dashoffset 450ms var(--ease-out-quint)' }}
                />
                <text
                  x="34"
                  y="38"
                  textAnchor="middle"
                  fontSize="12"
                  fontWeight="700"
                  fill="var(--ink)"
                  className="tabular"
                >
                  {Math.round(successRate)}%
                </text>
              </svg>
            </div>
          </>
        )}
      </div>

      {/* Interactive Inflow vs Outflow Visual Bar Chart */}
      <section className="card" style={{ marginBottom: 18 }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            marginBottom: 8,
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Inflow vs Outflow</h2>
            <p className="page-subtitle" style={{ fontSize: '0.8rem' }}>
              Hover or focus any period bar to inspect cash flow totals.
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: '0.78rem', fontWeight: 600 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--ink-secondary)' }}>
              <span style={{ width: 10, height: 10, borderRadius: 3, background: '#16a34a', display: 'inline-block' }} />
              Inflow
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--ink-secondary)' }}>
              <span style={{ width: 10, height: 10, borderRadius: 3, background: '#475569', display: 'inline-block' }} />
              Outflow
            </span>
          </div>
        </div>

        {loading && !report ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 12, paddingTop: 24, height: 180, alignItems: 'end' }}>
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={`bar-skel-${i}`}
                className="skeleton"
                style={{ height: `${45 + ((i * 23) % 75)}px`, borderRadius: 8 }}
              />
            ))}
          </div>
        ) : buckets.length === 0 ? (
          <p className="page-subtitle" style={{ padding: '18px 0' }}>
            No inflow or outflow buckets recorded in this window.
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: `repeat(${buckets.length}, minmax(34px, 1fr))`,
                gap: 10,
                padding: '88px 8px 4px',
                minWidth: buckets.length > 10 ? buckets.length * 42 : undefined,
                alignItems: 'end',
              }}
            >
              {buckets.map((b) => {
                const inH = b.inflow > 0 ? Math.max(8, Math.round((b.inflow / maxFlow) * 124)) : 4;
                const outH = b.outflow > 0 ? Math.max(8, Math.round((b.outflow / maxFlow) * 124)) : 4;
                const isActive = activePeriod === b.period;
                const shortLabel = b.period.length > 7 ? b.period.slice(5) : b.period;
                return (
                  <div
                    key={b.period}
                    tabIndex={0}
                    role="group"
                    aria-label={`${b.period}: Inflow ${formatMoney(b.inflow, account.currency)}, Outflow ${formatMoney(b.outflow, account.currency)}, Net ${formatMoney(b.net, account.currency)}`}
                    onMouseEnter={() => setActivePeriod(b.period)}
                    onMouseLeave={() => setActivePeriod((cur) => (cur === b.period ? null : cur))}
                    onFocus={() => setActivePeriod(b.period)}
                    onBlur={() => setActivePeriod((cur) => (cur === b.period ? null : cur))}
                    style={{
                      position: 'relative',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 6,
                      padding: '4px 3px',
                      borderRadius: 10,
                      background: isActive ? 'var(--canvas)' : 'transparent',
                      cursor: 'pointer',
                      outline: 'none',
                    }}
                  >
                    {isActive && (
                      <div className="chart-tooltip" style={{ textAlign: 'left', lineHeight: 1.45 }}>
                        <strong className="tabular">{b.period}</strong>
                        <div className="tabular">In: +{formatMoney(b.inflow, account.currency)}</div>
                        <div className="tabular">Out: -{formatMoney(b.outflow, account.currency)}</div>
                        <div className="tabular">
                          Net: {b.net >= 0 ? '+' : ''}
                          {formatMoney(b.net, account.currency)}
                        </div>
                      </div>
                    )}
                    <div
                      style={{
                        height: 128,
                        display: 'flex',
                        alignItems: 'flex-end',
                        gap: 3,
                      }}
                    >
                      <div
                        style={{
                          width: 11,
                          height: inH,
                          borderRadius: '4px 4px 2px 2px',
                          background: b.inflow > 0 ? '#16a34a' : '#e2e8f0',
                          transition: 'height 260ms var(--ease-out-quint)',
                        }}
                      />
                      <div
                        style={{
                          width: 11,
                          height: outH,
                          borderRadius: '4px 4px 2px 2px',
                          background: b.outflow > 0 ? '#475569' : '#e2e8f0',
                          transition: 'height 260ms var(--ease-out-quint)',
                        }}
                      />
                    </div>
                    <span className="bar-label tabular" style={{ fontSize: '0.68rem' }}>
                      {shortLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      <div className="dash-mid-row">
        {/* Category Spending Breakdown */}
        <section className="card">
          <h2 style={{ margin: '0 0 16px', fontSize: '1.05rem' }}>Spending by Category</h2>
          {loading && !report ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={`cat-skel-${i}`}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                    <div className="skeleton" style={{ width: 110, height: 13 }} />
                    <div className="skeleton" style={{ width: 70, height: 13 }} />
                  </div>
                  <div className="skeleton" style={{ width: '100%', height: 9, borderRadius: 999 }} />
                </div>
              ))}
            </div>
          ) : !report || report.categoryBreakdown.length === 0 ? (
            <p className="page-subtitle">No outgoing transactions in this period.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {report.categoryBreakdown.map((c) => {
                const pct = Math.max(6, Math.round((c.amount / maxCat) * 100));
                return (
                  <div key={c.category}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.86rem', marginBottom: 6 }}>
                      <strong>
                        {c.category}{' '}
                        <span className="tabular" style={{ color: 'var(--muted)', fontWeight: 400 }}>
                          ({c.count})
                        </span>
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
          {loading && !report ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 6 }}>
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={`tbl-skel-${i}`} className="skeleton" style={{ width: '100%', height: 34 }} />
              ))}
            </div>
          ) : !report || report.buckets.length === 0 ? (
            <p className="page-subtitle">No activity recorded in this window.</p>
          ) : (
            <div className="table-scroll">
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
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
