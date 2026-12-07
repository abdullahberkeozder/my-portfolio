import React from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  CreditCard,
  ExternalLink,
  Landmark,
  LayoutGrid,
  LogOut,
  PiggyBank,
  Plus,
  Search,
  Settings,
} from 'lucide-react';
import type { Account, AuthUser } from '../lib/types';

export type NavTab = 'overview' | 'transactions' | 'recurring' | 'cards' | 'savings' | 'reports' | 'settings';

interface Props {
  user: AuthUser;
  accounts: Account[];
  selectedAccountId: string;
  onSelectAccount: (id: string) => void;
  activeTab: NavTab;
  onChangeTab: (tab: NavTab) => void;
  globalSearch: string;
  onGlobalSearch: (q: string) => void;
  onOpenTransfer: () => void;
  onSignOut: () => void;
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
  onOpenTransfer,
  onSignOut,
  children,
}: Props) {
  const initials = user.fullName
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-row">
          <div className="brand-badge">
            <Landmark size={18} />
          </div>
          <span className="brand-name">FinFlow</span>
        </div>

        <nav className="nav-list" aria-label="Main navigation">
          <button
            className={`nav-item ${activeTab === 'overview' ? 'active' : ''}`}
            onClick={() => onChangeTab('overview')}
          >
            <span className="nav-item-left">
              <LayoutGrid size={18} /> Overview
            </span>
          </button>

          <button
            className={`nav-item ${activeTab === 'transactions' ? 'active' : ''}`}
            onClick={() => onChangeTab('transactions')}
          >
            <span className="nav-item-left">
              <ArrowLeftRight size={18} /> Transactions
            </span>
          </button>

          {(activeTab === 'transactions' || activeTab === 'recurring') && (
            <button
              className={`nav-sub-item ${activeTab === 'recurring' ? 'active' : ''}`}
              onClick={() => onChangeTab('recurring')}
            >
              Scheduled &amp; Recurring
            </button>
          )}

          <button
            className={`nav-item ${activeTab === 'cards' ? 'active' : ''}`}
            onClick={() => onChangeTab('cards')}
          >
            <span className="nav-item-left">
              <CreditCard size={18} /> Cards
            </span>
          </button>

          <button
            className={`nav-item ${activeTab === 'savings' ? 'active' : ''}`}
            onClick={() => onChangeTab('savings')}
          >
            <span className="nav-item-left">
              <PiggyBank size={18} /> Savings
            </span>
          </button>

          <button
            className={`nav-item ${activeTab === 'reports' ? 'active' : ''}`}
            onClick={() => onChangeTab('reports')}
          >
            <span className="nav-item-left">
              <BarChart3 size={18} /> Reports
            </span>
          </button>

          <button
            className={`nav-item ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => onChangeTab('settings')}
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

          <button className="btn-lime-cta" onClick={onOpenTransfer}>
            <Plus size={18} /> New Transfer
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="search-box">
            <Search size={16} />
            <input
              type="search"
              placeholder="Search transactions, references..."
              value={globalSearch}
              onChange={(e) => {
                onGlobalSearch(e.target.value);
                if (e.target.value.trim() && activeTab !== 'transactions') {
                  onChangeTab('transactions');
                }
              }}
            />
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

            <button className="icon-btn" title="Notifications" aria-label="Notifications">
              <Bell size={17} />
              <span className="notif-dot" />
            </button>

            <div className="user-chip">
              <div className="user-meta">
                <strong>{user.fullName}</strong>
                <span>{user.tier}</span>
              </div>
              <div className="avatar">{initials}</div>
              <button
                className="icon-btn"
                title="Sign out"
                aria-label="Sign out"
                onClick={onSignOut}
              >
                <LogOut size={16} />
              </button>
            </div>
          </div>
        </header>

        <main className="page-content">{children}</main>
      </div>
    </div>
  );
}
