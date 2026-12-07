import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Search,
  UserPlus,
  X,
} from 'lucide-react';
import { api, ApiError, createIdempotencyKey, formatDateTime, formatMoney } from '../../lib/api';
import type { Account, Recipient, Transaction } from '../../lib/types';

interface Props {
  token: string;
  accounts: Account[];
  defaultAccountId: string;
  recipients: Recipient[];
  onRecipientsChanged: () => void;
  onCompleted: () => void;
  onClose: () => void;
}

type Step = 'select-recipient' | 'add-recipient' | 'amount' | 'review' | 'success';

const CATEGORIES = ['Transfer', 'Services', 'Shopping', 'Food', 'Entertainment', 'Other'];

export default function SendMoneyModal({
  token,
  accounts,
  defaultAccountId,
  recipients,
  onRecipientsChanged,
  onCompleted,
  onClose,
}: Props) {
  const [step, setStep] = useState<Step>('select-recipient');
  const [query, setQuery] = useState('');
  const [selectedRecipient, setSelectedRecipient] = useState<{
    fullName: string;
    accountNumber: string;
    bankName: string;
  } | null>(null);

  // Add recipient form
  const [newName, setNewName] = useState('');
  const [newAccNum, setNewAccNum] = useState('');
  const [newBank, setNewBank] = useState('FinFlow Bank');
  const [newNick, setNewNick] = useState('');
  const [saveRecipient, setSaveRecipient] = useState(true);

  // Amount & source
  const [sourceAccountId, setSourceAccountId] = useState(defaultAccountId);
  const [amountStr, setAmountStr] = useState('');
  const [category, setCategory] = useState('Transfer');
  const [reference, setReference] = useState('');

  // Execution & idempotency
  const [idempotencyKey, setIdempotencyKey] = useState(() => createIdempotencyKey('trf'));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [completedTx, setCompletedTx] = useState<Transaction | null>(null);

  const sourceAccount = useMemo(
    () => accounts.find((a) => a.id === sourceAccountId) ?? accounts[0],
    [accounts, sourceAccountId]
  );

  const filteredRecipients = recipients.filter((r) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      r.fullName.toLowerCase().includes(q) ||
      r.accountNumber.toLowerCase().includes(q) ||
      (r.nickname ?? '').toLowerCase().includes(q)
    );
  });

  async function handleAddRecipient(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (saveRecipient) {
      setBusy(true);
      try {
        await api.createRecipient(token, {
          fullName: newName,
          accountNumber: newAccNum,
          bankName: newBank,
          nickname: newNick || undefined,
        });
        onRecipientsChanged();
      } catch (err) {
        if (err instanceof ApiError && err.status !== 409) {
          setError(err.message);
          setBusy(false);
          return;
        }
      } finally {
        setBusy(false);
      }
    }
    setSelectedRecipient({
      fullName: newName.trim(),
      accountNumber: newAccNum.trim().toUpperCase(),
      bankName: newBank.trim() || 'FinFlow Bank',
    });
    setStep('amount');
  }

  function handleContinueToReview(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const num = Number(amountStr);
    if (!Number.isFinite(num) || num <= 0) {
      setError('Please enter an amount greater than 0.');
      return;
    }
    if (sourceAccount && num > sourceAccount.balance) {
      setError('Insufficient balance on the selected source account.');
      return;
    }
    setStep('review');
  }

  async function handleConfirmTransfer() {
    if (!selectedRecipient || !sourceAccount) return;
    setError('');
    setBusy(true);
    try {
      const tx = await api.transfer(token, idempotencyKey, {
        sourceAccountId: sourceAccount.id,
        targetAccountNumber: selectedRecipient.accountNumber,
        amount: Number(amountStr),
        category,
        description: reference || `Transfer to ${selectedRecipient.fullName}`,
      });
      setCompletedTx(tx);
      onCompleted();
      setStep('success');
    } catch (err) {
      setError(
        err instanceof ApiError
          ? `${err.message} (Safe to retry — Idempotency-Key preserved)`
          : 'Network error. You can safely retry with the same Idempotency-Key.'
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="backdrop" role="dialog" aria-modal="true" aria-label="Send Money">
      <div className="modal-card">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {(step === 'add-recipient' || step === 'amount' || step === 'review') && (
              <button
                className="icon-btn"
                onClick={() => {
                  setError('');
                  if (step === 'add-recipient' || step === 'amount') setStep('select-recipient');
                  else if (step === 'review') setStep('amount');
                }}
              >
                <ArrowLeft size={16} />
              </button>
            )}
            <h2>
              {step === 'select-recipient' && 'Send Money'}
              {step === 'add-recipient' && 'Add New Recipient'}
              {step === 'amount' && 'Transfer Details'}
              {step === 'review' && 'Review Transfer'}
              {step === 'success' && 'Transfer Successful'}
            </h2>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        {/* STEP 1: Select Recipient */}
        {step === 'select-recipient' && (
          <div>
            <div className="search-box" style={{ width: '100%', marginBottom: 16 }}>
              <Search size={16} />
              <input
                placeholder="Search by name or account number..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--muted)' }}>RECENT RECIPIENTS</span>
              <button
                type="button"
                className="btn"
                style={{ minHeight: 34, padding: '0 12px', fontSize: '0.8rem' }}
                onClick={() => setStep('add-recipient')}
              >
                <UserPlus size={14} /> Add New Recipient
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {filteredRecipients.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className="quick-action-row"
                  style={{ border: '1px solid var(--border)', padding: '12px 14px' }}
                  onClick={() => {
                    setSelectedRecipient({
                      fullName: r.fullName,
                      accountNumber: r.accountNumber,
                      bankName: r.bankName,
                    });
                    setStep('amount');
                  }}
                >
                  <span className="quick-action-left">
                    <span className="avatar" style={{ width: 38, height: 38 }}>
                      {r.fullName.slice(0, 2).toUpperCase()}
                    </span>
                    <span>
                      <strong style={{ display: 'block', fontSize: '0.9rem' }}>
                        {r.fullName} {r.nickname ? `(${r.nickname})` : ''}
                      </strong>
                      <span style={{ fontSize: '0.77rem', color: 'var(--muted)' }}>
                        {r.bankName} • {r.accountNumber}
                      </span>
                    </span>
                  </span>
                  <ArrowRight size={16} color="var(--muted)" />
                </button>
              ))}
              {filteredRecipients.length === 0 && (
                <p className="page-subtitle" style={{ textAlign: 'center', padding: '18px 0' }}>
                  No saved recipients match. Click &ldquo;Add New Recipient&rdquo; to enter an account number.
                </p>
              )}
            </div>
          </div>
        )}

        {/* STEP 2: Add New Recipient */}
        {step === 'add-recipient' && (
          <form onSubmit={handleAddRecipient}>
            <div className="field">
              <label>Recipient Full Name</label>
              <input required placeholder="e.g. Sarah Williams" value={newName} onChange={(e) => setNewName(e.target.value)} />
            </div>
            <div className="field">
              <label>Account Number</label>
              <input required placeholder="e.g. FF-USD-4582-01" value={newAccNum} onChange={(e) => setNewAccNum(e.target.value)} />
            </div>
            <div className="field">
              <label>Bank Name / Network</label>
              <input placeholder="e.g. FinFlow Bank" value={newBank} onChange={(e) => setNewBank(e.target.value)} />
            </div>
            <div className="field">
              <label>Nickname (Optional)</label>
              <input placeholder="e.g. Landlord" value={newNick} onChange={(e) => setNewNick(e.target.value)} />
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.86rem', marginBottom: 18 }}>
              <input type="checkbox" checked={saveRecipient} onChange={(e) => setSaveRecipient(e.target.checked)} />
              Save to my recipients
            </label>
            <button type="submit" className="btn btn-forest" disabled={busy} style={{ width: '100%', minHeight: 44 }}>
              Continue <ArrowRight size={16} />
            </button>
          </form>
        )}

        {/* STEP 3: Input Amount */}
        {step === 'amount' && selectedRecipient && sourceAccount && (
          <form onSubmit={handleContinueToReview}>
            <div style={{ padding: '12px 14px', borderRadius: 12, background: '#f8fafc', border: '1px solid var(--border)', marginBottom: 16 }}>
              <strong style={{ display: 'block', fontSize: '0.92rem' }}>{selectedRecipient.fullName}</strong>
              <span style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
                {selectedRecipient.bankName} • {selectedRecipient.accountNumber}
              </span>
            </div>

            <div className="field">
              <label>From Account</label>
              <select value={sourceAccountId} onChange={(e) => setSourceAccountId(e.target.value)}>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.currency}) — Avail: {formatMoney(a.balance, a.currency)}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label>Amount ({sourceAccount.currency})</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                placeholder="500.00"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Category</label>
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div className="field">
              <label>Reference</label>
              <input placeholder="What's this for?" value={reference} onChange={(e) => setReference(e.target.value)} />
            </div>

            <button type="submit" className="btn btn-forest" style={{ width: '100%', minHeight: 44 }}>
              Review Transfer <ArrowRight size={16} />
            </button>
          </form>
        )}

        {/* STEP 4: Review Transfer */}
        {step === 'review' && selectedRecipient && sourceAccount && (
          <div>
            <div style={{ textAlign: 'center', padding: '14px 0 18px', borderBottom: '1px solid var(--border)', marginBottom: 16 }}>
              <div style={{ fontSize: '0.84rem', color: 'var(--muted)' }}>Sending to {selectedRecipient.fullName}</div>
              <div className="tabular" style={{ fontSize: '2.1rem', fontWeight: 800, marginTop: 4 }}>
                {formatMoney(Number(amountStr), sourceAccount.currency)}
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: '0.88rem', marginBottom: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>From</span>
                <strong>{sourceAccount.name} ({formatMoney(sourceAccount.balance, sourceAccount.currency)})</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>To</span>
                <strong>{selectedRecipient.accountNumber}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>Category</span>
                <strong>{category}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>Fee</span>
                <strong style={{ color: 'var(--positive)' }}>{formatMoney(0, sourceAccount.currency)}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                <span style={{ color: 'var(--muted)' }}>Total to deduct</span>
                <strong className="tabular">{formatMoney(Number(amountStr), sourceAccount.currency)}</strong>
              </div>
            </div>

            <p style={{ fontSize: '0.76rem', color: 'var(--muted)', marginBottom: 16 }}>
              Protected by deterministic row locking and <code>Idempotency-Key: {idempotencyKey.slice(0, 18)}…</code>
            </p>

            <button
              className="btn btn-forest"
              disabled={busy}
              style={{ width: '100%', minHeight: 46 }}
              onClick={handleConfirmTransfer}
            >
              {busy ? 'Processing Atomic Transfer...' : 'Confirm & Send Money'}
            </button>
          </div>
        )}

        {/* STEP 5: Transfer Successful */}
        {step === 'success' && completedTx && (
          <div style={{ textAlign: 'center' }}>
            <div style={{ display: 'inline-grid', placeItems: 'center', width: 56, height: 56, borderRadius: '50%', background: '#dcfce7', color: '#15803d', marginBottom: 12 }}>
              <CheckCircle2 size={30} />
            </div>
            <h3 style={{ margin: '0 0 6px', fontSize: '1.25rem' }}>
              Sent {formatMoney(completedTx.amount, completedTx.currency)}
            </h3>
            <p style={{ margin: '0 0 20px', color: 'var(--muted)', fontSize: '0.88rem' }}>
              Funds are now available in {completedTx.counterpartyName}&apos;s account.
            </p>

            <div style={{ background: '#f8fafc', borderRadius: 14, padding: 16, textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 10, fontSize: '0.85rem', marginBottom: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>Transaction ID</span>
                <strong className="tabular">#{completedTx.referenceCode}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>Date</span>
                <strong>{formatDateTime(completedTx.createdAt)}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>Status</span>
                <span className="status-dot SUCCEEDED">Completed</span>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
              <button
                className="btn"
                style={{ flex: 1 }}
                onClick={() => {
                  setIdempotencyKey(createIdempotencyKey('trf'));
                  setAmountStr('');
                  setReference('');
                  setStep('select-recipient');
                }}
              >
                Send Another
              </button>
              <button className="btn btn-forest" style={{ flex: 1 }} onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
