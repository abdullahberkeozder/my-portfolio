import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Copy,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useToast } from '../../components/Toast';
import { api, ApiError, createIdempotencyKey, formatDateTime, formatMoney } from '../../lib/api';
import type { Account, Currency, Recipient, Transaction } from '../../lib/types';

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
const PRESET_INCREMENTS = [50, 100, 250, 500];

function inferCurrency(accountNumber: string): Currency | null {
  const normalized = accountNumber.trim().toUpperCase();
  if (normalized.startsWith('FF-USD-') || normalized.includes('-USD-')) return 'USD';
  if (normalized.startsWith('FF-TRY-') || normalized.includes('-TRY-')) return 'TRY';
  return null;
}

function stepProgressIndex(step: Step): number {
  switch (step) {
    case 'select-recipient':
    case 'add-recipient':
      return 1;
    case 'amount':
      return 2;
    case 'review':
      return 3;
    case 'success':
      return 4;
  }
}

export default function SendMoneyModal({
  token,
  accounts,
  defaultAccountId,
  recipients,
  onRecipientsChanged,
  onCompleted,
  onClose,
}: Props) {
  const toast = useToast();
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
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [completedTx, setCompletedTx] = useState<Transaction | null>(null);

  const isMutating = busy || deletingId !== null;

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !isMutating) {
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMutating, onClose]);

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

  const recipientCurrency = selectedRecipient ? inferCurrency(selectedRecipient.accountNumber) : null;
  const currencyMismatch =
    Boolean(sourceAccount && recipientCurrency && sourceAccount.currency !== recipientCurrency);
  const sourceInactive = Boolean(sourceAccount && sourceAccount.status !== 'ACTIVE');

  async function handleDeleteRecipient(r: Recipient) {
    setError('');
    setDeletingId(r.id);
    try {
      await api.deleteRecipient(token, r.id);
      onRecipientsChanged();
      toast.success(`Removed ${r.fullName} from recipients`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to remove recipient.');
    } finally {
      setDeletingId(null);
    }
  }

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
        if (!(err instanceof ApiError && err.status === 409)) {
          setError(
            err instanceof ApiError
              ? err.message
              : 'Unable to save recipient. Check your connection and try again.'
          );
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

  function applyIncrement(delta: number) {
    setError('');
    const current = Number(amountStr);
    const base = Number.isFinite(current) && current > 0 ? current : 0;
    const next = Math.round((base + delta) * 100) / 100;
    setAmountStr(String(next));
  }

  function applyMax() {
    if (!sourceAccount) return;
    setError('');
    setAmountStr(sourceAccount.balance.toFixed(2));
  }

  function handleContinueToReview(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!sourceAccount) return;
    if (sourceAccount.status !== 'ACTIVE') {
      setError(`Source account is ${sourceAccount.status.toLowerCase()} and cannot send transfers.`);
      return;
    }
    const num = Number(amountStr);
    if (!Number.isFinite(num) || num <= 0) {
      setError('Please enter an amount greater than 0.');
      return;
    }
    if (num > sourceAccount.balance) {
      setError('Insufficient balance on the selected source account.');
      return;
    }
    setStep('review');
  }

  async function handleConfirmTransfer() {
    if (!selectedRecipient || !sourceAccount) return;
    if (sourceAccount.status !== 'ACTIVE') {
      setError(`Source account is ${sourceAccount.status.toLowerCase()} and cannot send transfers.`);
      return;
    }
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

  function handleCopyReceipt() {
    if (!completedTx) return;
    const lines = [
      'FinFlow Transfer Receipt',
      `Reference: #${completedTx.referenceCode}`,
      `Amount: ${formatMoney(completedTx.amount, completedTx.currency)}`,
      `Recipient: ${completedTx.counterpartyName}`,
      `Date: ${formatDateTime(completedTx.createdAt)}`,
      `Status: ${completedTx.status}`,
    ].join('\n');
    navigator.clipboard?.writeText(lines).catch(() => {});
    toast.success('Transfer receipt copied');
  }

  const activeStepIdx = stepProgressIndex(step);

  return (
    <div
      className="backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Send Money"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isMutating) onClose();
      }}
    >
      <div className="modal-card">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {(step === 'add-recipient' || step === 'amount' || step === 'review') && (
              <button
                type="button"
                className="icon-btn"
                aria-label="Go back"
                disabled={isMutating}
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
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            disabled={isMutating}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <div className="step-indicator" aria-label={`Step ${activeStepIdx} of 4`}>
          {[1, 2, 3, 4].map((idx) => (
            <div key={idx} className={`step-pill ${idx <= activeStepIdx ? 'active' : ''}`} />
          ))}
        </div>

        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}

        {/* STEP 1: Select Recipient */}
        {step === 'select-recipient' && (
          <div>
            <div className="search-box" style={{ width: '100%', marginBottom: 16 }}>
              <Search size={16} className="search-lead" aria-hidden="true" />
              <input
                aria-label="Search recipients by name or account number"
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
                onClick={() => {
                  setError('');
                  setStep('add-recipient');
                }}
              >
                <UserPlus size={14} /> Add New Recipient
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {filteredRecipients.map((r) => {
                const inferred = inferCurrency(r.accountNumber);
                const isDeleting = deletingId === r.id;
                return (
                  <div
                    key={r.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      border: '1px solid var(--border)',
                      borderRadius: 12,
                      padding: '6px 10px 6px 6px',
                      background: '#ffffff',
                    }}
                  >
                    <button
                      type="button"
                      className="quick-action-row"
                      style={{ flex: 1, padding: '6px 8px' }}
                      disabled={isDeleting}
                      onClick={() => {
                        setError('');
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
                          <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.9rem' }}>
                            <span>
                              {r.fullName} {r.nickname ? `(${r.nickname})` : ''}
                            </span>
                            {inferred && (
                              <span
                                className={`pill ${inferred === 'USD' ? 'pill-services' : 'pill-food'}`}
                                style={{ padding: '2px 7px', fontSize: '0.68rem' }}
                              >
                                {inferred}
                              </span>
                            )}
                          </strong>
                          <span style={{ fontSize: '0.77rem', color: 'var(--muted)' }}>
                            {r.bankName} • {r.accountNumber}
                          </span>
                        </span>
                      </span>
                      <ArrowRight size={16} color="var(--muted)" />
                    </button>

                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Delete recipient ${r.fullName}`}
                      title={`Delete ${r.fullName}`}
                      disabled={deletingId !== null}
                      onClick={() => void handleDeleteRecipient(r)}
                      style={{ width: 32, height: 32, color: 'var(--danger)' }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                );
              })}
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
              <label htmlFor="recipient-name">Recipient Full Name</label>
              <input
                id="recipient-name"
                required
                placeholder="e.g. Sarah Williams"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="recipient-account">Account Number</label>
              <input
                id="recipient-account"
                required
                placeholder="e.g. FF-USD-4582-01"
                value={newAccNum}
                onChange={(e) => setNewAccNum(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="recipient-bank">Bank Name / Network</label>
              <input
                id="recipient-bank"
                placeholder="e.g. FinFlow Bank"
                value={newBank}
                onChange={(e) => setNewBank(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="recipient-nick">Nickname (Optional)</label>
              <input
                id="recipient-nick"
                placeholder="e.g. Landlord"
                value={newNick}
                onChange={(e) => setNewNick(e.target.value)}
              />
            </div>
            <label
              htmlFor="save-recipient"
              style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.86rem', marginBottom: 18, cursor: 'pointer' }}
            >
              <input
                id="save-recipient"
                type="checkbox"
                checked={saveRecipient}
                onChange={(e) => setSaveRecipient(e.target.checked)}
              />
              Save to my recipients
            </label>
            <button type="submit" className="btn btn-forest" disabled={busy} style={{ width: '100%', minHeight: 44 }}>
              {busy ? 'Saving...' : 'Continue'} <ArrowRight size={16} />
            </button>
          </form>
        )}

        {/* STEP 3: Input Amount */}
        {step === 'amount' && selectedRecipient && sourceAccount && (
          <form onSubmit={handleContinueToReview}>
            <div style={{ padding: '12px 14px', borderRadius: 12, background: '#f8fafc', border: '1px solid var(--border)', marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <strong style={{ display: 'block', fontSize: '0.92rem' }}>{selectedRecipient.fullName}</strong>
                {recipientCurrency && (
                  <span
                    className={`pill ${recipientCurrency === 'USD' ? 'pill-services' : 'pill-food'}`}
                    style={{ padding: '2px 8px', fontSize: '0.7rem' }}
                  >
                    {recipientCurrency}
                  </span>
                )}
              </div>
              <span style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
                {selectedRecipient.bankName} • {selectedRecipient.accountNumber}
              </span>
            </div>

            <div className="field">
              <label htmlFor="transfer-source">From Account</label>
              <select
                id="transfer-source"
                value={sourceAccountId}
                onChange={(e) => {
                  setError('');
                  setSourceAccountId(e.target.value);
                }}
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.currency}) — Avail: {formatMoney(a.balance, a.currency)}
                    {a.status !== 'ACTIVE' ? ` [${a.status}]` : ''}
                  </option>
                ))}
              </select>
            </div>

            {sourceInactive && (
              <div className="alert alert-error" role="alert" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <AlertTriangle size={16} style={{ flexShrink: 0 }} />
                <span>
                  This account is <strong>{sourceAccount.status}</strong> and cannot send transfers. Select an active account.
                </span>
              </div>
            )}

            {currencyMismatch && recipientCurrency && (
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
                  Currency mismatch: <strong>{sourceAccount.name}</strong> is {sourceAccount.currency}, while{' '}
                  <strong>{selectedRecipient.accountNumber}</strong> is {recipientCurrency}. Choose a {recipientCurrency} source account.
                </span>
              </div>
            )}

            <div className="field">
              <label htmlFor="transfer-amount">Amount ({sourceAccount.currency})</label>
              <input
                id="transfer-amount"
                type="number"
                step="0.01"
                min="0.01"
                required
                placeholder="500.00"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
              />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                {PRESET_INCREMENTS.map((delta) => (
                  <button
                    key={delta}
                    type="button"
                    className="filter-chip tabular"
                    disabled={sourceInactive}
                    onClick={() => applyIncrement(delta)}
                  >
                    +{delta}
                  </button>
                ))}
                <button
                  type="button"
                  className="filter-chip"
                  disabled={sourceInactive || sourceAccount.balance <= 0}
                  onClick={applyMax}
                >
                  Max
                </button>
              </div>
            </div>

            <div className="field">
              <label htmlFor="transfer-category">Category</label>
              <select
                id="transfer-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="transfer-reference">Reference</label>
              <input
                id="transfer-reference"
                placeholder="What's this for?"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
              />
            </div>

            <button
              type="submit"
              className="btn btn-forest"
              disabled={sourceInactive}
              style={{ width: '100%', minHeight: 44 }}
            >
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
                <strong className="tabular">{sourceAccount.name} ({formatMoney(sourceAccount.balance, sourceAccount.currency)})</strong>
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
                <strong className="tabular" style={{ color: 'var(--positive)' }}>{formatMoney(0, sourceAccount.currency)}</strong>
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
              type="button"
              className="btn btn-forest"
              disabled={busy || sourceInactive}
              style={{ width: '100%', minHeight: 46 }}
              onClick={() => void handleConfirmTransfer()}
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
            <h3 className="tabular" style={{ margin: '0 0 6px', fontSize: '1.25rem' }}>
              Sent {formatMoney(completedTx.amount, completedTx.currency)}
            </h3>
            <p style={{ margin: '0 0 20px', color: 'var(--muted)', fontSize: '0.88rem' }}>
              Funds are now available in {completedTx.counterpartyName}&apos;s account.
            </p>

            <div style={{ background: '#f8fafc', borderRadius: 14, padding: 16, textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 10, fontSize: '0.85rem', marginBottom: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>Transaction ID</span>
                <strong className="tabular">#{completedTx.referenceCode}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>Recipient</span>
                <strong>{completedTx.counterpartyName}</strong>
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

            <button
              type="button"
              className="btn"
              style={{ width: '100%', marginBottom: 10 }}
              onClick={handleCopyReceipt}
            >
              <Copy size={15} /> Copy Receipt
            </button>

            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                className="btn"
                style={{ flex: 1 }}
                onClick={() => {
                  setError('');
                  setIdempotencyKey(createIdempotencyKey('trf'));
                  setAmountStr('');
                  setReference('');
                  setStep('select-recipient');
                }}
              >
                Send Another
              </button>
              <button type="button" className="btn btn-forest" style={{ flex: 1 }} onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
