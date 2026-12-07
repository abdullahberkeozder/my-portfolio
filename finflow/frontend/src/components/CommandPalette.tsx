import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  BarChart3,
  CreditCard,
  LayoutGrid,
  LogOut,
  PiggyBank,
  Plus,
  Repeat,
  Search,
  Send,
  Settings,
  UploadCloud,
  X,
} from 'lucide-react';
import type { NavTab } from './AppShell';

export interface CommandAction {
  id: string;
  group: 'Navigation' | 'Quick Actions';
  label: string;
  hint: string;
  keywords: string;
  icon: React.ReactNode;
  run: () => void;
}

interface Props {
  open: boolean;
  onClose: () => void;
  onNavigate: (tab: NavTab) => void;
  onOpenTransfer: () => void;
  onOpenCashAction: (mode: 'deposit' | 'withdraw') => void;
  onOpenNewAccount: () => void;
  onSearchTransactions: (q: string) => void;
  onSignOut: () => void;
}

export default function CommandPalette({
  open,
  onClose,
  onNavigate,
  onOpenTransfer,
  onOpenCashAction,
  onOpenNewAccount,
  onSearchTransactions,
  onSignOut,
}: Props) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const actions = useMemo<CommandAction[]>(
    () => [
      {
        id: 'nav-overview',
        group: 'Navigation',
        label: 'Go to Overview',
        hint: 'Dashboard & wallets',
        keywords: 'home dashboard overview balance',
        icon: <LayoutGrid size={16} />,
        run: () => onNavigate('overview'),
      },
      {
        id: 'nav-transactions',
        group: 'Navigation',
        label: 'Go to Transactions',
        hint: 'Ledger history & CSV',
        keywords: 'transactions history ledger csv search',
        icon: <ArrowLeftRight size={16} />,
        run: () => onNavigate('transactions'),
      },
      {
        id: 'nav-recurring',
        group: 'Navigation',
        label: 'Go to Scheduled & Recurring',
        hint: 'Subscriptions & bills',
        keywords: 'recurring scheduled subscriptions bills',
        icon: <Repeat size={16} />,
        run: () => onNavigate('recurring'),
      },
      {
        id: 'nav-cards',
        group: 'Navigation',
        label: 'Go to Cards',
        hint: 'Limits, PIN & freeze',
        keywords: 'cards virtual physical pin freeze limits',
        icon: <CreditCard size={16} />,
        run: () => onNavigate('cards'),
      },
      {
        id: 'nav-savings',
        group: 'Navigation',
        label: 'Go to Savings & Goals',
        hint: 'Goals & auto-save',
        keywords: 'savings goals auto save interest',
        icon: <PiggyBank size={16} />,
        run: () => onNavigate('savings'),
      },
      {
        id: 'nav-imports',
        group: 'Navigation',
        label: 'Go to Bulk Onboarding',
        hint: 'High-volume CSV customer ingestion',
        keywords: 'bulk onboarding csv import ingestion kyc 1m',
        icon: <UploadCloud size={16} />,
        run: () => onNavigate('imports'),
      },
      {
        id: 'nav-reports',
        group: 'Navigation',
        label: 'Go to Reports & Analytics',
        hint: 'Cash flow & success rate',
        keywords: 'reports analytics chart inflow outflow',
        icon: <BarChart3 size={16} />,
        run: () => onNavigate('reports'),
      },
      {
        id: 'nav-settings',
        group: 'Navigation',
        label: 'Go to Settings & Profile',
        hint: 'Security, 2FA & export',
        keywords: 'settings profile security password 2fa privacy',
        icon: <Settings size={16} />,
        run: () => onNavigate('settings'),
      },
      {
        id: 'act-transfer',
        group: 'Quick Actions',
        label: 'New Money Transfer',
        hint: '5-step idempotent send',
        keywords: 'send money transfer wire pay',
        icon: <Send size={16} />,
        run: onOpenTransfer,
      },
      {
        id: 'act-deposit',
        group: 'Quick Actions',
        label: 'Deposit Funds',
        hint: 'Add money to active wallet',
        keywords: 'deposit add funds top up',
        icon: <ArrowDownLeft size={16} />,
        run: () => onOpenCashAction('deposit'),
      },
      {
        id: 'act-withdraw',
        group: 'Quick Actions',
        label: 'Withdraw Funds',
        hint: 'Record outgoing expense',
        keywords: 'withdraw expense cash out',
        icon: <ArrowUpRight size={16} />,
        run: () => onOpenCashAction('withdraw'),
      },
      {
        id: 'act-account',
        group: 'Quick Actions',
        label: 'Open New Wallet Account',
        hint: 'USD or TRY account',
        keywords: 'new account wallet usd try',
        icon: <Plus size={16} />,
        run: onOpenNewAccount,
      },
      {
        id: 'act-signout',
        group: 'Quick Actions',
        label: 'Sign Out',
        hint: 'End current session',
        keywords: 'logout sign out exit',
        icon: <LogOut size={16} />,
        run: onSignOut,
      },
    ],
    [onNavigate, onOpenTransfer, onOpenCashAction, onOpenNewAccount, onSignOut]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? actions.filter(
          (a) =>
            a.label.toLowerCase().includes(q) ||
            a.hint.toLowerCase().includes(q) ||
            a.keywords.toLowerCase().includes(q)
        )
      : actions;

    if (q) {
      return [
        ...list,
        {
          id: 'search-tx',
          group: 'Quick Actions' as const,
          label: `Search transactions for "${query.trim()}"`,
          hint: 'Open filtered ledger',
          keywords: q,
          icon: <Search size={16} />,
          run: () => onSearchTransactions(query.trim()),
        },
      ];
    }
    return list;
  }, [actions, query, onSearchTransactions]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === 'Enter' && filtered[activeIndex]) {
      e.preventDefault();
      filtered[activeIndex].run();
      onClose();
    }
  }

  return (
    <div
      className="backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Command Palette"
      onClick={onClose}
    >
      <div className="cmd-palette" onClick={(e) => e.stopPropagation()} onKeyDown={handleKeyDown}>
        <div className="cmd-input-row">
          <Search size={17} color="var(--muted)" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            aria-label="Type a command or search"
            placeholder="Jump to view, start transfer, or search transactions..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close command palette">
            <X size={15} />
          </button>
        </div>

        <div className="cmd-list" role="listbox" aria-label="Commands">
          {filtered.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={idx === activeIndex}
              className={`cmd-item ${idx === activeIndex ? 'active' : ''}`}
              onMouseEnter={() => setActiveIndex(idx)}
              onClick={() => {
                item.run();
                onClose();
              }}
            >
              <span className="cmd-item-left">
                <span className="cmd-item-icon">{item.icon}</span>
                <span>
                  <strong>{item.label}</strong>
                  <small>{item.hint}</small>
                </span>
              </span>
              <span className="cmd-group-tag">{item.group}</span>
            </button>
          ))}
        </div>

        <div className="cmd-footer">
          <span><kbd>↑</kbd> <kbd>↓</kbd> Navigate</span>
          <span><kbd>↵</kbd> Execute</span>
          <span><kbd>Esc</kbd> Close</span>
        </div>
      </div>
    </div>
  );
}
