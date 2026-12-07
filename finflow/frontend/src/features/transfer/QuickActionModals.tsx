import React, { useState } from 'react';
import { X } from 'lucide-react';
import { api, ApiError, createIdempotencyKey } from '../../lib/api';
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
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState(mode === 'deposit' ? 'Income' : 'Shopping');
  const [counterparty, setCounterparty] = useState('');
  const [description, setDescription] = useState('');
  const [key] = useState(() => createIdempotencyKey(mode === 'deposit' ? 'dep' : 'wdr'));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'deposit') {
        await api.deposit(token, account.id, key, {
          amount: Number(amount),
          category,
          description: description || 'Deposit',
        });
      } else {
        await api.withdraw(token, account.id, key, {
          amount: Number(amount),
          category,
          counterparty: counterparty || 'Cash Withdrawal',
          description: description || 'Withdrawal',
        });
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
    <div className="backdrop" role="dialog" aria-modal="true">
      <div className="modal-card">
        <div className="modal-header">
          <h2>{mode === 'deposit' ? 'Deposit Funds' : 'Withdraw Funds'}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={submit}>
          <div className="field">
            <label>Amount ({account.currency})</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              placeholder="100.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>

          {mode === 'withdraw' && (
            <div className="field">
              <label>Merchant / Counterparty</label>
              <input
                placeholder="e.g. Whole Foods Market"
                value={counterparty}
                onChange={(e) => setCounterparty(e.target.value)}
              />
            </div>
          )}

          <div className="field">
            <label>Category</label>
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              {['Income', 'Shopping', 'Services', 'Food', 'Entertainment', 'Other'].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div className="field">
            <label>Description</label>
            <input
              placeholder="Optional note"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <button type="submit" className="btn btn-forest" disabled={busy} style={{ width: '100%', minHeight: 44 }}>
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
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState<Currency>('USD');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const created = await api.createAccount(token, name, currency);
      onCreated(created);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not open account.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="backdrop" role="dialog" aria-modal="true">
      <div className="modal-card">
        <div className="modal-header">
          <h2>Open New Account</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={submit}>
          <div className="field">
            <label>Account Name</label>
            <input
              required
              placeholder="e.g. Travel USD Wallet"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="field">
            <label>Currency</label>
            <select value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>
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
