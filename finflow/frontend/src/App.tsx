import React, { useCallback, useEffect, useState } from 'react';
import AppShell, { type NavTab } from './components/AppShell';
import CommandPalette from './components/CommandPalette';
import { ToastProvider, useToast } from './components/Toast';
import AuthScreen from './features/auth/AuthScreen';
import CardsPage from './features/cards/CardsPage';
import DashboardPage from './features/dashboard/DashboardPage';
import BulkImportsPage from './features/imports/BulkImportsPage';
import RecurringPaymentsPage from './features/recurring/RecurringPaymentsPage';
import ReportsPage from './features/reports/ReportsPage';
import SavingsDetailPage from './features/savings/SavingsDetailPage';
import SavingsPage from './features/savings/SavingsPage';
import SettingsPage from './features/settings/SettingsPage';
import TransactionsPage from './features/transactions/TransactionsPage';
import { CashActionModal, NewAccountModal } from './features/transfer/QuickActionModals';
import SendMoneyModal from './features/transfer/SendMoneyModal';
import { api, ApiError } from './lib/api';
import type {
  Account,
  AccountReport,
  AuthSession,
  Recipient,
  RecurringOverview,
  SavingsOverview,
  Transaction,
} from './lib/types';

const SESSION_KEY = 'finflow.session';

function loadSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY) ?? sessionStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as AuthSession) : null;
  } catch {
    return null;
  }
}

