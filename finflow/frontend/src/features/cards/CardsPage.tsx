import React, { useCallback, useEffect, useState } from 'react';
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
  MapPin,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Snowflake,
  Wifi,
  X,
} from 'lucide-react';
import { useToast } from '../../components/Toast';
import { api, ApiError, formatMoney } from '../../lib/api';
import type { Account, BankCard } from '../../lib/types';

interface Props {
  token: string;
  accounts: Account[];
  refreshTick: number;
  onRefresh: () => void;
  userFullName?: string;
}

export default function CardsPage({
  token,
  accounts,
  refreshTick,
  onRefresh,
  userFullName = 'Card Holder',
}: Props) {
  const toast = useToast();
  const [cards, setCards] = useState<BankCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [showCvv, setShowCvv] = useState(false);
  const [copied, setCopied] = useState(false);
  const [atmDraft, setAtmDraft] = useState(0);
  const [purchaseDraft, setPurchaseDraft] = useState(0);
  const [controlBusy, setControlBusy] = useState(false);
  const [walletCardIds, setWalletCardIds] = useState<Record<string, boolean>>({});

  // Modals
  const [showRequestCard, setShowRequestCard] = useState(false);
  const [showChangePin, setShowChangePin] = useState(false);
  const [showReportLost, setShowReportLost] = useState(false);
  const [reportBusy, setReportBusy] = useState(false);
  const [showEditBilling, setShowEditBilling] = useState(false);
  const [showDigitalCard, setShowDigitalCard] = useState(false);
  const [showWalletModal, setShowWalletModal] = useState(false);

  const loadCards = useCallback(async () => {
    setLoadError('');
    setLoading(true);
    try {
      const list = await api.listCards(token);
      setCards(list);
      const current = list.find((c) => c.id === selectedId) ?? list[0];
      if (current) {
        setSelectedId(current.id);
        setAtmDraft(current.dailyAtmLimit);
        setPurchaseDraft(current.dailyPurchaseLimit);
      }
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : 'Could not load your cards.');
    } finally {
      setLoading(false);
    }
  }, [token, selectedId]);

  useEffect(() => {
    let active = true;
    setLoadError('');
    api
      .listCards(token)
      .then((list) => {
        if (!active) return;
        setCards(list);
        const current = list.find((c) => c.id === selectedId) ?? list[0];
        if (current) {
          setSelectedId(current.id);
          setAtmDraft(current.dailyAtmLimit);
          setPurchaseDraft(current.dailyPurchaseLimit);
        }
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof ApiError ? err.message : 'Could not load your cards.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, refreshTick]);

  const activeCard = cards.find((c) => c.id === selectedId) ?? cards[0] ?? null;
  const isReplaced = activeCard?.status === 'REPLACED';
  const isAddedToWallet = activeCard ? Boolean(walletCardIds[activeCard.id]) : false;

  useEffect(() => {
    if (activeCard) {
      setAtmDraft(activeCard.dailyAtmLimit);
      setPurchaseDraft(activeCard.dailyPurchaseLimit);
      setShowCvv(false);
    }
  }, [activeCard?.id, activeCard?.dailyAtmLimit, activeCard?.dailyPurchaseLimit]);

  // Escape dismissal for Report Lost modal
  useEffect(() => {
    if (!showReportLost) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !reportBusy) setShowReportLost(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showReportLost, reportBusy]);

  function handleCardMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    e.currentTarget.style.setProperty('--mouse-x', `${x.toFixed(1)}%`);
    e.currentTarget.style.setProperty('--mouse-y', `${y.toFixed(1)}%`);
  }

  async function toggleControl(field: 'frozen' | 'internationalEnabled' | 'contactlessEnabled') {
    if (!activeCard || isReplaced || controlBusy) return;
    const next = !activeCard[field];
    setControlBusy(true);
    try {
      const updated = await api.updateCardControls(token, activeCard.id, { [field]: next });
      setCards((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      onRefresh();
      if (field === 'frozen') {
        toast.success(
          next
            ? `Card (•••• ${activeCard.last4}) has been frozen.`
            : `Card (•••• ${activeCard.last4}) is active again.`
        );
      } else if (field === 'internationalEnabled') {
        toast.success(next ? 'International payments enabled.' : 'International payments disabled.');
      } else {
        toast.success(next ? 'Contactless tap-to-pay enabled.' : 'Contactless tap-to-pay disabled.');
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not update card control.');
    } finally {
      setControlBusy(false);
    }
  }

  async function commitLimits(nextAtm: number, nextPurchase: number) {
    if (!activeCard || isReplaced) return;
    if (nextAtm === activeCard.dailyAtmLimit && nextPurchase === activeCard.dailyPurchaseLimit) {
      return;
    }
    const prevAtm = activeCard.dailyAtmLimit;
    const prevPurchase = activeCard.dailyPurchaseLimit;
    try {
      const updated = await api.updateCardControls(token, activeCard.id, {
        dailyAtmLimit: nextAtm,
        dailyPurchaseLimit: nextPurchase,
      });
      setCards((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      onRefresh();
      toast.success('Spending limits updated immediately.');
    } catch (err) {
      setAtmDraft(prevAtm);
      setPurchaseDraft(prevPurchase);
      toast.error(err instanceof ApiError ? err.message : 'Could not update spending limits.');
    }
  }

  async function handleReportLost() {
    if (!activeCard || reportBusy) return;
    setReportBusy(true);
    try {
      await api.reportCardLost(token, activeCard.id);
      setShowReportLost(false);
      onRefresh();
      toast.success('Card permanently blocked and marked for replacement.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not block card.');
    } finally {
      setReportBusy(false);
    }
  }

  function handleCopyMasked(numberText: string) {
    navigator.clipboard?.writeText(numberText).catch(() => {});
    setCopied(true);
    toast.info('Card number copied to clipboard.');
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>My Cards</h1>
          <p className="page-subtitle">Manage physical and virtual cards, security toggles, and real-time spending limits.</p>
        </div>
        <button type="button" className="btn btn-dark" onClick={() => setShowRequestCard(true)}>
          <Plus size={16} /> Request New Card
        </button>
      </div>

      {loadError && (
        <div className="alert alert-error" role="alert" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <span>{loadError}</span>
          <button type="button" className="btn" style={{ minHeight: 32, padding: '0 12px', fontSize: '0.8rem' }} onClick={loadCards}>
            <RefreshCw size={14} /> Retry
          </button>
        </div>
      )}

      {/* Card Carousel */}
      <section className="card" style={{ padding: '20px 22px' }}>
        {loading ? (
          <div className="cards-carousel">
            <div className="skeleton" style={{ minWidth: 330, height: 206, borderRadius: 18 }} />
            <div className="skeleton" style={{ minWidth: 330, height: 206, borderRadius: 18 }} />
          </div>
        ) : cards.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '24px 12px' }}>
            <CreditCard size={30} color="var(--muted)" style={{ marginBottom: 8 }} />
            <p className="page-subtitle" style={{ marginBottom: 14 }}>
              No active cards yet. Issue a physical metal card or instant virtual card in seconds.
            </p>
            <button type="button" className="btn btn-forest" onClick={() => setShowRequestCard(true)}>
              <Plus size={16} /> Request New Card
            </button>
          </div>
        ) : (
          <>
            <div className="cards-carousel">
              {cards.map((card) => {
                const isSelected = card.id === activeCard?.id;
                return (
                  <div
                    key={card.id}
                    role="button"
                    tabIndex={0}
                    aria-pressed={isSelected}
                    aria-label={`${card.label} ending in ${card.last4}${card.frozen ? ', frozen' : ''}${card.status === 'REPLACED' ? ', replaced' : ''}`}
                    className={`bank-card ${card.theme} ${isSelected ? 'selected' : ''} ${card.frozen || card.status === 'REPLACED' ? 'frozen' : ''}`}
                    onClick={() => setSelectedId(card.id)}
                    onMouseMove={handleCardMouseMove}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedId(card.id);
                      }
                    }}
                  >
                    <div className="ff-card-glare" aria-hidden="true" />
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'relative' }}>
                      <span style={{ fontWeight: 600, fontSize: '0.92rem' }}>
                        {card.label}
                        {card.status === 'REPLACED' ? (
                          <span style={{ marginLeft: 8, padding: '2px 8px', borderRadius: 999, background: '#64748b', fontSize: '0.7rem' }}>
                            REPLACED
                          </span>
                        ) : (
                          card.frozen && (
                            <span style={{ marginLeft: 8, padding: '2px 8px', borderRadius: 999, background: '#ef4444', fontSize: '0.7rem' }}>
                              FROZEN
                            </span>
                          )
                        )}
                      </span>
                      <Wifi size={18} style={{ transform: 'rotate(90deg)', opacity: 0.85 }} />
                    </div>

                    {card.cardType === 'PHYSICAL' && <div className="card-chip" style={{ marginTop: 10, position: 'relative' }} />}

                    <div className="card-number tabular" style={{ position: 'relative' }}>{card.maskedNumber}</div>

                    <div className="card-footer-meta" style={{ position: 'relative' }}>
                      <div>
                        CARD HOLDER
                        <strong>{card.holderName}</strong>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <strong style={{ fontSize: '1.05rem', fontStyle: 'italic' }}>{card.network}</strong>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div style={{ display: 'flex', justifyContent: 'center', gap: 6, marginTop: 4 }}>
              {cards.map((c) => (
                <button
                  key={c.id}
                  type="button"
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
          {isReplaced && (
            <div className="alert alert-error" role="alert" style={{ marginTop: 18, marginBottom: 0 }}>
              This card has been permanently replaced. Controls and spending limits are locked for security.
            </div>
          )}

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
                role="switch"
                aria-checked={activeCard.frozen}
                aria-label="Toggle Freeze Card"
                disabled={isReplaced || controlBusy}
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
                role="switch"
                aria-checked={activeCard.internationalEnabled}
                aria-label="Toggle International"
                disabled={isReplaced || controlBusy}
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
                role="switch"
                aria-checked={activeCard.contactlessEnabled}
                aria-label="Toggle Contactless"
                disabled={isReplaced || controlBusy}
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
                      type="button"
                      className="icon-btn"
                      aria-label="Copy card number"
                      title="Copy masked number"
                      onClick={() => handleCopyMasked(activeCard.maskedNumber)}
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
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--muted)' }}>BILLING ADDRESS</div>
                    <button
                      type="button"
                      className="btn"
                      disabled={isReplaced}
                      onClick={() => setShowEditBilling(true)}
                      style={{ minHeight: 28, padding: '0 10px', fontSize: '0.75rem' }}
                    >
                      Change
                    </button>
                  </div>
                  <p style={{ margin: '4px 0 0', fontSize: '0.88rem', lineHeight: 1.5 }}>
                    {activeCard.billingAddress || 'No billing address on file'}
                  </p>
                </div>

                <div style={{ paddingTop: 6 }}>
                  <button
                    type="button"
                    className="btn btn-dark"
                    disabled={isReplaced}
                    onClick={() => setShowWalletModal(true)}
                    style={{ width: '100%', minHeight: 42 }}
                  >
                    <Smartphone size={16} />
                    {isAddedToWallet ? 'Added to Apple Wallet ✓' : '+ Add to Apple Wallet'}
                  </button>
                </div>
              </div>
            </section>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <section className="card">
                <h2 style={{ margin: '0 0 16px', fontSize: '1.06rem' }}>Spending Limits</h2>

                <div style={{ marginBottom: 18 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem', marginBottom: 8 }}>
                    <label htmlFor="atm-limit-slider">Daily ATM Withdrawal</label>
                    <span className="tabular">
                      <strong>{formatMoney(atmDraft, activeCard.currency)}</strong>{' '}
                      <span style={{ color: 'var(--muted)' }}>/ {formatMoney(activeCard.dailyAtmMax, activeCard.currency)}</span>
                    </span>
                  </div>
                  <input
                    id="atm-limit-slider"
                    type="range"
                    className="limit-slider"
                    aria-label="Daily ATM Withdrawal Limit"
                    disabled={isReplaced}
                    min={0}
                    max={activeCard.dailyAtmMax}
                    step={50}
                    value={atmDraft}
                    onChange={(e) => setAtmDraft(Number(e.target.value))}
                    onMouseUp={() => commitLimits(atmDraft, purchaseDraft)}
                    onTouchEnd={() => commitLimits(atmDraft, purchaseDraft)}
                    onKeyUp={() => commitLimits(atmDraft, purchaseDraft)}
                    onBlur={() => commitLimits(atmDraft, purchaseDraft)}
                  />
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem', marginBottom: 8 }}>
                    <label htmlFor="purchase-limit-slider">Daily Purchase Limit</label>
                    <span className="tabular">
                      <strong>{formatMoney(purchaseDraft, activeCard.currency)}</strong>{' '}
                      <span style={{ color: 'var(--muted)' }}>/ {formatMoney(activeCard.dailyPurchaseMax, activeCard.currency)}</span>
                    </span>
                  </div>
                  <input
                    id="purchase-limit-slider"
                    type="range"
                    className="limit-slider"
                    aria-label="Daily Purchase Limit"
                    disabled={isReplaced}
                    min={0}
                    max={activeCard.dailyPurchaseMax}
                    step={100}
                    value={purchaseDraft}
                    onChange={(e) => setPurchaseDraft(Number(e.target.value))}
                    onMouseUp={() => commitLimits(atmDraft, purchaseDraft)}
                    onTouchEnd={() => commitLimits(atmDraft, purchaseDraft)}
                    onKeyUp={() => commitLimits(atmDraft, purchaseDraft)}
                    onBlur={() => commitLimits(atmDraft, purchaseDraft)}
                  />
                </div>
              </section>

              <section className="card" style={{ padding: '18px 16px' }}>
                <h2 style={{ margin: '0 8px 10px', fontSize: '1.02rem' }}>Security Features</h2>

                <button
                  type="button"
                  className="quick-action-row"
                  disabled={isReplaced}
                  onClick={() => setShowChangePin(true)}
                >
                  <span className="quick-action-left">
                    <KeyRound size={17} color="var(--muted)" />
                    <strong style={{ fontSize: '0.88rem' }}>Change PIN</strong>
                  </span>
                  <ArrowRight size={15} color="var(--muted)" />
                </button>

                <button
                  type="button"
                  className="quick-action-row"
                  disabled={isReplaced}
                  onClick={() => setShowReportLost(true)}
                >
                  <span className="quick-action-left">
                    <AlertTriangle size={17} color="var(--danger)" />
                    <strong style={{ fontSize: '0.88rem', color: 'var(--danger)' }}>Report Lost or Stolen</strong>
                  </span>
                  <ArrowRight size={15} color="var(--muted)" />
                </button>

                <button
                  type="button"
                  className="quick-action-row"
                  onClick={() => setShowDigitalCard(true)}
                >
                  <span className="quick-action-left">
                    <CreditCard size={17} color="var(--forest-800)" />
                    <strong style={{ fontSize: '0.88rem' }}>View Digital Card</strong>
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
          onUpdated={() => toast.success(`PIN updated for •••• ${activeCard.last4}.`)}
          onClose={() => setShowChangePin(false)}
        />
      )}

      {/* 3-Step Request New Card Modal */}
      {showRequestCard && (
        <RequestCardWizardModal
          token={token}
          accounts={accounts}
          userFullName={userFullName}
          onCreated={(created) => {
            setSelectedId(created.id);
            onRefresh();
            setShowRequestCard(false);
            toast.success(`New ${created.label} (•••• ${created.last4}) issued.`);
          }}
          onClose={() => setShowRequestCard(false)}
        />
      )}

      {/* Edit Billing Address Modal */}
      {showEditBilling && activeCard && (
        <EditBillingModal
          token={token}
          card={activeCard}
          onSaved={(updated) => {
            setCards((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
            onRefresh();
            setShowEditBilling(false);
            toast.success('Billing address updated.');
          }}
          onClose={() => setShowEditBilling(false)}
        />
      )}

      {/* Digital Card Modal */}
      {showDigitalCard && activeCard && (
        <DigitalCardModal
          card={activeCard}
          onCopy={() => handleCopyMasked(activeCard.maskedNumber)}
          copied={copied}
          onClose={() => setShowDigitalCard(false)}
        />
      )}

      {/* Apple Wallet Provisioning Modal */}
      {showWalletModal && activeCard && (
        <WalletModal
          card={activeCard}
          alreadyAdded={isAddedToWallet}
          onProvisioned={() => {
            setWalletCardIds((prev) => ({ ...prev, [activeCard.id]: true }));
            toast.success(`${activeCard.label} added to Apple Wallet.`);
          }}
          onClose={() => setShowWalletModal(false)}
        />
      )}

      {/* Report Lost Modal */}
      {showReportLost && activeCard && (
        <div
          className="backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Report Lost or Stolen Card"
          onClick={(e) => {
            if (e.target === e.currentTarget && !reportBusy) setShowReportLost(false);
          }}
        >
          <div className="modal-card">
            <div className="modal-header">
              <h2>Report Lost or Stolen?</h2>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close"
                disabled={reportBusy}
                onClick={() => setShowReportLost(false)}
              >
                <X size={16} />
              </button>
            </div>
            <p style={{ color: 'var(--muted)', marginTop: 0, lineHeight: 1.55 }}>
              This will permanently block <strong>{activeCard.label} (•••• {activeCard.last4})</strong> to prevent unauthorized transactions.
            </p>
            <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
              <button
                type="button"
                className="btn"
                style={{ flex: 1 }}
                disabled={reportBusy}
                onClick={() => setShowReportLost(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                style={{ flex: 1 }}
                disabled={reportBusy}
                onClick={handleReportLost}
              >
                {reportBusy ? 'Blocking...' : 'Block Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ChangePinModal({
  token,
  card,
  onUpdated,
  onClose,
}: {
  token: string;
  card: BankCard;
  onUpdated: () => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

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
      onUpdated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update PIN.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Change Card PIN"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="modal-card">
        <div className="modal-header">
          <h2>
            {step === 1 && 'Verify Identity'}
            {step === 2 && 'Set New 4-Digit PIN'}
            {step === 3 && 'PIN Updated Successfully'}
          </h2>
          <button type="button" className="icon-btn" aria-label="Close" disabled={busy} onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {error && <div className="alert alert-error" role="alert">{error}</div>}

        {step === 1 && (
          <div>
            <p style={{ color: 'var(--muted)', marginTop: 0 }}>
              For your security, enter your account password to update the PIN for <strong>•••• {card.last4}</strong>.
            </p>
            <div className="field">
              <label htmlFor="pin-account-password">Account Password</label>
              <input
                id="pin-account-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </div>
            <button
              type="button"
              className="btn btn-forest"
              style={{ width: '100%', minHeight: 44 }}
              disabled={!password}
              onClick={() => setStep(2)}
            >
              Continue <ArrowRight size={16} />
            </button>
          </div>
        )}

        {step === 2 && (
          <form onSubmit={submitPin}>
            <div className="field">
              <label htmlFor="pin-new-input">New 4-Digit PIN</label>
              <input
                id="pin-new-input"
                type="password"
                inputMode="numeric"
                maxLength={4}
                pattern="\d{4}"
                required
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="••••"
              />
            </div>
            <div className="field">
              <label htmlFor="pin-confirm-input">Confirm New PIN</label>
              <input
                id="pin-confirm-input"
                type="password"
                inputMode="numeric"
                maxLength={4}
                pattern="\d{4}"
                required
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value)}
                placeholder="••••"
              />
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
            <button type="button" className="btn btn-forest" style={{ width: '100%' }} onClick={onClose}>
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function RequestCardWizardModal({
  token,
  accounts,
  userFullName,
  onCreated,
  onClose,
}: {
  token: string;
  accounts: Account[];
  userFullName: string;
  onCreated: (card: BankCard) => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [cardType, setCardType] = useState<'PHYSICAL' | 'VIRTUAL'>('PHYSICAL');
  const [theme, setTheme] = useState('OBSIDIAN');
  const [label, setLabel] = useState('Premium Metal Debit');
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '');
  const [holderName, setHolderName] = useState(userFullName || 'Card Holder');
  const [deliveryAddress, setDeliveryAddress] = useState('1245 Market Street, Suite 400, San Francisco, CA 94103');
  const [createdCard, setCreatedCard] = useState<BankCard | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  async function handleOrder() {
    setError('');
    if (!accountId) {
      setError('Please select a linked account.');
      return;
    }
    if (!holderName.trim()) {
      setError('Name on card is required.');
      return;
    }
    setBusy(true);
    try {
      const c = await api.requestCard(token, {
        accountId,
        cardType,
        label: label.trim() || (cardType === 'PHYSICAL' ? 'Premium Metal Debit' : 'Virtual Shopping Card'),
        theme,
        holderName: holderName.trim(),
        deliveryAddress: cardType === 'PHYSICAL' ? deliveryAddress : undefined,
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
    <div
      className="backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Request New Card"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="modal-card">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {step === 2 && (
              <button type="button" className="icon-btn" aria-label="Back to card type" onClick={() => setStep(1)}>
                <ArrowLeft size={16} />
              </button>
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
          <button type="button" className="icon-btn" aria-label="Close" disabled={busy} onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="step-indicator">
          <div className={`step-pill ${step >= 1 ? 'active' : ''}`} />
          <div className={`step-pill ${step >= 2 ? 'active' : ''}`} />
          <div className={`step-pill ${step >= 3 ? 'active' : ''}`} />
        </div>

        {error && <div className="alert alert-error" role="alert">{error}</div>}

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

            <button type="button" className="btn btn-forest" style={{ width: '100%', minHeight: 44 }} onClick={() => setStep(2)}>
              Continue <ArrowRight size={16} />
            </button>
          </div>
        )}

        {step === 2 && (
          <div>
            <div className="field">
              <label htmlFor="req-card-account">Linked Account</label>
              <select id="req-card-account" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="req-card-label">Card Label</label>
              <input id="req-card-label" value={label} onChange={(e) => setLabel(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="req-card-holder">Name on Card</label>
              <input id="req-card-holder" value={holderName} onChange={(e) => setHolderName(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="req-card-theme">Card Finish</label>
              <select id="req-card-theme" value={theme} onChange={(e) => setTheme(e.target.value)}>
                <option value="OBSIDIAN">Obsidian Metal</option>
                <option value="EMERALD">FinFlow Emerald</option>
                <option value="INDIGO">Indigo Virtual</option>
              </select>
            </div>
            {cardType === 'PHYSICAL' && (
              <div className="field">
                <label htmlFor="req-card-address">Delivery Address</label>
                <input id="req-card-address" value={deliveryAddress} onChange={(e) => setDeliveryAddress(e.target.value)} />
              </div>
            )}
            <button type="button" className="btn btn-forest" disabled={busy || accounts.length === 0} style={{ width: '100%', minHeight: 44 }} onClick={handleOrder}>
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
              <strong>{createdCard.label}</strong> (<span className="tabular">{createdCard.maskedNumber}</span>) is now active on your account.
            </p>
            <button type="button" className="btn btn-forest" style={{ width: '100%' }} onClick={() => onCreated(createdCard)}>
              View My Cards
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function EditBillingModal({
  token,
  card,
  onSaved,
  onClose,
}: {
  token: string;
  card: BankCard;
  onSaved: (updated: BankCard) => void;
  onClose: () => void;
}) {
  const [billingAddress, setBillingAddress] = useState(card.billingAddress ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (billingAddress.trim().length < 5) {
      setError('Please enter a complete billing address.');
      return;
    }
    setBusy(true);
    try {
      const updated = await api.updateCardControls(token, card.id, {
        billingAddress: billingAddress.trim(),
      });
      onSaved(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update billing address.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Edit Billing Address"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="modal-card">
        <div className="modal-header">
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <MapPin size={18} color="var(--forest-800)" /> Edit Billing Address
          </h2>
          <button type="button" className="icon-btn" aria-label="Close" disabled={busy} onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {error && <div className="alert alert-error" role="alert">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="edit-billing-address">Billing Address for •••• {card.last4}</label>
            <input
              id="edit-billing-address"
              required
              value={billingAddress}
              placeholder="1245 Market Street, Suite 400, San Francisco, CA 94103"
              onChange={(e) => setBillingAddress(e.target.value)}
            />
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
            <button type="button" className="btn" style={{ flex: 1 }} disabled={busy} onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-forest" style={{ flex: 1 }} disabled={busy}>
              {busy ? 'Saving...' : 'Save Address'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function DigitalCardModal({
  card,
  onCopy,
  copied,
  onClose,
}: {
  card: BankCard;
  onCopy: () => void;
  copied: boolean;
  onClose: () => void;
}) {
  const [revealCvv, setRevealCvv] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const statusLabel = card.status === 'REPLACED' ? 'REPLACED' : card.frozen ? 'FROZEN' : 'ACTIVE';

  return (
    <div
      className="backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Digital Card Details"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card">
        <div className="modal-header">
          <h2>Digital Card</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div
          className={`bank-card ${card.theme} ${card.frozen || card.status === 'REPLACED' ? 'frozen' : ''}`}
          style={{ maxWidth: '100%', minWidth: 'unset', cursor: 'default', marginBottom: 18 }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontWeight: 600, fontSize: '0.92rem' }}>{card.label}</span>
            <span className={`pill ${statusLabel === 'ACTIVE' ? 'pill-income' : 'pill-other'}`} style={{ fontSize: '0.7rem' }}>
              {statusLabel}
            </span>
          </div>
          {card.cardType === 'PHYSICAL' && <div className="card-chip" style={{ marginTop: 10 }} />}
          <div className="card-number tabular">{card.maskedNumber}</div>
          <div className="card-footer-meta">
            <div>
              CARD HOLDER
              <strong>{card.holderName}</strong>
            </div>
            <div>
              EXPIRES
              <strong className="tabular">{card.expiryDate}</strong>
            </div>
            <div style={{ textAlign: 'right' }}>
              <strong style={{ fontSize: '1.05rem', fontStyle: 'italic' }}>{card.network}</strong>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="rule-row">
            <div>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--muted)' }}>CARD NUMBER</div>
              <strong className="tabular" style={{ fontSize: '0.98rem', letterSpacing: '0.06em' }}>{card.maskedNumber}</strong>
            </div>
            <button type="button" className="icon-btn" aria-label="Copy card number" onClick={onCopy}>
              {copied ? <Check size={15} /> : <Copy size={15} />}
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div className="rule-row">
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--muted)' }}>EXPIRY</div>
                <strong className="tabular">{card.expiryDate}</strong>
              </div>
            </div>
            <div className="rule-row">
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--muted)' }}>CVV</div>
                <strong className="tabular">{revealCvv ? card.cvvCode : '•••'}</strong>
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label={revealCvv ? 'Hide CVV' : 'Show CVV'}
                onClick={() => setRevealCvv((v) => !v)}
              >
                {revealCvv ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          <div className="rule-row">
            <div>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--muted)' }}>LINKED ACCOUNT</div>
              <strong>{card.accountName} ({card.currency})</strong>
            </div>
            <span className={`pill ${statusLabel === 'ACTIVE' ? 'pill-income' : 'pill-other'}`}>{statusLabel}</span>
          </div>
        </div>

        <button type="button" className="btn btn-forest" style={{ width: '100%', marginTop: 18 }} onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}

function WalletModal({
  card,
  alreadyAdded,
  onProvisioned,
  onClose,
}: {
  card: BankCard;
  alreadyAdded: boolean;
  onProvisioned: () => void;
  onClose: () => void;
}) {
  const [device, setDevice] = useState<'iphone' | 'watch'>('iphone');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(alreadyAdded);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  function handleProvision() {
    setBusy(true);
    window.setTimeout(() => {
      setBusy(false);
      setDone(true);
      onProvisioned();
    }, 450);
  }

  return (
    <div
      className="backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Add to Apple Wallet"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="modal-card">
        <div className="modal-header">
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Smartphone size={18} color="var(--forest-800)" /> Apple Wallet Provisioning
          </h2>
          <button type="button" className="icon-btn" aria-label="Close" disabled={busy} onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {done ? (
          <div style={{ textAlign: 'center', padding: '10px 0' }}>
            <div style={{ display: 'inline-grid', placeItems: 'center', width: 54, height: 54, borderRadius: '50%', background: '#dcfce7', color: '#15803d', marginBottom: 12 }}>
              <CheckCircle2 size={28} />
            </div>
            <h3 style={{ margin: '0 0 6px' }}>Ready for Apple Pay</h3>
            <p style={{ color: 'var(--muted)', margin: '0 0 18px', lineHeight: 1.5 }}>
              <strong>{card.label} (•••• {card.last4})</strong> is tokenized and active on your {device === 'watch' ? 'Apple Watch' : 'iPhone'}.
            </p>
            <button type="button" className="btn btn-forest" style={{ width: '100%' }} onClick={onClose}>
              Done
            </button>
          </div>
        ) : (
          <div>
            <p style={{ color: 'var(--muted)', marginTop: 0, lineHeight: 1.5 }}>
              Add <strong>{card.label} (•••• {card.last4})</strong> to Apple Wallet for contactless checkout and instant online payments.
            </p>

            <div className="field">
              <label htmlFor="wallet-device-select">Target Device</label>
              <select
                id="wallet-device-select"
                value={device}
                onChange={(e) => setDevice(e.target.value as 'iphone' | 'watch')}
              >
                <option value="iphone">iPhone (Face ID)</option>
                <option value="watch">Apple Watch (Wrist Detection)</option>
              </select>
            </div>

            <div className="rule-row" style={{ marginBottom: 18 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <ShieldCheck size={18} color="var(--forest-800)" />
                <div>
                  <strong style={{ display: 'block', fontSize: '0.86rem' }}>Device Account Number</strong>
                  <span style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>Your actual card number is never shared with merchants</span>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
              <button type="button" className="btn" style={{ flex: 1 }} disabled={busy} onClick={onClose}>
                Cancel
              </button>
              <button type="button" className="btn btn-dark" style={{ flex: 1 }} disabled={busy} onClick={handleProvision}>
                {busy ? 'Provisioning...' : 'Confirm & Add'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
