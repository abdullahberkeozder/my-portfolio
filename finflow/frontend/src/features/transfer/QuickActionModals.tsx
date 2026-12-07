import React, { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { useToast } from '../../components/Toast';
import { api, ApiError, createIdempotencyKey, formatMoney } from '../../lib/api';
import type { Account, Currency } from '../../lib/types';

export function CashActionModal({
  token,
  account,
  mode,
  onCompleted,
  onClose,
}: {
  token: string;
  account: Account;
  mode: 'deposit' | 'withdraw';
  onCompleted: () => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState(mode === 'deposit' ? 'Income' : 'Shopping');
  const [counterparty, setCounterparty] = useState('');
  const [description, setDescription] = useState('');
  const [key] = useState(() => createIdempotencyKey(mode === 'deposit' ? 'dep' : 'wdr'));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const isInactive = account.status !== 'ACTIVE';

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !busy) {
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (isInactive) return;
    setError('');
    const numAmount = Number(amount);
    setBusy(true);
    try {
      if (mode === 'deposit') {
        await api.deposit(token, account.id, key, {
          amount: numAmount,
          category,
          description: description || 'Deposit',
        });
        toast.success(`Deposited ${formatMoney(numAmount, account.currency)} to ${account.name}`);
      } else {
        await api.withdraw(token, account.id, key, {
          amount: numAmount,
          category,
          counterparty: counterparty || 'Cash Withdrawal',
          description: description || 'Withdrawal',
        });
        toast.success(`Withdrew ${formatMoney(numAmount, account.currency)} from ${account.name}`);
      }
      onCompleted();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Operation failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'deposit' ? 'Deposit Funds' : 'Withdraw Funds'}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="modal-card">
        <div className="modal-header">
          <h2>{mode === 'deposit' ? 'Deposit Funds' : 'Withdraw Funds'}</h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        {isInactive && (
          <div
            role="alert"
            className="alert"
            style={{
              background: 'var(--warning-bg)',
              color: 'var(--warning)',
              border: '1px solid #fde68a',
              display: 'flex',
              alignItems: 'flex-start',
              gap: 8,
            }}
          >
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>
              <strong>{account.name}</strong> is currently <strong>{account.status}</strong>.{' '}
              {mode === 'deposit' ? 'Deposits' : 'Withdrawals'} are disabled until the account is active.
            </span>
          </div>
        )}

        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={submit}>
          <div className="field">
            <label htmlFor="cash-amount">Amount ({account.currency})</label>
            <input
              id="cash-amount"
              type="number"
              step="0.01"
              min="0.01"
              required
              disabled={isInactive}
              placeholder="100.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>

          {mode === 'withdraw' && (
            <div className="field">
              <label htmlFor="cash-counterparty">Merchant / Counterparty</label>
              <input
                id="cash-counterparty"
                disabled={isInactive}
                placeholder="e.g. Whole Foods Market"
                value={counterparty}
                onChange={(e) => setCounterparty(e.target.value)}
              />
            </div>
          )}

          <div className="field">
            <label htmlFor="cash-category">Category</label>
            <select
              id="cash-category"
              disabled={isInactive}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {['Income', 'Shopping', 'Services', 'Food', 'Entertainment', 'Other'].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="cash-description">Description</label>
            <input
              id="cash-description"
              disabled={isInactive}
              placeholder="Optional note"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <button
            type="submit"
            className="btn btn-forest"
            disabled={busy || isInactive}
            style={{ width: '100%', minHeight: 44 }}
          >
            {busy ? 'Processing...' : mode === 'deposit' ? 'Confirm Deposit' : 'Confirm Withdrawal'}
          </button>
        </form>
      </div>
    </div>
  );
}

export function NewAccountModal({
  token,
  onCreated,
  onClose,
}: {
  token: string;
  onCreated: (account: Account) => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState<Currency>('USD');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !busy) {
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const created = await api.createAccount(token, name, currency);
      toast.success(`Opened ${created.name} (${created.currency})`);
      onCreated(created);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not open account.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Open New Account"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="modal-card">
        <div className="modal-header">
          <h2>Open New Account</h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={submit}>
          <div className="field">
            <label htmlFor="new-account-name">Account Name</label>
            <input
              id="new-account-name"
              required
              placeholder="e.g. Travel USD Wallet"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="new-account-currency">Currency</label>
            <select
              id="new-account-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as Currency)}
            >
              <option value="USD">USD ($) — US Dollar</option>
              <option value="TRY">TRY (₺) — Turkish Lira</option>
            </select>
          </div>

          <button type="submit" className="btn btn-forest" disabled={busy} style={{ width: '100%', minHeight: 44 }}>
            {busy ? 'Opening...' : 'Open Account'}
          </button>
        </form>
      </div>
    </div>
  );
}
