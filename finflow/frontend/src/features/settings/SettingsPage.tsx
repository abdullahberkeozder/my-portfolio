import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Check,
  ChevronRight,
  CreditCard,
  Database,
  Download,
  Eye,
  EyeOff,
  Link2,
  Lock,
  LogOut,
  RefreshCw,
  Shield,
  Snowflake,
  User,
  X,
} from 'lucide-react';
import { useToast } from '../../components/Toast';
import { api, ApiError, formatMoney } from '../../lib/api';
import type { Account, UserProfile } from '../../lib/types';

interface Props {
  token: string;
  onProfileUpdated: (fullName: string) => void;
  onSignOut: () => void;
  accounts?: Account[];
  onRefreshAccounts?: () => void;
  onNavigateToCards?: () => void;
}

type SubView = 'hub' | 'profile' | 'account-status' | 'security' | 'connected-apps' | 'data-privacy';

interface ConnectedIntegration {
  id: string;
  name: string;
  category: string;
  description: string;
  connected: boolean;
  lastSynced: string;
  accentBg: string;
  accentFg: string;
}

const INITIAL_INTEGRATIONS: ConnectedIntegration[] = [
  {
    id: 'apple-pay',
    name: 'Apple Pay',
    category: 'Digital Wallet',
    description: 'Tokenized contactless & Safari checkout across your Apple devices.',
    connected: true,
    lastSynced: 'Synced today',
    accentBg: '#0f172a',
    accentFg: '#ffffff',
  },
  {
    id: 'wise',
    name: 'Wise',
    category: 'Cross-Border FX',
    description: 'Real-time international wire settlement and multi-currency routing.',
    connected: true,
    lastSynced: 'Synced 2 days ago',
    accentBg: '#dcfce7',
    accentFg: '#15803d',
  },
  {
    id: 'plaid',
    name: 'Plaid',
    category: 'Open Banking',
    description: 'Read-only account verification for external brokerage and payroll links.',
    connected: true,
    lastSynced: 'Synced 5 days ago',
    accentBg: '#e0edff',
    accentFg: '#2563eb',
  },
  {
    id: 'stripe',
    name: 'Stripe',
    category: 'Merchant Payouts',
    description: 'Automated invoice settlements and instant business payouts.',
    connected: false,
    lastSynced: 'Not connected',
    accentBg: '#f3e8ff',
    accentFg: '#7e22ce',
  },
];

