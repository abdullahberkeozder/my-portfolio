import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Plus,
  Snowflake,
  Wifi,
  X,
} from 'lucide-react';
import { api, ApiError, formatMoney } from '../../lib/api';
import type { Account, BankCard } from '../../lib/types';

interface Props {
  token: string;
  accounts: Account[];
  refreshTick: number;
  onRefresh: () => void;
}

export default function CardsPage({ token, accounts, refreshTick, onRefresh }: Props) {
  const [cards, setCards] = useState<BankCard[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [showCvv, setShowCvv] = useState(false);
  const [copied, setCopied] = useState(false);
  const [atmDraft, setAtmDraft] = useState(0);
  const [purchaseDraft, setPurchaseDraft] = useState(0);
  const [toast, setToast] = useState('');

  // Modals
  const [showRequestCard, setShowRequestCard] = useState(false);
  const [showChangePin, setShowChangePin] = useState(false);
  const [showReportLost, setShowReportLost] = useState(false);

  useEffect(() => {
    let active = true;
    api.listCards(token).then((list) => {
      if (!active) return;
      setCards(list);
      const current = list.find((c) => c.id === selectedId) ?? list[0];
      if (current) {
        setSelectedId(current.id);
        setAtmDraft(current.dailyAtmLimit);
        setPurchaseDraft(current.dailyPurchaseLimit);
      }
    });
    return () => {
      active = false;
    };
  }, [token, refreshTick]);

  const activeCard = cards.find((c) => c.id === selectedId) ?? cards[0] ?? null;

  useEffect(() => {
    if (activeCard) {
      setAtmDraft(activeCard.dailyAtmLimit);
      setPurchaseDraft(activeCard.dailyPurchaseLimit);
      setShowCvv(false);
    }
  }, [activeCard?.id]);

  function flash(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(''), 2800);
  }

  async function toggleControl(field: 'frozen' | 'internationalEnabled' | 'contactlessEnabled') {
    if (!activeCard) return;
    const next = !activeCard[field];
    await api.updateCardControls(token, activeCard.id, { [field]: next });
    onRefresh();
    if (field === 'frozen') {
      flash(next ? `Card (•••• ${activeCard.last4}) has been frozen.` : `Card (•••• ${activeCard.last4}) is active again.`);
    }
  }

  async function commitLimits(nextAtm: number, nextPurchase: number) {
    if (!activeCard) return;
    await api.updateCardControls(token, activeCard.id, {
      dailyAtmLimit: nextAtm,
      dailyPurchaseLimit: nextPurchase,
    });
    onRefresh();
    flash('Spending limits updated immediately.');
  }

  async function handleReportLost() {
    if (!activeCard) return;
    await api.reportCardLost(token, activeCard.id);
    setShowReportLost(false);
    onRefresh();
    flash('Card permanently blocked and marked for replacement.');
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>My Cards</h1>
          <p className="page-subtitle">Manage physical and virtual cards, security toggles, and real-time spending limits.</p>
        </div>
        <button className="btn btn-dark" onClick={() => setShowRequestCard(true)}>
          <Plus size={16} /> Request New Card
        </button>
      </div>

      {toast && <div className="alert alert-success">{toast}</div>}

      {/* Card Carousel */}
      <section className="card" style={{ padding: '20px 22px' }}>
        {cards.length === 0 ? (
          <p className="page-subtitle">No active cards yet. Click &ldquo;Request New Card&rdquo; to issue one.</p>
        ) : (
          <>
            <div className="cards-carousel">
              {cards.map((card) => (
                <div
                  key={card.id}
                  className={`bank-card ${card.theme} ${card.id === activeCard?.id ? 'selected' : ''} ${card.frozen ? 'frozen' : ''}`}
                  onClick={() => setSelectedId(card.id)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontWeight: 600, fontSize: '0.92rem' }}>
                      {card.label}
                      {card.frozen && (
                        <span style={{ marginLeft: 8, padding: '2px 8px', borderRadius: 999, background: '#ef4444', fontSize: '0.7rem' }}>
                          FROZEN
                        </span>
                      )}
                    </span>
                    <Wifi size={18} style={{ transform: 'rotate(90deg)', opacity: 0.85 }} />
                  </div>

                  {card.cardType === 'PHYSICAL' && <div className="card-chip" style={{ marginTop: 10 }} />}

                  <div className="card-number tabular">{card.maskedNumber}</div>

                  <div className="card-footer-meta">
                    <div>
                      CARD HOLDER
                      <strong>{card.holderName}</strong>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <strong style={{ fontSize: '1.05rem', fontStyle: 'italic' }}>{card.network}</strong>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'center', gap: 6, marginTop: 4 }}>
              {cards.map((c) => (
                <button
                  key={c.id}
                  aria-label={`Select ${c.label}`}
                  onClick={() => setSelectedId(c.id)}
                  style={{
                    width: c.id === activeCard?.id ? 20 : 7,
                    height: 6,
                    borderRadius: 999,
                    border: 0,
                    background: c.id === activeCard?.id ? '#0f172a' : '#cbd5e1',
                    transition: 'width 0.15s ease',
                  }}
                />
              ))}
            </div>
          </>
        )}
      </section>

      {activeCard && (
        <>
          {/* 3 Quick Security Toggles */}
          <div className="toggle-grid-3">
            <div className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 18px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div className="quick-icon" style={{ background: '#e0edff', color: '#2563eb' }}>
                  <Snowflake size={18} />
                </div>
                <div>
                  <strong style={{ display: 'block', fontSize: '0.9rem' }}>Freeze Card</strong>
                  <span style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>Temporary lock</span>
                </div>
              </div>
              <button
                type="button"
                aria-label="Toggle Freeze Card"
                className={`toggle-switch ${activeCard.frozen ? 'on' : ''}`}
                onClick={() => toggleControl('frozen')}
              />
            </div>

            <div className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 18px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div className="quick-icon" style={{ background: '#f3e8ff', color: '#7e22ce' }}>
                  <Globe size={18} />
                </div>
                <div>
                  <strong style={{ display: 'block', fontSize: '0.9rem' }}>International</strong>
                  <span style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>Allow global payments</span>
                </div>
              </div>
              <button
                type="button"
                aria-label="Toggle International"
                className={`toggle-switch ${activeCard.internationalEnabled ? 'on' : ''}`}
                onClick={() => toggleControl('internationalEnabled')}
              />
            </div>

            <div className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 18px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div className="quick-icon" style={{ background: '#ffedd5', color: '#c2410c' }}>
                  <Wifi size={18} style={{ transform: 'rotate(90deg)' }} />
                </div>
                <div>
                  <strong style={{ display: 'block', fontSize: '0.9rem' }}>Contactless</strong>
                  <span style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>Tap to pay</span>
                </div>
              </div>
              <button
                type="button"
                aria-label="Toggle Contactless"
                className={`toggle-switch ${activeCard.contactlessEnabled ? 'on' : ''}`}
                onClick={() => toggleControl('contactlessEnabled')}
              />
            </div>
          </div>

          {/* Bottom 2-Column Details + Spending Limits & Security Features */}
          <div className="dash-mid-row">
            <section className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
                <h2 style={{ margin: 0, fontSize: '1.06rem' }}>Card Details</h2>
                <span className="pill pill-other">{activeCard.accountName}</span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div>
                  <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--muted)', letterSpacing: '0.04em' }}>CARD NUMBER</div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                    <strong className="tabular" style={{ fontSize: '1rem', letterSpacing: '0.06em' }}>{activeCard.maskedNumber}</strong>
                    <button
                      className="icon-btn"
                      title="Copy masked number"
                      onClick={() => {
                        navigator.clipboard?.writeText(activeCard.maskedNumber).catch(() => {});
                        setCopied(true);
                        setTimeout(() => setCopied(false), 1500);
                      }}
                    >
                      {copied ? <Check size={15} /> : <Copy size={15} />}
                    </button>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                  <div>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--muted)' }}>EXPIRY DATE</div>
                    <strong className="tabular" style={{ display: 'block', marginTop: 4 }}>{activeCard.expiryDate}</strong>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--muted)' }}>CVV</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                      <strong className="tabular">{showCvv ? activeCard.cvvCode : '•••'}</strong>
                      <button
                        type="button"
                        onClick={() => setShowCvv(!showCvv)}
                        style={{ border: 0, background: 'none', color: 'var(--muted)', padding: 0 }}
                        aria-label="Toggle CVV visibility"
                      >
                        {showCvv ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </div>
                </div>

                <div style={{ paddingTop: 14, borderTop: '1px solid var(--border)' }}>
                  <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--muted)' }}>BILLING ADDRESS</div>
                  <p style={{ margin: '4px 0 0', fontSize: '0.88rem', lineHeight: 1.5 }}>
                    {activeCard.billingAddress || 'No billing address on file'}
                  </p>
                </div>
              </div>
            </section>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <section className="card">
                <h2 style={{ margin: '0 0 16px', fontSize: '1.06rem' }}>Spending Limits</h2>

                <div style={{ marginBottom: 18 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem', marginBottom: 8 }}>
                    <span>Daily ATM Withdrawal</span>
                    <span className="tabular">
                      <strong>{formatMoney(atmDraft, activeCard.currency)}</strong>{' '}
                      <span style={{ color: 'var(--muted)' }}>/ {formatMoney(activeCard.dailyAtmMax, activeCard.currency)}</span>
                    </span>
                  </div>
                  <input
                    type="range"
                    className="limit-slider"
                    min={0}
                    max={activeCard.dailyAtmMax}
                    step={50}
                    value={atmDraft}
                    onChange={(e) => setAtmDraft(Number(e.target.value))}
                    onMouseUp={() => commitLimits(atmDraft, purchaseDraft)}
                    onTouchEnd={() => commitLimits(atmDraft, purchaseDraft)}
                  />
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem', marginBottom: 8 }}>
                    <span>Daily Purchase Limit</span>
                    <span className="tabular">
                      <strong>{formatMoney(purchaseDraft, activeCard.currency)}</strong>{' '}
                      <span style={{ color: 'var(--muted)' }}>/ {formatMoney(activeCard.dailyPurchaseMax, activeCard.currency)}</span>
                    </span>
                  </div>
                  <input
                    type="range"
                    className="limit-slider"
                    min={0}
                    max={activeCard.dailyPurchaseMax}
                    step={100}
                    value={purchaseDraft}
                    onChange={(e) => setPurchaseDraft(Number(e.target.value))}
                    onMouseUp={() => commitLimits(atmDraft, purchaseDraft)}
                    onTouchEnd={() => commitLimits(atmDraft, purchaseDraft)}
                  />
                </div>
              </section>

              <section className="card" style={{ padding: '18px 16px' }}>
                <h2 style={{ margin: '0 8px 10px', fontSize: '1.02rem' }}>Security Features</h2>

                <button className="quick-action-row" onClick={() => setShowChangePin(true)}>
                  <span className="quick-action-left">
                    <KeyRound size={17} color="var(--muted)" />
                    <strong style={{ fontSize: '0.88rem' }}>Change PIN</strong>
                  </span>
                  <ArrowRight size={15} color="var(--muted)" />
                </button>

                <button className="quick-action-row" onClick={() => setShowReportLost(true)}>
                  <span className="quick-action-left">
                    <AlertTriangle size={17} color="var(--danger)" />
                    <strong style={{ fontSize: '0.88rem', color: 'var(--danger)' }}>Report Lost or Stolen</strong>
                  </span>
                  <ArrowRight size={15} color="var(--muted)" />
                </button>
              </section>
            </div>
          </div>
        </>
      )}

      {/* 3-Step Change PIN Modal */}
      {showChangePin && activeCard && (
        <ChangePinModal
          token={token}
          card={activeCard}
          onClose={() => setShowChangePin(false)}
        />
      )}

      {/* 3-Step Request New Card Modal */}
      {showRequestCard && (
        <RequestCardWizardModal
          token={token}
          accounts={accounts}
          onCreated={(created) => {
            setSelectedId(created.id);
            onRefresh();
            setShowRequestCard(false);
            flash(`New ${created.label} (•••• ${created.last4}) issued.`);
          }}
          onClose={() => setShowRequestCard(false)}
        />
      )}

      {/* Report Lost Modal */}
      {showReportLost && activeCard && (
        <div className="backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div className="modal-header">
              <h2>Report Lost or Stolen?</h2>
              <button className="icon-btn" onClick={() => setShowReportLost(false)}><X size={16} /></button>
            </div>
            <p style={{ color: 'var(--muted)', marginTop: 0, lineHeight: 1.55 }}>
              This will permanently block <strong>{activeCard.label} (•••• {activeCard.last4})</strong> to prevent unauthorized transactions.
            </p>
            <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
              <button className="btn" style={{ flex: 1 }} onClick={() => setShowReportLost(false)}>Cancel</button>
              <button className="btn btn-danger" style={{ flex: 1 }} onClick={handleReportLost}>Block Permanently</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ChangePinModal({ token, card, onClose }: { token: string; card: BankCard; onClose: () => void }) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submitPin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!/^\d{4}$/.test(pin)) {
      setError('PIN must be 4 numeric digits.');
      return;
    }
    if (pin !== confirmPin) {
      setError('PINs do not match.');
      return;
    }
    setBusy(true);
    try {
      await api.changeCardPin(token, card.id, password, pin);
      setStep(3);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update PIN.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="backdrop" role="dialog" aria-modal="true">
      <div className="modal-card">
        <div className="modal-header">
          <h2>
            {step === 1 && 'Verify Identity'}
            {step === 2 && 'Set New 4-Digit PIN'}
            {step === 3 && 'PIN Updated Successfully'}
          </h2>
          <button className="icon-btn" onClick={onClose}><X size={16} /></button>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        {step === 1 && (
          <div>
            <p style={{ color: 'var(--muted)', marginTop: 0 }}>
              For your security, enter your account password to update the PIN for <strong>•••• {card.last4}</strong>.
            </p>
            <div className="field">
              <label>Account Password</label>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
            </div>
            <button className="btn btn-forest" style={{ width: '100%', minHeight: 44 }} disabled={!password} onClick={() => setStep(2)}>
              Continue <ArrowRight size={16} />
            </button>
          </div>
        )}

        {step === 2 && (
          <form onSubmit={submitPin}>
            <div className="field">
              <label>New 4-Digit PIN</label>
              <input type="password" maxLength={4} pattern="\d{4}" required value={pin} onChange={(e) => setPin(e.target.value)} placeholder="••••" />
            </div>
            <div className="field">
              <label>Confirm New PIN</label>
              <input type="password" maxLength={4} pattern="\d{4}" required value={confirmPin} onChange={(e) => setConfirmPin(e.target.value)} placeholder="••••" />
            </div>
            <button type="submit" className="btn btn-forest" disabled={busy} style={{ width: '100%', minHeight: 44 }}>
              {busy ? 'Updating PIN...' : 'Update PIN'}
            </button>
          </form>
        )}

        {step === 3 && (
          <div style={{ textAlign: 'center' }}>
            <div style={{ display: 'inline-grid', placeItems: 'center', width: 54, height: 54, borderRadius: '50%', background: '#dcfce7', color: '#15803d', marginBottom: 12 }}>
              <CheckCircle2 size={28} />
            </div>
            <p style={{ color: 'var(--muted)', marginBottom: 20 }}>
              Your new PIN is now active for <strong>{card.label} (•••• {card.last4})</strong>.
            </p>
            <button className="btn btn-forest" style={{ width: '100%' }} onClick={onClose}>Done</button>
          </div>
        )}
      </div>
    </div>
  );
}

function RequestCardWizardModal({
  token,
  accounts,
  onCreated,
  onClose,
}: {
  token: string;
  accounts: Account[];
  onCreated: (card: BankCard) => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [cardType, setCardType] = useState<'PHYSICAL' | 'VIRTUAL'>('PHYSICAL');
  const [theme, setTheme] = useState('OBSIDIAN');
  const [label, setLabel] = useState('Premium Metal Debit');
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '');
  const [holderName, setHolderName] = useState('Alex Johnson');
  const [deliveryAddress, setDeliveryAddress] = useState('1245 Market Street, Suite 400, San Francisco, CA 94103');
  const [createdCard, setCreatedCard] = useState<BankCard | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleOrder() {
    setError('');
    setBusy(true);
    try {
      const c = await api.requestCard(token, {
        accountId,
        cardType,
        label,
        theme,
        holderName,
        deliveryAddress,
      });
      setCreatedCard(c);
      setStep(3);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not issue card.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="backdrop" role="dialog" aria-modal="true" aria-label="Request New Card">
      <div className="modal-card">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {step === 2 && (
              <button className="icon-btn" onClick={() => setStep(1)}><ArrowLeft size={16} /></button>
            )}
            <div>
              <h2>
                {step === 1 && 'Choose Your New Card'}
                {step === 2 && 'Personalize & Delivery'}
                {step === 3 && 'Your New Card is Ready!'}
              </h2>
              <span style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>Step {step} of 3</span>
            </div>
          </div>
          <button className="icon-btn" onClick={onClose}><X size={16} /></button>
        </div>

        <div className="step-indicator">
          <div className={`step-pill ${step >= 1 ? 'active' : ''}`} />
          <div className={`step-pill ${step >= 2 ? 'active' : ''}`} />
          <div className={`step-pill ${step >= 3 ? 'active' : ''}`} />
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        {step === 1 && (
          <div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 18 }}>
              <button
                type="button"
                className="settings-row"
                style={{ borderColor: cardType === 'PHYSICAL' ? 'var(--forest-800)' : undefined, boxShadow: 'none' }}
                onClick={() => {
                  setCardType('PHYSICAL');
                  setLabel('Premium Metal Debit');
                  setTheme('OBSIDIAN');
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <CreditCard size={20} color="var(--forest-800)" />
                  <div>
                    <strong>Physical Metal Card</strong>
                    <div style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>Contactless Visa Debit delivered in 2-3 days</div>
                  </div>
                </div>
              </button>

              <button
                type="button"
                className="settings-row"
                style={{ borderColor: cardType === 'VIRTUAL' ? 'var(--forest-800)' : undefined, boxShadow: 'none' }}
                onClick={() => {
                  setCardType('VIRTUAL');
                  setLabel('Virtual Shopping Card');
                  setTheme('INDIGO');
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <CreditCard size={20} color="#4f46e5" />
                  <div>
                    <strong>Instant Virtual Card</strong>
                    <div style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>Ready immediately for online &amp; Apple Pay checkout</div>
                  </div>
                </div>
              </button>
            </div>

            <button className="btn btn-forest" style={{ width: '100%', minHeight: 44 }} onClick={() => setStep(2)}>
              Continue <ArrowRight size={16} />
            </button>
          </div>
        )}

        {step === 2 && (
          <div>
            <div className="field">
              <label>Linked Account</label>
              <select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Card Label</label>
              <input value={label} onChange={(e) => setLabel(e.target.value)} />
            </div>
            <div className="field">
              <label>Name on Card</label>
              <input value={holderName} onChange={(e) => setHolderName(e.target.value)} />
            </div>
            <div className="field">
              <label>Card Finish</label>
              <select value={theme} onChange={(e) => setTheme(e.target.value)}>
                <option value="OBSIDIAN">Obsidian Metal</option>
                <option value="EMERALD">FinFlow Emerald</option>
                <option value="INDIGO">Indigo Virtual</option>
              </select>
            </div>
            {cardType === 'PHYSICAL' && (
              <div className="field">
                <label>Delivery Address</label>
                <input value={deliveryAddress} onChange={(e) => setDeliveryAddress(e.target.value)} />
              </div>
            )}
            <button className="btn btn-forest" disabled={busy} style={{ width: '100%', minHeight: 44 }} onClick={handleOrder}>
              {busy ? 'Issuing Card...' : 'Confirm & Issue Card'}
            </button>
          </div>
        )}

        {step === 3 && createdCard && (
          <div style={{ textAlign: 'center' }}>
            <div style={{ display: 'inline-grid', placeItems: 'center', width: 54, height: 54, borderRadius: '50%', background: '#dcfce7', color: '#15803d', marginBottom: 12 }}>
              <CheckCircle2 size={28} />
            </div>
            <p style={{ color: 'var(--muted)', marginBottom: 16 }}>
              <strong>{createdCard.label}</strong> ({createdCard.maskedNumber}) is now active on your account.
            </p>
            <button className="btn btn-forest" style={{ width: '100%' }} onClick={() => onCreated(createdCard)}>
              View My Cards
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