function FinFlowApp() {
  const toast = useToast();
  const [session, setSession] = useState<AuthSession | null>(loadSession);
  const [tab, setTab] = useState<NavTab>('overview');
  const [selectedGoalId, setSelectedGoalId] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [recentTransactions, setRecentTransactions] = useState<Transaction[]>([]);
  const [report, setReport] = useState<AccountReport | null>(null);
  const [savingsOverview, setSavingsOverview] = useState<SavingsOverview | null>(null);
  const [recurringOverview, setRecurringOverview] = useState<RecurringOverview | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [globalSearch, setGlobalSearch] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);

  // Modals, command palette & drawer
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [showSendMoney, setShowSendMoney] = useState(false);
  const [cashModal, setCashModal] = useState<'deposit' | 'withdraw' | null>(null);
  const [showNewAccount, setShowNewAccount] = useState(false);
  const [drawerTx, setDrawerTx] = useState<Transaction | null>(null);

  const activeAccount = accounts.find((a) => a.id === selectedAccountId) ?? accounts[0] ?? null;

  const refreshAll = useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  const handleSignOut = useCallback(() => {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
    setSession(null);
    setAccounts([]);
    setSelectedAccountId('');
    setSelectedGoalId(null);
    setRecipients([]);
    setRecentTransactions([]);
    setReport(null);
    setSavingsOverview(null);
    setRecurringOverview(null);
    setGlobalSearch('');
    setDrawerTx(null);
    setShowSendMoney(false);
    setCashModal(null);
    setShowNewAccount(false);
    setShowCommandPalette(false);
  }, []);

  // Global Ctrl+K / Cmd+K shortcut for Command Palette
  useEffect(() => {
    if (!session) return;
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommandPalette((prev) => !prev);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [session]);

  useEffect(() => {
    if (!session) return;
    let active = true;
    setAccountsLoading(true);

    api
      .listAccounts(session.basicToken)
      .then((list) => {
        if (!active) return;
        setAccounts(list);
        setLastUpdated(new Date());
        if (list.length > 0 && !list.some((a) => a.id === selectedAccountId)) {
          setSelectedAccountId(list[0].id);
        }
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          toast.error('Session expired. Please sign in again.');
          handleSignOut();
        } else {
          toast.error('Failed to load accounts.');
        }
      })
      .finally(() => {
        if (active) setAccountsLoading(false);
      });

    api.listRecipients(session.basicToken).then((r) => active && setRecipients(r)).catch(() => {});
    api.getSavingsOverview(session.basicToken).then((s) => active && setSavingsOverview(s)).catch(() => {});
    api.listRecurringPayments(session.basicToken).then((r) => active && setRecurringOverview(r)).catch(() => {});

    return () => {
      active = false;
    };
  }, [session, refreshTick, handleSignOut]);

  useEffect(() => {
    if (!session || !activeAccount) return;
    let active = true;
    api
      .listTransactions(session.basicToken, activeAccount.id, { page: 0, size: 6 })
      .then((res) => {
        if (active) setRecentTransactions(res.items);
      })
      .catch(() => {});
    api
      .getAccountReport(session.basicToken, activeAccount.id, 'day', 30)
      .then((rep) => {
        if (active) {
          setReport(rep);
          setLastUpdated(new Date());
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [session, activeAccount?.id, refreshTick]);

  function handleAuthenticated(next: AuthSession, rememberMe: boolean) {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
    const storage = rememberMe ? localStorage : sessionStorage;
    storage.setItem(SESSION_KEY, JSON.stringify(next));
    setSession(next);
    setTab('overview');
    toast.success(`Welcome back, ${next.user.fullName}`);
  }

  function handleProfileNameUpdated(fullName: string) {
    if (!session) return;
    const updated: AuthSession = { ...session, user: { ...session.user, fullName } };
    if (localStorage.getItem(SESSION_KEY)) {
      localStorage.setItem(SESSION_KEY, JSON.stringify(updated));
    } else {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(updated));
    }
    setSession(updated);
  }

  async function handleToggleAccountStatus(account: Account) {
    if (!session) return;
    const nextStatus = account.status === 'ACTIVE' ? 'FROZEN' : 'ACTIVE';
    try {
      await api.updateAccountStatus(session.basicToken, account.id, nextStatus);
      toast.success(
        nextStatus === 'FROZEN'
          ? `${account.name} has been frozen.`
          : `${account.name} is now active.`
      );
      refreshAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not update account status.');
    }
  }

  if (!session) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  const activeUpcoming = (recurringOverview?.items ?? []).filter((r) => r.status === 'ACTIVE');

  function renderNoAccountFallback(title: string) {
    if (accountsLoading) {
      return (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="skeleton" style={{ height: 24, width: 220 }} />
          <div className="skeleton" style={{ height: 140, width: '100%' }} />
        </div>
      );
    }
    return (
      <div className="card">
        <h2 style={{ marginTop: 0 }}>{title}</h2>
        <p className="page-subtitle">Open a USD or TRY wallet account first to view this section.</p>
        <button type="button" className="btn btn-forest" style={{ marginTop: 14 }} onClick={() => setShowNewAccount(true)}>
          Open New Account
        </button>
      </div>
    );
  }

  return (
    <>
      <AppShell
        user={session.user}
        accounts={accounts}
        selectedAccountId={activeAccount?.id ?? ''}
        onSelectAccount={setSelectedAccountId}
        activeTab={tab}
        onChangeTab={(next) => {
          setSelectedGoalId(null);
          setTab(next);
        }}
        globalSearch={globalSearch}
        onGlobalSearch={setGlobalSearch}
        onOpenCommandPalette={() => setShowCommandPalette(true)}
        onOpenTransfer={() => setShowSendMoney(true)}
        onSignOut={handleSignOut}
        recentTransactions={recentTransactions}
        upcomingPayments={activeUpcoming}
        savingsGoals={savingsOverview?.goals ?? []}
      >
        {tab === 'overview' && (
          <DashboardPage
            user={session.user}
            accounts={accounts}
            activeAccount={activeAccount}
            loading={accountsLoading}
            lastUpdated={lastUpdated}
            onSelectAccount={setSelectedAccountId}
            recentTransactions={recentTransactions}
            report={report}
            featuredGoal={savingsOverview?.goals[0] ?? null}
            upcomingPayments={activeUpcoming}
            onOpenTransfer={() => setShowSendMoney(true)}
            onOpenCashAction={(m) => setCashModal(m)}
            onOpenNewAccount={() => setShowNewAccount(true)}
            onToggleAccountStatus={handleToggleAccountStatus}
            onViewAllTransactions={() => setTab('transactions')}
            onViewSavings={(goalId) => {
              setSelectedGoalId(goalId ?? null);
              setTab('savings');
            }}
            onViewRecurring={() => setTab('recurring')}
            onInspectTransaction={(tx) => {
              setDrawerTx(tx);
              setTab('transactions');
            }}
          />
        )}

        {tab === 'transactions' &&
          (activeAccount ? (
            <TransactionsPage
              token={session.basicToken}
              account={activeAccount}
              externalSearch={globalSearch}
              refreshTick={refreshTick}
              selectedTransaction={drawerTx}
              onSelectTransaction={setDrawerTx}
              recurringMonthlyTotalUsd={recurringOverview?.monthlyTotalUsd}
              recurringActiveCount={recurringOverview?.activeCount}
              onManageRecurring={() => setTab('recurring')}
            />
          ) : (
            renderNoAccountFallback('Transactions')
          ))}

        {tab === 'recurring' && (
          <RecurringPaymentsPage
            token={session.basicToken}
            accounts={accounts}
            refreshTick={refreshTick}
            onRefresh={refreshAll}
          />
        )}

        {tab === 'cards' && (
          <CardsPage
            token={session.basicToken}
            accounts={accounts}
            userFullName={session.user.fullName}
            refreshTick={refreshTick}
            onRefresh={refreshAll}
          />
        )}

        {tab === 'savings' && !selectedGoalId && (
          <SavingsPage
            token={session.basicToken}
            accounts={accounts}
            refreshTick={refreshTick}
            onRefresh={refreshAll}
            onOpenGoal={setSelectedGoalId}
          />
        )}

        {tab === 'savings' && selectedGoalId && (
          <SavingsDetailPage
            token={session.basicToken}
            goalId={selectedGoalId}
            accounts={accounts}
            refreshTick={refreshTick}
            onRefresh={refreshAll}
            onBack={() => setSelectedGoalId(null)}
          />
        )}

        {tab === 'imports' && (
          <BulkImportsPage
            token={session.basicToken}
            refreshTick={refreshTick}
            onRefresh={refreshAll}
          />
        )}

        {tab === 'reports' &&
          (activeAccount ? (
            <ReportsPage
              token={session.basicToken}
              account={activeAccount}
              refreshTick={refreshTick}
            />
          ) : (
            renderNoAccountFallback('Account Reports')
          ))}

        {tab === 'settings' && (
          <SettingsPage
            token={session.basicToken}
            accounts={accounts}
            onProfileUpdated={handleProfileNameUpdated}
            onRefreshAccounts={refreshAll}
            onNavigateToCards={() => setTab('cards')}
            onSignOut={handleSignOut}
          />
        )}

        {showSendMoney && activeAccount && (
          <SendMoneyModal
            token={session.basicToken}
            accounts={accounts}
            defaultAccountId={activeAccount.id}
            recipients={recipients}
            onRecipientsChanged={refreshAll}
            onCompleted={refreshAll}
            onClose={() => setShowSendMoney(false)}
          />
        )}

        {cashModal && activeAccount && (
          <CashActionModal
            token={session.basicToken}
            account={activeAccount}
            mode={cashModal}
            onCompleted={refreshAll}
            onClose={() => setCashModal(null)}
          />
        )}

        {showNewAccount && (
          <NewAccountModal
            token={session.basicToken}
            onCreated={(acc) => {
              setSelectedAccountId(acc.id);
              refreshAll();
            }}
            onClose={() => setShowNewAccount(false)}
          />
        )}
      </AppShell>

      <CommandPalette
        open={showCommandPalette}
        onClose={() => setShowCommandPalette(false)}
        onNavigate={(next) => {
          setSelectedGoalId(null);
          setTab(next);
        }}
        onOpenTransfer={() => {
          if (activeAccount) setShowSendMoney(true);
          else toast.info('Open a wallet account first to send money.');
        }}
        onOpenCashAction={(mode) => {
          if (activeAccount) setCashModal(mode);
          else toast.info('Open a wallet account first.');
        }}
        onOpenNewAccount={() => setShowNewAccount(true)}
        onSearchTransactions={(q) => {
          setGlobalSearch(q);
          setTab('transactions');
        }}
        onSignOut={handleSignOut}
      />
    </>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <FinFlowApp />
    </ToastProvider>
  );
}