export default function SettingsPage({
  token,
  onProfileUpdated,
  onSignOut,
  accounts,
  onRefreshAccounts,
  onNavigateToCards,
}: Props) {
  const toast = useToast();
  const [view, setView] = useState<SubView>('hub');
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState('');

  const [localAccounts, setLocalAccounts] = useState<Account[]>([]);
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [accountBusyId, setAccountBusyId] = useState<string | null>(null);
  const [closeAccountTarget, setCloseAccountTarget] = useState<Account | null>(null);

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);

  // Connected Apps state
  const [integrations, setIntegrations] = useState<ConnectedIntegration[]>(INITIAL_INTEGRATIONS);
  const [pendingApp, setPendingApp] = useState<ConnectedIntegration | null>(null);

  // Sign out confirmation modal
  const [showSignOutModal, setShowSignOutModal] = useState(false);

  const loadProfile = useCallback(async () => {
    setProfileError('');
    setProfileLoading(true);
    try {
      const data = await api.getProfile(token);
      setProfile(data);
    } catch (err) {
      setProfileError(err instanceof ApiError ? err.message : 'Could not load profile settings.');
    } finally {
      setProfileLoading(false);
    }
  }, [token]);

  const loadAccountsFallback = useCallback(async () => {
    if (accounts !== undefined) return;
    setAccountsLoading(true);
    try {
      const list = await api.listAccounts(token);
      setLocalAccounts(list);
    } catch {
      // handled gracefully in UI
    } finally {
      setAccountsLoading(false);
    }
  }, [token, accounts]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    loadAccountsFallback();
  }, [loadAccountsFallback]);

  const effectiveAccounts = accounts ?? localAccounts;

  // Escape key handling for modals
  useEffect(() => {
    if (!showSignOutModal && !pendingApp && !closeAccountTarget) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy && !accountBusyId) {
        setShowSignOutModal(false);
        setPendingApp(null);
        setCloseAccountTarget(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showSignOutModal, pendingApp, closeAccountTarget, busy, accountBusyId]);

  function openSubView(next: SubView) {
    setMessage('');
    setError('');
    setView(next);
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const updated = await api.updateProfile(token, profile);
      setProfile(updated);
      onProfileUpdated(updated.fullName);
      setMessage('Profile & preferences saved.');
      toast.success('Profile & preferences saved.');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not update profile.';
      setError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  async function togglePref(
    field: 'emailNotifications' | 'smsAlerts' | 'pushNotifications' | 'twoFactorEnabled' | 'biometricEnabled',
    label: string
  ) {
    if (!profile || busy) return;
    const nextVal = !profile[field];
    setError('');
    setBusy(true);
    try {
      const updated = await api.updateProfile(token, { [field]: nextVal });
      setProfile(updated);
      toast.success(`${label} ${nextVal ? 'enabled' : 'disabled'}.`);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : `Could not update ${label}.`;
      setError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  async function handlePasswordChange(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    try {
      await api.changePassword(token, currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      const okMsg = 'Password updated. Please use your new password on next sign-in.';
      setMessage(okMsg);
      toast.success('Password updated successfully.');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not update password.';
      setError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  async function handleAccountStatusChange(account: Account, nextStatus: 'ACTIVE' | 'FROZEN' | 'CLOSED') {
    if (accountBusyId) return;
    setError('');
    setAccountBusyId(account.id);
    try {
      const updated = await api.updateAccountStatus(token, account.id, nextStatus);
      setLocalAccounts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      onRefreshAccounts?.();
      if (nextStatus === 'FROZEN') {
        toast.info(`${account.name} has been frozen.`);
      } else if (nextStatus === 'ACTIVE') {
        toast.success(`${account.name} is active again.`);
      } else {
        toast.success(`${account.name} has been closed.`);
      }
      setCloseAccountTarget(null);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not update account status.';
      setError(msg);
      toast.error(msg);
    } finally {
      setAccountBusyId(null);
    }
  }

  function handleConfirmIntegrationToggle() {
    if (!pendingApp) return;
    const nextConnected = !pendingApp.connected;
    setIntegrations((prev) =>
      prev.map((app) =>
        app.id === pendingApp.id
          ? {
              ...app,
              connected: nextConnected,
              lastSynced: nextConnected ? 'Connected just now' : 'Not connected',
            }
          : app
      )
    );
    if (nextConnected) {
      toast.success(`${pendingApp.name} connected to your FinFlow account.`);
    } else {
      toast.info(`${pendingApp.name} disconnected.`);
    }
    setPendingApp(null);
  }

  function handleDownloadPersonalData() {
    const payload = {
      exportedAt: new Date().toISOString(),
      appVersion: 'FinFlow v3.1.0',
      profile,
      accounts: effectiveAccounts,
      connectedApps: integrations.filter((i) => i.connected).map((i) => ({
        id: i.id,
        name: i.name,
        category: i.category,
        lastSynced: i.lastSynced,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `finflow-personal-data-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Personal data report downloaded.');
  }

  const connectedCount = integrations.filter((i) => i.connected).length;
  const activeAccountsCount = effectiveAccounts.filter((a) => a.status === 'ACTIVE').length;
  const frozenAccountsCount = effectiveAccounts.filter((a) => a.status === 'FROZEN').length;

  // Password strength calculation
  const pwRules = {
    length: newPassword.length >= 8,
    upper: /[A-Z]/.test(newPassword),
    number: /\d/.test(newPassword),
    special: /[^A-Za-z0-9]/.test(newPassword),
  };
  const pwScore = Object.values(pwRules).filter(Boolean).length;
  const pwColor =
    pwScore <= 1 ? '#ef4444' : pwScore === 2 ? '#f59e0b' : pwScore === 3 ? '#0d9488' : '#15803d';

  return (
    <>
      {view === 'hub' && (
        <div style={{ maxWidth: 860 }}>
          <div className="page-header">
            <div>
              <h1>Settings</h1>
              <p className="page-subtitle">Manage your personal profile, account controls, security, and privacy.</p>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* 1. Profile */}
            <button type="button" className="settings-row" onClick={() => openSubView('profile')}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <div className="quick-icon" style={{ background: '#e0edff', color: '#2563eb' }}>
                  <User size={20} />
                </div>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '1rem' }}>
                    Profile <BadgeCheck size={16} color="#2563eb" />
                  </div>
                  <div style={{ fontSize: '0.84rem', color: 'var(--muted)', marginTop: 2 }}>
                    Personal details, residential address, and notification preferences.
                  </div>
                </div>
              </div>
              <ChevronRight size={18} color="var(--muted)" />
            </button>

            {/* 2. Freeze Card & Account Status */}
            <button type="button" className="settings-row" onClick={() => openSubView('account-status')}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <div className="quick-icon" style={{ background: '#ffedd5', color: '#c2410c' }}>
                  <Snowflake size={20} />
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '1rem' }}>Freeze Card &amp; Account Status</div>
                  <div className="tabular" style={{ fontSize: '0.84rem', color: 'var(--muted)', marginTop: 2 }}>
                    {activeAccountsCount} active{frozenAccountsCount > 0 ? ` • ${frozenAccountsCount} frozen` : ''} • Manage card locks and account status.
                  </div>
                </div>
              </div>
              <ChevronRight size={18} color="var(--muted)" />
            </button>

            {/* 3. Security & Privacy */}
            <button type="button" className="settings-row" onClick={() => openSubView('security')}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <div className="quick-icon" style={{ background: '#f3e8ff', color: '#7e22ce' }}>
                  <Shield size={20} />
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '1rem' }}>Security &amp; Privacy</div>
                  <div style={{ fontSize: '0.84rem', color: 'var(--muted)', marginTop: 2 }}>
                    Password strength, two-factor authentication, and biometric login.
                  </div>
                </div>
              </div>
              <ChevronRight size={18} color="var(--muted)" />
            </button>

            {/* 4. Connected Apps */}
            <button type="button" className="settings-row" onClick={() => openSubView('connected-apps')}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <div className="quick-icon" style={{ background: '#d5f5ec', color: '#0d9488' }}>
                  <Link2 size={20} />
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '1rem' }}>Connected Apps</div>
                  <div className="tabular" style={{ fontSize: '0.84rem', color: 'var(--muted)', marginTop: 2 }}>
                    {connectedCount} connected integrations (Apple Pay, Wise, Plaid, Stripe).
                  </div>
                </div>
              </div>
              <ChevronRight size={18} color="var(--muted)" />
            </button>

            {/* 5. Data & Privacy */}
            <button type="button" className="settings-row" onClick={() => openSubView('data-privacy')}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <div className="quick-icon" style={{ background: '#e2e8f0', color: '#1e293b' }}>
                  <Database size={20} />
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '1rem' }}>Data &amp; Privacy</div>
                  <div style={{ fontSize: '0.84rem', color: 'var(--muted)', marginTop: 2 }}>
                    Download your personal data report (JSON) and review privacy controls.
                  </div>
                </div>
              </div>
              <ChevronRight size={18} color="var(--muted)" />
            </button>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginTop: 32,
              paddingTop: 20,
              borderTop: '1px solid var(--border)',
              flexWrap: 'wrap',
              gap: 12,
            }}
          >
            <div>
              <strong style={{ display: 'block', fontSize: '0.88rem' }}>App Version</strong>
              <span style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>FinFlow v3.1.0</span>
            </div>
            <button
              type="button"
              onClick={() => setShowSignOutModal(true)}
              style={{
                border: 0,
                background: 'none',
                color: 'var(--danger)',
                fontWeight: 700,
                fontSize: '0.88rem',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <LogOut size={15} /> Sign out from all devices
            </button>
          </div>
        </div>
      )}

      {/* SUB-VIEW 1: Profile */}
      {view === 'profile' && (
        <div style={{ maxWidth: 820 }}>
          <div className="page-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <button type="button" className="icon-btn" aria-label="Back to Settings" onClick={() => openSubView('hub')}>
                <ArrowLeft size={16} />
              </button>
              <h1>Profile &amp; Notifications</h1>
            </div>
          </div>

          {message && <div className="alert alert-success">{message}</div>}
          {error && <div className="alert alert-error" role="alert">{error}</div>}

          {profileLoading && !profile ? (
            <div className="card">
              <div className="skeleton" style={{ height: 22, width: 180, marginBottom: 14 }} />
              <div className="skeleton" style={{ height: 44, width: '100%', marginBottom: 12 }} />
              <div className="skeleton" style={{ height: 44, width: '100%' }} />
            </div>
          ) : profileError && !profile ? (
            <div className="card">
              <div className="alert alert-error" role="alert">{profileError}</div>
              <button type="button" className="btn btn-forest" onClick={loadProfile}>
                <RefreshCw size={15} /> Retry
              </button>
            </div>
          ) : (
            profile && (
              <form onSubmit={saveProfile} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                <section className="card">
                  <h2 style={{ margin: '0 0 14px', fontSize: '1.05rem' }}>Personal Information</h2>
                  <div className="dash-mid-row" style={{ gap: 14 }}>
                    <div className="field">
                      <label htmlFor="profile-fullname">Full Name</label>
                      <input
                        id="profile-fullname"
                        value={profile.fullName}
                        onChange={(e) => setProfile({ ...profile, fullName: e.target.value })}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="profile-email">Email Address</label>
                      <input id="profile-email" value={profile.email} disabled />
                    </div>
                    <div className="field">
                      <label htmlFor="profile-phone">Phone Number</label>
                      <input
                        id="profile-phone"
                        value={profile.phone ?? ''}
                        placeholder="+1 (415) 555-0192"
                        onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                      />
                    </div>
                  </div>
                </section>

                <section className="card">
                  <h2 style={{ margin: '0 0 14px', fontSize: '1.05rem' }}>Residential Address</h2>
                  <div className="field">
                    <label htmlFor="profile-street">Street Address</label>
                    <input
                      id="profile-street"
                      value={profile.streetAddress ?? ''}
                      onChange={(e) => setProfile({ ...profile, streetAddress: e.target.value })}
                    />
                  </div>
                  <div className="grid-3-resp">
                    <div className="field">
                      <label htmlFor="profile-city">City</label>
                      <input
                        id="profile-city"
                        value={profile.city ?? ''}
                        onChange={(e) => setProfile({ ...profile, city: e.target.value })}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="profile-state">State / Region</label>
                      <input
                        id="profile-state"
                        value={profile.stateRegion ?? ''}
                        onChange={(e) => setProfile({ ...profile, stateRegion: e.target.value })}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="profile-zip">Zip Code</label>
                      <input
                        id="profile-zip"
                        value={profile.zipCode ?? ''}
                        onChange={(e) => setProfile({ ...profile, zipCode: e.target.value })}
                      />
                    </div>
                  </div>
                </section>

                <section className="card">
                  <h2 style={{ margin: '0 0 14px', fontSize: '1.05rem' }}>Notification Preferences</h2>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div className="rule-row">
                      <div>
                        <strong>Email Notifications</strong>
                        <span style={{ display: 'block', fontSize: '0.76rem', color: 'var(--muted)' }}>
                          Receipts and monthly statements
                        </span>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={profile.emailNotifications}
                        aria-label="Toggle Email Notifications"
                        disabled={busy}
                        className={`toggle-switch ${profile.emailNotifications ? 'on' : ''}`}
                        onClick={() => togglePref('emailNotifications', 'Email Notifications')}
                      />
                    </div>
                    <div className="rule-row">
                      <div>
                        <strong>SMS Alerts</strong>
                        <span style={{ display: 'block', fontSize: '0.76rem', color: 'var(--muted)' }}>
                          Instant transfer security alerts
                        </span>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={profile.smsAlerts}
                        aria-label="Toggle SMS Alerts"
                        disabled={busy}
                        className={`toggle-switch ${profile.smsAlerts ? 'on' : ''}`}
                        onClick={() => togglePref('smsAlerts', 'SMS Alerts')}
                      />
                    </div>
                    <div className="rule-row">
                      <div>
                        <strong>Push Notifications</strong>
                        <span style={{ display: 'block', fontSize: '0.76rem', color: 'var(--muted)' }}>
                          Upcoming payments &amp; goal milestones
                        </span>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={profile.pushNotifications}
                        aria-label="Toggle Push Notifications"
                        disabled={busy}
                        className={`toggle-switch ${profile.pushNotifications ? 'on' : ''}`}
                        onClick={() => togglePref('pushNotifications', 'Push Notifications')}
                      />
                    </div>
                  </div>
                </section>

                <button
                  type="submit"
                  className="btn btn-forest"
                  disabled={busy}
                  style={{ alignSelf: 'flex-start', minHeight: 44, padding: '0 26px' }}
                >
                  {busy ? 'Saving...' : 'Save Profile Changes'}
                </button>
              </form>
            )
          )}
        </div>
      )}

      {/* SUB-VIEW 2: Freeze Card & Account Status */}
      {view === 'account-status' && (
        <div style={{ maxWidth: 820 }}>
          <div className="page-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <button type="button" className="icon-btn" aria-label="Back to Settings" onClick={() => openSubView('hub')}>
                <ArrowLeft size={16} />
              </button>
              <h1>Freeze Card &amp; Account Status</h1>
            </div>
          </div>

          {error && <div className="alert alert-error" role="alert">{error}</div>}

          <section className="card" style={{ marginBottom: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div className="quick-icon" style={{ background: '#e0edff', color: '#2563eb' }}>
                  <CreditCard size={20} />
                </div>
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Card Freeze &amp; Spending Controls</h2>
                  <p className="page-subtitle">Temporarily lock physical or virtual cards, toggle contactless, or adjust limits.</p>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-forest"
                onClick={() => {
                  if (onNavigateToCards) {
                    onNavigateToCards();
                  } else {
                    toast.info('Select "My Cards" from the sidebar to manage individual card controls.');
                  }
                }}
              >
                Manage Cards
              </button>
            </div>
          </section>

          <section className="card">
            <h2 style={{ margin: '0 0 4px', fontSize: '1.05rem' }}>Bank Accounts</h2>
            <p className="page-subtitle" style={{ marginBottom: 16 }}>
              Freeze an account to pause outgoing transfers, or close an eligible zero-balance account.
            </p>

            {accountsLoading && effectiveAccounts.length === 0 ? (
              <div className="skeleton" style={{ height: 76, width: '100%' }} />
            ) : effectiveAccounts.length === 0 ? (
              <p className="page-subtitle">No bank accounts found.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {effectiveAccounts.map((acc) => {
                  const isBusy = accountBusyId === acc.id;
                  const isClosed = acc.status === 'CLOSED';
                  const isFrozen = acc.status === 'FROZEN';
                  return (
                    <div key={acc.id} className="rule-row" style={{ flexWrap: 'wrap' }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <strong>{acc.name}</strong>
                          <span
                            className={`pill ${
                              acc.status === 'ACTIVE' ? 'pill-income' : acc.status === 'FROZEN' ? 'pill-food' : 'pill-other'
                            }`}
                          >
                            {acc.status}
                          </span>
                        </div>
                        <div className="tabular" style={{ fontSize: '0.82rem', color: 'var(--muted)', marginTop: 4 }}>
                          {acc.accountNumber} • Balance: <strong>{formatMoney(acc.balance, acc.currency)}</strong>
                        </div>
                      </div>

                      {!isClosed && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <button
                            type="button"
                            className="btn"
                            disabled={isBusy}
                            style={{ minHeight: 34, padding: '0 14px', fontSize: '0.8rem' }}
                            onClick={() => handleAccountStatusChange(acc, isFrozen ? 'ACTIVE' : 'FROZEN')}
                          >
                            {isBusy ? 'Updating...' : isFrozen ? 'Unfreeze Account' : 'Freeze Account'}
                          </button>

                          {acc.balance === 0 && (
                            <button
                              type="button"
                              className="btn btn-danger"
                              disabled={isBusy}
                              style={{ minHeight: 34, padding: '0 14px', fontSize: '0.8rem' }}
                              onClick={() => setCloseAccountTarget(acc)}
                            >
                              Close Account
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* SUB-VIEW 3: Security & Privacy */}
      {view === 'security' && (
        <div style={{ maxWidth: 720 }}>
          <div className="page-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <button type="button" className="icon-btn" aria-label="Back to Settings" onClick={() => openSubView('hub')}>
                <ArrowLeft size={16} />
              </button>
              <h1>Security &amp; Privacy</h1>
            </div>
          </div>

          {message && <div className="alert alert-success">{message}</div>}
          {error && <div className="alert alert-error" role="alert">{error}</div>}

          {profile && (
            <section className="card" style={{ marginBottom: 20 }}>
              <h2 style={{ margin: '0 0 14px', fontSize: '1.05rem' }}>Account Security</h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="rule-row">
                  <div>
                    <strong>Two-Factor Authentication</strong>
                    <span style={{ display: 'block', fontSize: '0.76rem', color: 'var(--muted)' }}>
                      Secure your account with 2FA
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={profile.twoFactorEnabled}
                    aria-label="Toggle Two-Factor Authentication"
                    disabled={busy}
                    className={`toggle-switch ${profile.twoFactorEnabled ? 'on' : ''}`}
                    onClick={() => togglePref('twoFactorEnabled', 'Two-Factor Authentication')}
                  />
                </div>
                <div className="rule-row">
                  <div>
                    <strong>Biometric Login</strong>
                    <span style={{ display: 'block', fontSize: '0.76rem', color: 'var(--muted)' }}>
                      Use FaceID or TouchID on supported devices
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={profile.biometricEnabled}
                    aria-label="Toggle Biometric Login"
                    disabled={busy}
                    className={`toggle-switch ${profile.biometricEnabled ? 'on' : ''}`}
                    onClick={() => togglePref('biometricEnabled', 'Biometric Login')}
                  />
                </div>
              </div>
            </section>
          )}

          <section className="card">
            <h2 style={{ margin: '0 0 14px', fontSize: '1.05rem', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Lock size={17} /> Change Password
            </h2>
            <form onSubmit={handlePasswordChange}>
              <div className="field">
                <label htmlFor="sec-current-password">Current Password</label>
                <div className="password-wrap">
                  <input
                    id="sec-current-password"
                    type={showCurrentPw ? 'text' : 'password'}
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="password-eye"
                    aria-label={showCurrentPw ? 'Hide current password' : 'Show current password'}
                    onClick={() => setShowCurrentPw((v) => !v)}
                  >
                    {showCurrentPw ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div className="field">
                <label htmlFor="sec-new-password">New Password (min 8 characters)</label>
                <div className="password-wrap">
                  <input
                    id="sec-new-password"
                    type={showNewPw ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="password-eye"
                    aria-label={showNewPw ? 'Hide new password' : 'Show new password'}
                    onClick={() => setShowNewPw((v) => !v)}
                  >
                    {showNewPw ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>

                <div className="strength-bars" aria-label="Password strength meter">
                  {[1, 2, 3, 4].map((seg) => (
                    <div
                      key={seg}
                      className="strength-seg"
                      style={{ background: newPassword && pwScore >= seg ? pwColor : undefined }}
                    />
                  ))}
                </div>

                <div className="strength-checklist">
                  <span className={`strength-check ${pwRules.length ? 'met' : ''}`}>
                    <Check size={13} /> 8+ characters
                  </span>
                  <span className={`strength-check ${pwRules.upper ? 'met' : ''}`}>
                    <Check size={13} /> Uppercase letter
                  </span>
                  <span className={`strength-check ${pwRules.number ? 'met' : ''}`}>
                    <Check size={13} /> Number
                  </span>
                  <span className={`strength-check ${pwRules.special ? 'met' : ''}`}>
                    <Check size={13} /> Special character
                  </span>
                </div>
              </div>

              <button type="submit" className="btn btn-forest" disabled={busy} style={{ minHeight: 44 }}>
                {busy ? 'Updating...' : 'Update Password'}
              </button>
            </form>
          </section>
        </div>
      )}

      {/* SUB-VIEW 4: Connected Apps */}
      {view === 'connected-apps' && (
        <div style={{ maxWidth: 820 }}>
          <div className="page-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <button type="button" className="icon-btn" aria-label="Back to Settings" onClick={() => openSubView('hub')}>
                <ArrowLeft size={16} />
              </button>
              <div>
                <h1>Connected Apps</h1>
                <p className="page-subtitle">Manage third-party wallets, open banking links, and payout partners.</p>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {integrations.map((app) => (
              <div key={app.id} className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 14, flex: '1 1 280px' }}>
                  <div
                    className="quick-icon"
                    style={{ background: app.accentBg, color: app.accentFg, fontWeight: 800, fontSize: '0.95rem' }}
                  >
                    {app.name[0]}
                  </div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '1rem' }}>{app.name}</strong>
                      <span className="pill pill-other">{app.category}</span>
                      <span className={`pill ${app.connected ? 'pill-income' : 'pill-other'}`}>
                        {app.connected ? 'Connected' : 'Not Connected'}
                      </span>
                    </div>
                    <p style={{ margin: '4px 0 2px', fontSize: '0.84rem', color: 'var(--muted)' }}>
                      {app.description}
                    </p>
                    <span style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>{app.lastSynced}</span>
                  </div>
                </div>

                <button
                  type="button"
                  className={`btn ${app.connected ? '' : 'btn-forest'}`}
                  style={{ minHeight: 36, padding: '0 16px', fontSize: '0.82rem' }}
                  onClick={() => setPendingApp(app)}
                >
                  {app.connected ? 'Disconnect' : 'Connect'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SUB-VIEW 5: Data & Privacy */}
      {view === 'data-privacy' && (
        <div style={{ maxWidth: 820 }}>
          <div className="page-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <button type="button" className="icon-btn" aria-label="Back to Settings" onClick={() => openSubView('hub')}>
                <ArrowLeft size={16} />
              </button>
              <div>
                <h1>Data &amp; Privacy</h1>
                <p className="page-subtitle">Export a portable copy of your FinFlow profile and account records.</p>
              </div>
            </div>
          </div>

          <section className="card" style={{ marginBottom: 20 }}>
            <h2 style={{ margin: '0 0 6px', fontSize: '1.08rem' }}>Personal Data Archive</h2>
            <p className="page-subtitle" style={{ marginBottom: 18 }}>
              Generate a machine-readable JSON snapshot containing your personal details, notification preferences, security posture, and linked accounts.
            </p>

            <div className="grid-3-resp" style={{ marginBottom: 20 }}>
              <div className="rule-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--muted)', fontWeight: 600 }}>PROFILE RECORD</span>
                <strong>{profile ? profile.fullName : 'Loading...'}</strong>
              </div>
              <div className="rule-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--muted)', fontWeight: 600 }}>ACCOUNTS INCLUDED</span>
                <strong className="tabular">{effectiveAccounts.length} accounts</strong>
              </div>
              <div className="rule-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--muted)', fontWeight: 600 }}>CONNECTED APPS</span>
                <strong className="tabular">{connectedCount} active</strong>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-forest"
              disabled={profileLoading && !profile}
              onClick={handleDownloadPersonalData}
              style={{ minHeight: 44 }}
            >
              <Download size={16} /> Download Personal Data Report (JSON)
            </button>
          </section>

          <section className="card">
            <h2 style={{ margin: '0 0 8px', fontSize: '1.02rem' }}>Encryption &amp; Retention</h2>
            <p className="page-subtitle" style={{ lineHeight: 1.55 }}>
              All account identifiers, card controls, and transaction logs are encrypted at rest and in transit. You can revoke connected app permissions at any time from Connected Apps.
            </p>
          </section>
        </div>
      )}

      {/* Connected App Confirmation Modal */}
      {pendingApp && (
        <div
          className="backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`${pendingApp.connected ? 'Disconnect' : 'Connect'} ${pendingApp.name}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setPendingApp(null);
          }}
        >
          <div className="modal-card">
            <div className="modal-header">
              <h2>{pendingApp.connected ? `Disconnect ${pendingApp.name}?` : `Connect ${pendingApp.name}?`}</h2>
              <button type="button" className="icon-btn" aria-label="Close" onClick={() => setPendingApp(null)}>
                <X size={16} />
              </button>
            </div>
            <p style={{ color: 'var(--muted)', marginTop: 0, lineHeight: 1.55 }}>
              {pendingApp.connected
                ? `Revoking access will stop ${pendingApp.name} from syncing with your FinFlow accounts. You can reconnect anytime.`
                : `Authorize ${pendingApp.name} (${pendingApp.category}) to connect with your FinFlow account.`}
            </p>
            <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
              <button type="button" className="btn" style={{ flex: 1 }} onClick={() => setPendingApp(null)}>
                Cancel
              </button>
              <button
                type="button"
                className={`btn ${pendingApp.connected ? 'btn-danger' : 'btn-forest'}`}
                style={{ flex: 1 }}
                onClick={handleConfirmIntegrationToggle}
              >
                {pendingApp.connected ? 'Disconnect' : 'Authorize & Connect'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Close Zero-Balance Account Confirmation Modal */}
      {closeAccountTarget && (
        <div
          className="backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Close Bank Account"
          onClick={(e) => {
            if (e.target === e.currentTarget && !accountBusyId) setCloseAccountTarget(null);
          }}
        >
          <div className="modal-card">
            <div className="modal-header">
              <h2>Close {closeAccountTarget.name}?</h2>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close"
                disabled={Boolean(accountBusyId)}
                onClick={() => setCloseAccountTarget(null)}
              >
                <X size={16} />
              </button>
            </div>
            <p style={{ color: 'var(--muted)', marginTop: 0, lineHeight: 1.55 }}>
              This will permanently close <strong>{closeAccountTarget.name}</strong> ({closeAccountTarget.accountNumber}). Closed accounts cannot be reopened.
            </p>
            <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
              <button
                type="button"
                className="btn"
                style={{ flex: 1 }}
                disabled={Boolean(accountBusyId)}
                onClick={() => setCloseAccountTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                style={{ flex: 1 }}
                disabled={Boolean(accountBusyId)}
                onClick={() => handleAccountStatusChange(closeAccountTarget, 'CLOSED')}
              >
                {accountBusyId === closeAccountTarget.id ? 'Closing...' : 'Close Account'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sign Out From All Devices Confirmation Modal */}
      {showSignOutModal && (
        <div
          className="backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Sign out from all devices"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowSignOutModal(false);
          }}
        >
          <div className="modal-card">
            <div className="modal-header">
              <h2>Sign out from all devices?</h2>
              <button type="button" className="icon-btn" aria-label="Close" onClick={() => setShowSignOutModal(false)}>
                <X size={16} />
              </button>
            </div>
            <p style={{ color: 'var(--muted)', marginTop: 0, lineHeight: 1.55 }}>
              You will be signed out of your current FinFlow session and returned to the sign-in screen.
            </p>
            <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
              <button type="button" className="btn" style={{ flex: 1 }} onClick={() => setShowSignOutModal(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                style={{ flex: 1 }}
                onClick={() => {
                  setShowSignOutModal(false);
                  onSignOut();
                }}
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
