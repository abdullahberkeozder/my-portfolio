import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  ChevronDown,
  CreditCard,
  ExternalLink,
  Landmark,
  LayoutGrid,
  LogOut,
  Menu,
  PiggyBank,
  Plus,
  Repeat,
  Search,
  Settings,
  Shield,
  UploadCloud,
  User,
  X,
} from 'lucide-react';
import { formatDateShort, formatMoney } from '../lib/api';
import type { Account, AuthUser, RecurringPayment, SavingsGoal, Transaction } from '../lib/types';

export type NavTab = 'overview' | 'transactions' | 'recurring' | 'cards' | 'savings' | 'imports' | 'reports' | 'settings';

interface Props {
  user: AuthUser;
  accounts: Account[];
  selectedAccountId: string;
  onSelectAccount: (id: string) => void;
  activeTab: NavTab;
  onChangeTab: (tab: NavTab) => void;
  globalSearch: string;
  onGlobalSearch: (q: string) => void;
  onOpenCommandPalette: () => void;
  onOpenTransfer: () => void;
  onSignOut: () => void;
  recentTransactions: Transaction[];
  upcomingPayments: RecurringPayment[];
  savingsGoals: SavingsGoal[];
  children: React.ReactNode;
}

export default function AppShell({
  user,
  accounts,
  selectedAccountId,
  onSelectAccount,
  activeTab,
  onChangeTab,
  globalSearch,
  onGlobalSearch,
  onOpenCommandPalette,
  onOpenTransfer,
  onSignOut,
  recentTransactions,
  upcomingPayments,
  savingsGoals,
  children,
}: Props) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<'notifications' | 'profile' | null>(null);
  const [notificationsRead, setNotificationsRead] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const initials = user.fullName
    .split(' ')
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

  useEffect(() => {
    function handleDocClick(e: MouseEvent) {
      const target = e.target as Node;
      if (openMenu === 'notifications' && notifRef.current && !notifRef.current.contains(target)) {
        setOpenMenu(null);
      }
      if (openMenu === 'profile' && profileRef.current && !profileRef.current.contains(target)) {
        setOpenMenu(null);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        setMobileNavOpen(false);
      }
    }
    document.addEventListener('mousedown', handleDocClick);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleDocClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, [openMenu]);

  function selectTab(tab: NavTab) {
    onChangeTab(tab);
    setMobileNavOpen(false);
  }

  const notificationItems = [
    ...upcomingPayments.slice(0, 2).map((p) => ({
      id: `rec-${p.id}`,
      title: `Upcoming: ${p.merchantName}`,
      meta: `${formatMoney(p.amount, p.currency)} due ${p.nextPaymentDate}`,
      tab: 'recurring' as NavTab,
    })),
    ...recentTransactions.slice(0, 2).map((tx) => ({
      id: `tx-${tx.id}`,
      title: `${tx.direction === 'IN' ? 'Received from' : 'Paid'} ${tx.counterpartyName}`,
      meta: `${tx.direction === 'IN' ? '+' : '-'}${formatMoney(tx.amount, tx.currency)} · ${formatDateShort(tx.createdAt)}`,
      tab: 'transactions' as NavTab,
    })),
    ...savingsGoals.slice(0, 1).map((g) => ({
      id: `goal-${g.id}`,
      title: `Goal "${g.name}" at ${g.progressPercent}%`,
      meta: `${formatMoney(g.savedAmount, g.currency)} of ${formatMoney(g.targetAmount, g.currency)}`,
      tab: 'savings' as NavTab,
    })),
  ];

  const hasUnread = !notificationsRead && notificationItems.length > 0;

  return (
    <div className="app-shell">
      {mobileNavOpen && (
        <div
          className="sidebar-backdrop"
          aria-hidden="true"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      <aside className={`sidebar ${mobileNavOpen ? 'open' : ''}`} aria-label="Sidebar">
        <div className="brand-row">
          <div className="brand-left">
            <div className="brand-badge">
              <Landmark size={18} />
            </div>
            <span className="brand-name">FinFlow</span>
          </div>
          {mobileNavOpen && (
            <button
              type="button"
              className="icon-btn"
              style={{ width: 32, height: 32, background: 'rgba(255,255,255,0.12)', borderColor: 'transparent', color: '#fff' }}
              aria-label="Close navigation menu"
              onClick={() => setMobileNavOpen(false)}
            >
              <X size={16} />
            </button>
          )}
        </div>

        <nav className="nav-list" aria-label="Main navigation">
          <button
            type="button"
            className={`nav-item ${activeTab === 'overview' ? 'active' : ''}`}
            aria-current={activeTab === 'overview' ? 'page' : undefined}
            onClick={() => selectTab('overview')}
          >
            <span className="nav-item-left">
              <LayoutGrid size={18} /> Overview
            </span>
          </button>

          <button
            type="button"
            className={`nav-item ${activeTab === 'transactions' ? 'active' : ''}`}
            aria-current={activeTab === 'transactions' ? 'page' : undefined}
            onClick={() => selectTab('transactions')}
          >
            <span className="nav-item-left">
              <ArrowLeftRight size={18} /> Transactions
            </span>
          </button>

          <button
            type="button"
            className={`nav-sub-item ${activeTab === 'recurring' ? 'active' : ''}`}
            aria-current={activeTab === 'recurring' ? 'page' : undefined}
            onClick={() => selectTab('recurring')}
          >
            <Repeat size={14} /> Scheduled &amp; Recurring
          </button>

          <button
            type="button"
            className={`nav-item ${activeTab === 'cards' ? 'active' : ''}`}
            aria-current={activeTab === 'cards' ? 'page' : undefined}
            onClick={() => selectTab('cards')}
          >
            <span className="nav-item-left">
              <CreditCard size={18} /> Cards
            </span>
          </button>

          <button
            type="button"
            className={`nav-item ${activeTab === 'savings' ? 'active' : ''}`}
            aria-current={activeTab === 'savings' ? 'page' : undefined}
            onClick={() => selectTab('savings')}
          >
            <span className="nav-item-left">
              <PiggyBank size={18} /> Savings
            </span>
          </button>

          <button
            type="button"
            className={`nav-item ${activeTab === 'imports' ? 'active' : ''}`}
            aria-current={activeTab === 'imports' ? 'page' : undefined}
            onClick={() => selectTab('imports')}
          >
            <span className="nav-item-left">
              <UploadCloud size={18} /> Bulk Onboarding
            </span>
          </button>

          <button
            type="button"
            className={`nav-item ${activeTab === 'reports' ? 'active' : ''}`}
            aria-current={activeTab === 'reports' ? 'page' : undefined}
            onClick={() => selectTab('reports')}
          >
            <span className="nav-item-left">
              <BarChart3 size={18} /> Reports
            </span>
          </button>

          <button
            type="button"
            className={`nav-item ${activeTab === 'settings' ? 'active' : ''}`}
            aria-current={activeTab === 'settings' ? 'page' : undefined}
            onClick={() => selectTab('settings')}
          >
            <span className="nav-item-left">
              <Settings size={18} /> Settings
            </span>
          </button>
        </nav>

        <div className="sidebar-footer">
          <a
            className="help-card"
            href="/swagger-ui/index.html"
            target="_blank"
            rel="noreferrer"
          >
            <span>
              <small>API Docs</small>
              Swagger / OpenAPI
            </span>
            <ExternalLink size={15} />
          </a>

          <button
            type="button"
            className="btn-lime-cta"
            onClick={() => {
              setMobileNavOpen(false);
              onOpenTransfer();
            }}
          >
            <Plus size={18} /> New Transfer
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn mobile-menu-btn"
              aria-label="Open navigation menu"
              aria-expanded={mobileNavOpen}
              onClick={() => setMobileNavOpen(true)}
            >
              <Menu size={18} />
            </button>

            <div className="search-box">
              <Search size={16} className="search-lead" aria-hidden="true" />
              <input
                type="search"
                aria-label="Search transactions and references"
                placeholder="Search transactions, references..."
                value={globalSearch}
                onChange={(e) => {
                  onGlobalSearch(e.target.value);
                  if (e.target.value.trim() && activeTab !== 'transactions') {
                    onChangeTab('transactions');
                  }
                }}
              />
              <button
                type="button"
                className="kbd-pill"
                aria-label="Open command palette"
                title="Open Command Palette (Ctrl+K)"
                onClick={onOpenCommandPalette}
              >
                ⌘K
              </button>
            </div>
          </div>

          <div className="topbar-right">
            {accounts.length > 0 && (
              <select
                aria-label="Active account"
                className="account-pill-select"
                value={selectedAccountId}
                onChange={(e) => onSelectAccount(e.target.value)}
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.currency})
                  </option>
                ))}
              </select>
            )}

            <div className="popover-wrap" ref={notifRef}>
              <button
                type="button"
                className="icon-btn"
                title="Notifications"
                aria-label="Notifications"
                aria-haspopup="true"
                aria-expanded={openMenu === 'notifications'}
                onClick={() => setOpenMenu(openMenu === 'notifications' ? null : 'notifications')}
              >
                <Bell size={17} />
                {hasUnread && <span className="notif-dot" aria-hidden="true" />}
              </button>

              {openMenu === 'notifications' && (
                <div className="popover-panel" role="dialog" aria-label="Notifications">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, padding: '0 4px' }}>
                    <strong style={{ fontSize: '0.92rem' }}>Activity &amp; Alerts</strong>
                    {hasUnread && (
                      <button
                        type="button"
                        style={{ border: 0, background: 'none', color: 'var(--forest-800)', fontSize: '0.76rem', fontWeight: 700 }}
                        onClick={() => setNotificationsRead(true)}
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  {notificationItems.length === 0 ? (
                    <p className="page-subtitle" style={{ padding: '10px 4px', fontSize: '0.82rem' }}>
                      No recent alerts yet.
                    </p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {notificationItems.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className="popover-menu-item"
                          style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 2 }}
                          onClick={() => {
                            setNotificationsRead(true);
                            setOpenMenu(null);
                            selectTab(item.tab);
                          }}
                        >
                          <strong style={{ fontSize: '0.83rem' }}>{item.title}</strong>
                          <span style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>{item.meta}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="popover-wrap" ref={profileRef}>
              <button
                type="button"
                className="user-chip-btn"
                aria-haspopup="menu"
                aria-expanded={openMenu === 'profile'}
                aria-label="Open account menu"
                onClick={() => setOpenMenu(openMenu === 'profile' ? null : 'profile')}
              >
                <div className="user-meta">
                  <strong>{user.fullName}</strong>
                  <span>{user.tier}</span>
                </div>
                <div className="avatar">{initials}</div>
                <ChevronDown size={14} color="var(--muted)" aria-hidden="true" />
              </button>

              {openMenu === 'profile' && (
                <div className="popover-panel" role="menu" style={{ width: 230 }}>
                  <div style={{ padding: '6px 10px 10px', borderBottom: '1px solid var(--border)', marginBottom: 6 }}>
                    <strong style={{ display: 'block', fontSize: '0.88rem' }}>{user.fullName}</strong>
                    <span style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>{user.email}</span>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    className="popover-menu-item"
                    onClick={() => {
                      setOpenMenu(null);
                      selectTab('settings');
                    }}
                  >
                    <User size={15} /> Profile &amp; Preferences
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="popover-menu-item"
                    onClick={() => {
                      setOpenMenu(null);
                      selectTab('cards');
                    }}
                  >
                    <CreditCard size={15} /> My Cards
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="popover-menu-item"
                    onClick={() => {
                      setOpenMenu(null);
                      selectTab('settings');
                    }}
                  >
                    <Shield size={15} /> Security &amp; 2FA
                  </button>
                  <div style={{ height: 1, background: 'var(--border)', margin: '6px 0' }} />
                  <button
                    type="button"
                    role="menuitem"
                    className="popover-menu-item"
                    style={{ color: 'var(--danger)' }}
                    onClick={() => {
                      setOpenMenu(null);
                      onSignOut();
                    }}
                  >
                    <LogOut size={15} /> Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="page-content">
          <div key={activeTab} className="page-enter">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
