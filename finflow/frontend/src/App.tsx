import React, { useCallback, useEffect, useState } from 'react';
import AppShell, { type NavTab } from './components/AppShell';
import AuthScreen from './features/auth/AuthScreen';
import CardsPage from './features/cards/CardsPage';
import DashboardPage from './features/dashboard/DashboardPage';
import RecurringPaymentsPage from './features/recurring/RecurringPaymentsPage';
import ReportsPage from './features/reports/ReportsPage';
import SavingsDetailPage from './features/savings/SavingsDetailPage';
import SavingsPage from './features/savings/SavingsPage';
import SettingsPage from './features/settings/SettingsPage';
import TransactionsPage from './features/transactions/TransactionsPage';
import { CashActionModal, NewAccountModal } from './features/transfer/QuickActionModals';
import SendMoneyModal from './features/transfer/SendMoneyModal';
import { api } from './lib/api';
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
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as AuthSession) : null;
  } catch {
    return null;
  }
}

export default function App() {
  const [session, setSession] = useState<AuthSession | null>(loadSession);
  const [tab, setTab] = useState<NavTab>('overview');
  const [selectedGoalId, setSelectedGoalId] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [recentTransactions, setRecentTransactions] = useState<Transaction[]>([]);
  const [report, setReport] = useState<AccountReport | null>(null);
  const [savingsOverview, setSavingsOverview] = useState<SavingsOverview | null>(null);
  const [recurringOverview, setRecurringOverview] = useState<RecurringOverview | null>(null);
  const [globalSearch, setGlobalSearch] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);

  // Modals & drawer
  const [showSendMoney, setShowSendMoney] = useState(false);
  const [cashModal, setCashModal] = useState<'deposit' | 'withdraw' | null>(null);
  const [showNewAccount, setShowNewAccount] = useState(false);
  const [drawerTx, setDrawerTx] = useState<Transaction | null>(null);

  const activeAccount = accounts.find((a) => a.id === selectedAccountId) ?? accounts[0] ?? null;

  const refreshAll = useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (!session) return;
    api
      .listAccounts(session.basicToken)
      .then((list) => {
        setAccounts(list);
        if (list.length > 0 && !list.some((a) => a.id === selectedAccountId)) {
          setSelectedAccountId(list[0].id);
        }
      })
      .catch(() => {});

    api.listRecipients(session.basicToken).then(setRecipients).catch(() => {});
    api.getSavingsOverview(session.basicToken).then(setSavingsOverview).catch(() => {});
    api.listRecurringPayments(session.basicToken).then(setRecurringOverview).catch(() => {});
  }, [session, refreshTick]);

  useEffect(() => {
    if (!session || !activeAccount) return;
    api
      .listTransactions(session.basicToken, activeAccount.id, { page: 0, size: 6 })
      .then((res) => setRecentTransactions(res.items))
      .catch(() => {});
    api
      .getAccountReport(session.basicToken, activeAccount.id, 'day', 30)
      .then(setReport)
      .catch(() => {});
  }, [session, activeAccount?.id, refreshTick]);

  function handleAuthenticated(next: AuthSession) {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(next));
    setSession(next);
    setTab('overview');
  }

  function handleSignOut() {
    sessionStorage.removeItem(SESSION_KEY);
    setSession(null);
    setAccounts([]);
    setSelectedAccountId('');
    setSelectedGoalId(null);
  }

  function handleProfileNameUpdated(fullName: string) {
    if (!session) return;
    const updated: AuthSession = { ...session, user: { ...session.user, fullName } };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(updated));
    setSession(updated);
  }

  if (!session) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  return (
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
      onOpenTransfer={() => setShowSendMoney(true)}
      onSignOut={handleSignOut}
    >
      {tab === 'overview' && (
        <DashboardPage
          user={session.user}
          accounts={accounts}
          activeAccount={activeAccount}
          onSelectAccount={setSelectedAccountId}
          recentTransactions={recentTransactions}
          report={report}
          featuredGoal={savingsOverview?.goals[0] ?? null}
          upcomingPayments={(recurringOverview?.items ?? []).filter((r) => r.status === 'ACTIVE')}
          onOpenTransfer={() => setShowSendMoney(true)}
          onOpenCashAction={(m) => setCashModal(m)}
          onOpenNewAccount={() => setShowNewAccount(true)}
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

      {tab === 'transactions' && activeAccount && (
        <TransactionsPage
          token={session.basicToken}
          account={activeAccount}
          externalSearch={globalSearch}
          refreshTick={refreshTick}
          selectedTransaction={drawerTx}
          onSelectTransaction={setDrawerTx}
        />
      )}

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

      {tab === 'reports' && activeAccount && (
        <ReportsPage
          token={session.basicToken}
          account={activeAccount}
          refreshTick={refreshTick}
        />
      )}

      {tab === 'settings' && (
        <SettingsPage
          token={session.basicToken}
          onProfileUpdated={handleProfileNameUpdated}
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
  );
}
