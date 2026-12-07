import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Bell,
  ChevronRight,
  Lock,
  Shield,
  User,
} from 'lucide-react';
import { api, ApiError } from '../../lib/api';
import type { UserProfile } from '../../lib/types';

interface Props {
  token: string;
  onProfileUpdated: (fullName: string) => void;
  onSignOut: () => void;
}

type SubView = 'hub' | 'profile' | 'security';

export default function SettingsPage({ token, onProfileUpdated, onSignOut }: Props) {
  const [view, setView] = useState<SubView>('hub');
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  useEffect(() => {
    api.getProfile(token).then(setProfile).catch(() => {});
  }, [token]);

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
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update profile.');
    } finally {
      setBusy(false);
    }
  }

  async function togglePref(field: keyof UserProfile) {
    if (!profile) return;
    const nextVal = !profile[field];
    const updated = await api.updateProfile(token, { [field]: nextVal });
    setProfile(updated);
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
      setMessage('Password updated. Please use your new password on next sign-in.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update password.');
    } finally {
      setBusy(false);
    }
  }

  if (view === 'hub') {
    return (
      <div style={{ maxWidth: 860 }}>
        <div className="page-header">
          <div>
            <h1>Settings</h1>
            <p className="page-subtitle">Manage your personal profile, security controls, and notification preferences.</p>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <button className="settings-row" onClick={() => { setMessage(''); setError(''); setView('profile'); }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <div className="quick-icon" style={{ background: '#e0edff', color: '#2563eb' }}>
                <User size={20} />
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '1rem' }}>
                  Profile <BadgeCheck size={16} color="#2563eb" />
                </div>
                <div style={{ fontSize: '0.84rem', color: 'var(--muted)', marginTop: 2 }}>
                  Manage personal details, residential address, and notification preferences.
                </div>
              </div>
            </div>
            <ChevronRight size={18} color="var(--muted)" />
          </button>

          <button className="settings-row" onClick={() => { setMessage(''); setError(''); setView('security'); }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <div className="quick-icon" style={{ background: '#f3e8ff', color: '#7e22ce' }}>
                <Shield size={20} />
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: '1rem' }}>Security &amp; Privacy</div>
                <div style={{ fontSize: '0.84rem', color: 'var(--muted)', marginTop: 2 }}>
                  Manage password, two-factor authentication, and biometric login settings.
                </div>
              </div>
            </div>
            <ChevronRight size={18} color="var(--muted)" />
          </button>

          <div className="settings-row" style={{ cursor: 'default' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <div className="quick-icon" style={{ background: '#ffedd5', color: '#c2410c' }}>
                <Bell size={20} />
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: '1rem' }}>Notification Preferences</div>
                <div style={{ fontSize: '0.84rem', color: 'var(--muted)', marginTop: 2 }}>
                  Email: {profile?.emailNotifications ? 'On' : 'Off'} • SMS: {profile?.smsAlerts ? 'On' : 'Off'} • Push: {profile?.pushNotifications ? 'On' : 'Off'}
                </div>
              </div>
            </div>
            <button className="btn" style={{ minHeight: 34, padding: '0 14px', fontSize: '0.8rem' }} onClick={() => setView('profile')}>
              Configure
            </button>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginTop: 32,
            paddingTop: 20,
            borderTop: '1px solid var(--border)',
          }}
        >
          <div>
            <strong style={{ display: 'block', fontSize: '0.88rem' }}>App Version</strong>
            <span style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>FinFlow v2.0.0 (Phase 2)</span>
          </div>
          <button
            onClick={onSignOut}
            style={{ border: 0, background: 'none', color: 'var(--danger)', fontWeight: 700, fontSize: '0.88rem' }}
          >
            Sign out from all devices
          </button>
        </div>
      </div>
    );
  }

  if (view === 'profile' && profile) {
    return (
      <div style={{ maxWidth: 820 }}>
        <div className="page-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button className="icon-btn" onClick={() => setView('hub')}><ArrowLeft size={16} /></button>
            <h1>Profile &amp; Notifications</h1>
          </div>
        </div>

        {message && <div className="alert alert-success">{message}</div>}
        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={saveProfile} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <section className="card">
            <h2 style={{ margin: '0 0 14px', fontSize: '1.05rem' }}>Personal Information</h2>
            <div className="dash-mid-row" style={{ gap: 14 }}>
              <div className="field">
                <label>Full Name</label>
                <input value={profile.fullName} onChange={(e) => setProfile({ ...profile, fullName: e.target.value })} />
              </div>
              <div className="field">
                <label>Email Address</label>
                <input value={profile.email} disabled />
              </div>
              <div className="field">
                <label>Phone Number</label>
                <input value={profile.phone ?? ''} placeholder="+1 (415) 555-0192" onChange={(e) => setProfile({ ...profile, phone: e.target.value })} />
              </div>
            </div>
          </section>

          <section className="card">
            <h2 style={{ margin: '0 0 14px', fontSize: '1.05rem' }}>Residential Address</h2>
            <div className="field">
              <label>Street Address</label>
              <input value={profile.streetAddress ?? ''} onChange={(e) => setProfile({ ...profile, streetAddress: e.target.value })} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
              <div className="field">
                <label>City</label>
                <input value={profile.city ?? ''} onChange={(e) => setProfile({ ...profile, city: e.target.value })} />
              </div>
              <div className="field">
                <label>State / Region</label>
                <input value={profile.stateRegion ?? ''} onChange={(e) => setProfile({ ...profile, stateRegion: e.target.value })} />
              </div>
              <div className="field">
                <label>Zip Code</label>
                <input value={profile.zipCode ?? ''} onChange={(e) => setProfile({ ...profile, zipCode: e.target.value })} />
              </div>
            </div>
          </section>

          <section className="card">
            <h2 style={{ margin: '0 0 14px', fontSize: '1.05rem' }}>Notification Preferences</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="rule-row">
                <div><strong>Email Notifications</strong><span style={{ display: 'block', fontSize: '0.76rem', color: 'var(--muted)' }}>Receipts and monthly statements</span></div>
                <button type="button" className={`toggle-switch ${profile.emailNotifications ? 'on' : ''}`} onClick={() => togglePref('emailNotifications')} />
              </div>
              <div className="rule-row">
                <div><strong>SMS Alerts</strong><span style={{ display: 'block', fontSize: '0.76rem', color: 'var(--muted)' }}>Instant transfer security alerts</span></div>
                <button type="button" className={`toggle-switch ${profile.smsAlerts ? 'on' : ''}`} onClick={() => togglePref('smsAlerts')} />
              </div>
              <div className="rule-row">
                <div><strong>Push Notifications</strong><span style={{ display: 'block', fontSize: '0.76rem', color: 'var(--muted)' }}>Upcoming payments &amp; goal milestones</span></div>
                <button type="button" className={`toggle-switch ${profile.pushNotifications ? 'on' : ''}`} onClick={() => togglePref('pushNotifications')} />
              </div>
            </div>
          </section>

          <button type="submit" className="btn btn-forest" disabled={busy} style={{ alignSelf: 'flex-start', minHeight: 44, padding: '0 26px' }}>
            {busy ? 'Saving...' : 'Save Profile Changes'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 720 }}>
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button className="icon-btn" onClick={() => setView('hub')}><ArrowLeft size={16} /></button>
          <h1>Security &amp; Privacy</h1>
        </div>
      </div>

      {message && <div className="alert alert-success">{message}</div>}
      {error && <div className="alert alert-error">{error}</div>}

      {profile && (
        <section className="card" style={{ marginBottom: 20 }}>
          <h2 style={{ margin: '0 0 14px', fontSize: '1.05rem' }}>Account Security</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="rule-row">
              <div>
                <strong>Two-Factor Authentication</strong>
                <span style={{ display: 'block', fontSize: '0.76rem', color: 'var(--muted)' }}>Secure your account with 2FA</span>
              </div>
              <button type="button" className={`toggle-switch ${profile.twoFactorEnabled ? 'on' : ''}`} onClick={() => togglePref('twoFactorEnabled')} />
            </div>
            <div className="rule-row">
              <div>
                <strong>Biometric Login</strong>
                <span style={{ display: 'block', fontSize: '0.76rem', color: 'var(--muted)' }}>Use FaceID or TouchID on supported devices</span>
              </div>
              <button type="button" className={`toggle-switch ${profile.biometricEnabled ? 'on' : ''}`} onClick={() => togglePref('biometricEnabled')} />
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
            <label>Current Password</label>
            <input type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
          </div>
          <div className="field">
            <label>New Password (min 8 characters)</label>
            <input type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
          </div>
          <button type="submit" className="btn btn-forest" disabled={busy} style={{ minHeight: 44 }}>
            {busy ? 'Updating...' : 'Update Password'}
          </button>
        </form>
      </section>
    </div>
  );
}
