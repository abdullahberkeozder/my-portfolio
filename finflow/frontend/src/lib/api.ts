import type {
  Account,
  AccountReport,
  AuthSession,
  BankCard,
  Currency,
  DemoUserSummary,
  ImportErrorPage,
  ImportJob,
  ImportOverview,
  Recipient,
  RecurringOverview,
  RecurringPayment,
  SavingsGoal,
  SavingsGoalDetail,
  SavingsOverview,
  Transaction,
  TransactionPage,
  UserProfile,
} from './types';

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function formatMoney(amount: number, currency: Currency): string {
  return new Intl.NumberFormat(currency === 'TRY' ? 'tr-TR' : 'en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatDateShort(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(iso));
}

export function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(iso));
}

export function createIdempotencyKey(prefix: string): string {
  const rand = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${rand}`;
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  token?: string
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers['Authorization'] = token;
  }

  const res = await fetch(path, { ...options, headers });
  if (res.status === 204) {
    return undefined as T;
  }
  const text = await res.text();
  const body = text ? JSON.parse(text) : null;
  if (!res.ok) {
    throw new ApiError(
      res.status,
      body?.code || body?.title || 'API_ERROR',
      body?.detail || body?.message || `Request failed (${res.status})`
    );
  }
  return body as T;
}

export const api = {
  demoUsers: () => apiFetch<DemoUserSummary[]>('/api/v1/auth/demo-users'),
  demoLogin: (email: string) =>
    apiFetch<AuthSession>('/api/v1/auth/demo-login', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  login: (email: string, password: string) =>
    apiFetch<AuthSession>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  register: (fullName: string, email: string, password: string) =>
    apiFetch<AuthSession>('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify({ fullName, email, password }),
    }),
  resetPassword: (email: string) =>
    apiFetch<{ status: string; message: string }>('/api/v1/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  listAccounts: (token: string) => apiFetch<Account[]>('/api/v1/accounts', {}, token),
  createAccount: (token: string, name: string, currency: Currency) =>
    apiFetch<Account>(
      '/api/v1/accounts',
      { method: 'POST', body: JSON.stringify({ name, currency }) },
      token
    ),
  updateAccountStatus: (token: string, accountId: string, status: 'ACTIVE' | 'FROZEN' | 'CLOSED') =>
    apiFetch<Account>(
      `/api/v1/accounts/${accountId}/status`,
      { method: 'PATCH', body: JSON.stringify({ status }) },
      token
    ),

  listRecipients: (token: string) => apiFetch<Recipient[]>('/api/v1/recipients', {}, token),
  createRecipient: (
    token: string,
    payload: { fullName: string; accountNumber: string; bankName?: string; nickname?: string }
  ) =>
    apiFetch<Recipient>(
      '/api/v1/recipients',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),
  deleteRecipient: (token: string, recipientId: string) =>
    apiFetch<void>(`/api/v1/recipients/${recipientId}`, { method: 'DELETE' }, token),

  deposit: (
    token: string,
    accountId: string,
    idempotencyKey: string,
    payload: { amount: number; category?: string; description?: string }
  ) =>
    apiFetch<Transaction>(
      `/api/v1/accounts/${accountId}/deposits`,
      {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify(payload),
      },
      token
    ),

  withdraw: (
    token: string,
    accountId: string,
    idempotencyKey: string,
    payload: { amount: number; category?: string; counterparty?: string; description?: string }
  ) =>
    apiFetch<Transaction>(
      `/api/v1/accounts/${accountId}/withdrawals`,
      {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify(payload),
      },
      token
    ),

  transfer: (
    token: string,
    idempotencyKey: string,
    payload: {
      sourceAccountId: string;
      targetAccountNumber: string;
      amount: number;
      category?: string;
      description?: string;
    }
  ) =>
    apiFetch<Transaction>(
      '/api/v1/transfers',
      {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify(payload),
      },
      token
    ),

  listTransactions: (
    token: string,
    accountId: string,
    params: {
      search?: string;
      types?: string[];
      categories?: string[];
      statuses?: string[];
      minAmount?: number;
      maxAmount?: number;
      from?: string;
      to?: string;
      sortBy?: 'date' | 'amount';
      sortDir?: 'asc' | 'desc';
      page?: number;
      size?: number;
    }
  ) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    params.types?.forEach((t) => qs.append('type', t));
    params.categories?.forEach((c) => qs.append('category', c));
    params.statuses?.forEach((s) => qs.append('status', s));
    if (params.minAmount !== undefined) qs.set('minAmount', String(params.minAmount));
    if (params.maxAmount !== undefined) qs.set('maxAmount', String(params.maxAmount));
    if (params.from) qs.set('from', params.from);
    if (params.to) qs.set('to', params.to);
    if (params.sortBy) qs.set('sortBy', params.sortBy);
    if (params.sortDir) qs.set('sortDir', params.sortDir);
    qs.set('page', String(params.page ?? 0));
    qs.set('size', String(params.size ?? 8));
    return apiFetch<TransactionPage>(
      `/api/v1/accounts/${accountId}/transactions?${qs.toString()}`,
      {},
      token
    );
  },

  downloadTransactionsCsv: async (
    token: string,
    accountId: string,
    params: { search?: string; types?: string[]; categories?: string[]; statuses?: string[]; minAmount?: number; maxAmount?: number }
  ) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    params.types?.forEach((t) => qs.append('type', t));
    params.categories?.forEach((c) => qs.append('category', c));
    params.statuses?.forEach((s) => qs.append('status', s));
    if (params.minAmount !== undefined) qs.set('minAmount', String(params.minAmount));
    if (params.maxAmount !== undefined) qs.set('maxAmount', String(params.maxAmount));
    const res = await fetch(
      `/api/v1/accounts/${accountId}/transactions/export.csv?${qs.toString()}`,
      { headers: { Authorization: token } }
    );
    if (!res.ok) throw new ApiError(res.status, 'EXPORT_FAILED', 'Could not export CSV.');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'finflow-transactions.csv';
    a.click();
    URL.revokeObjectURL(url);
  },

  getAccountReport: (
    token: string,
    accountId: string,
    groupBy: 'day' | 'week' | 'month' = 'day',
    days = 30
  ) =>
    apiFetch<AccountReport>(
      `/api/v1/accounts/${accountId}/reports?groupBy=${groupBy}&days=${days}`,
      {},
      token
    ),

  // Phase 2: Savings & Goals
  getSavingsOverview: (token: string) => apiFetch<SavingsOverview>('/api/v1/savings', {}, token),
  getSavingsDetail: (token: string, goalId: string) =>
    apiFetch<SavingsGoalDetail>(`/api/v1/savings/${goalId}`, {}, token),
  createSavingsGoal: (
    token: string,
    payload: {
      linkedAccountId?: string;
      name: string;
      icon: string;
      currency: Currency;
      targetAmount: number;
      targetDate?: string;
      roundUpsEnabled: boolean;
      monthlyRecurringEnabled: boolean;
      monthlyRecurringAmount?: number;
      smartStashEnabled: boolean;
    }
  ) =>
    apiFetch<SavingsGoal>('/api/v1/savings', { method: 'POST', body: JSON.stringify(payload) }, token),
  updateSavingsGoal: (
    token: string,
    goalId: string,
    payload: Partial<{
      name: string;
      icon: string;
      targetAmount: number;
      targetDate: string;
      roundUpsEnabled: boolean;
      monthlyRecurringEnabled: boolean;
      monthlyRecurringAmount: number;
      smartStashEnabled: boolean;
    }>
  ) =>
    apiFetch<SavingsGoal>(`/api/v1/savings/${goalId}`, { method: 'PATCH', body: JSON.stringify(payload) }, token),
  contributeToGoal: (token: string, goalId: string, sourceAccountId: string, amount: number) =>
    apiFetch<SavingsGoal>(
      `/api/v1/savings/${goalId}/contributions`,
      { method: 'POST', body: JSON.stringify({ sourceAccountId, amount }) },
      token
    ),
  deleteSavingsGoal: (token: string, goalId: string) =>
    apiFetch<void>(`/api/v1/savings/${goalId}`, { method: 'DELETE' }, token),

  // Phase 2: Recurring Payments
  listRecurringPayments: (token: string) =>
    apiFetch<RecurringOverview>('/api/v1/recurring-payments', {}, token),
  createRecurringPayment: (
    token: string,
    payload: {
      sourceAccountId: string;
      merchantName: string;
      subtitle?: string;
      amount: number;
      frequency: 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY';
      category: string;
      startDate: string;
      endDate?: string;
      overdraftProtection: boolean;
    }
  ) =>
    apiFetch<RecurringPayment>(
      '/api/v1/recurring-payments',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),
  updateRecurringPayment: (
    token: string,
    id: string,
    payload: Partial<{
      sourceAccountId: string;
      amount: number;
      frequency: 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY';
      nextPaymentDate: string;
      endDate: string;
      category: string;
    }>
  ) =>
    apiFetch<RecurringPayment>(
      `/api/v1/recurring-payments/${id}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      token
    ),
  pauseRecurringPayment: (token: string, id: string, duration: string) =>
    apiFetch<RecurringPayment>(
      `/api/v1/recurring-payments/${id}/pause`,
      { method: 'POST', body: JSON.stringify({ duration }) },
      token
    ),
  resumeRecurringPayment: (token: string, id: string) =>
    apiFetch<RecurringPayment>(`/api/v1/recurring-payments/${id}/resume`, { method: 'POST' }, token),
  deleteRecurringPayment: (token: string, id: string) =>
    apiFetch<void>(`/api/v1/recurring-payments/${id}`, { method: 'DELETE' }, token),

  // Phase 2: Profile & Settings
  getProfile: (token: string) => apiFetch<UserProfile>('/api/v1/profile', {}, token),
  updateProfile: (token: string, payload: Partial<UserProfile>) =>
    apiFetch<UserProfile>('/api/v1/profile', { method: 'PATCH', body: JSON.stringify(payload) }, token),
  changePassword: (token: string, currentPassword: string, newPassword: string) =>
    apiFetch<{ status: string; message: string }>(
      '/api/v1/profile/password',
      { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) },
      token
    ),

  // Phase 3: Cards
  listCards: (token: string) => apiFetch<BankCard[]>('/api/v1/cards', {}, token),
  requestCard: (
    token: string,
    payload: {
      accountId: string;
      cardType: 'PHYSICAL' | 'VIRTUAL';
      label: string;
      theme: string;
      holderName: string;
      deliveryAddress?: string;
    }
  ) => apiFetch<BankCard>('/api/v1/cards', { method: 'POST', body: JSON.stringify(payload) }, token),
  updateCardControls: (
    token: string,
    cardId: string,
    payload: Partial<{
      frozen: boolean;
      internationalEnabled: boolean;
      contactlessEnabled: boolean;
      dailyAtmLimit: number;
      dailyPurchaseLimit: number;
      billingAddress: string;
    }>
  ) =>
    apiFetch<BankCard>(`/api/v1/cards/${cardId}`, { method: 'PATCH', body: JSON.stringify(payload) }, token),
  changeCardPin: (token: string, cardId: string, accountPassword: string, newPin: string) =>
    apiFetch<{ status: string; message: string }>(
      `/api/v1/cards/${cardId}/pin`,
      { method: 'POST', body: JSON.stringify({ accountPassword, newPin }) },
      token
    ),
  reportCardLost: (token: string, cardId: string) =>
    apiFetch<void>(`/api/v1/cards/${cardId}/report-lost`, { method: 'POST' }, token),

  // Bulk Customer Onboarding & Ingestion
  listImports: (token: string, status?: string, page = 0, size = 10) => {
    const qs = new URLSearchParams({ page: String(page), size: String(size) });
    if (status) qs.set('status', status);
    return apiFetch<ImportOverview>(`/api/v1/imports?${qs.toString()}`, {}, token);
  },
  getImportJob: (token: string, jobId: string) =>
    apiFetch<ImportJob>(`/api/v1/imports/${jobId}`, {}, token),
  uploadImportCsv: async (token: string, file: File): Promise<ImportJob> => {
    const form = new FormData();
    form.append('file', file);
    const res = await fetch('/api/v1/imports', {
      method: 'POST',
      headers: { Authorization: token },
      body: form,
    });
    const text = await res.text();
    const body = text ? JSON.parse(text) : null;
    if (!res.ok) {
      throw new ApiError(
        res.status,
        body?.code || body?.title || 'UPLOAD_FAILED',
        body?.detail || body?.message || `Upload failed (${res.status})`
      );
    }
    return body as ImportJob;
  },
  runSampleImport: (token: string) =>
    apiFetch<ImportJob>('/api/v1/imports/sample', { method: 'POST' }, token),
  downloadSampleCsv: async (token: string) => {
    const res = await fetch('/api/v1/imports/sample.csv', {
      headers: { Authorization: token },
    });
    if (!res.ok) throw new ApiError(res.status, 'DOWNLOAD_FAILED', 'Could not download sample CSV.');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'customers-onboarding-10k.csv';
    a.click();
    URL.revokeObjectURL(url);
  },
  listImportErrors: (
    token: string,
    jobId: string,
    params: { errorType?: string; search?: string; page?: number; size?: number } = {}
  ) => {
    const qs = new URLSearchParams({
      page: String(params.page ?? 0),
      size: String(params.size ?? 20),
    });
    if (params.errorType) qs.set('errorType', params.errorType);
    if (params.search) qs.set('search', params.search);
    return apiFetch<ImportErrorPage>(`/api/v1/imports/${jobId}/errors?${qs.toString()}`, {}, token);
  },
  downloadImportErrorsCsv: async (
    token: string,
    jobId: string,
    jobReference: string,
    errorType?: string
  ) => {
    const qs = new URLSearchParams();
    if (errorType) qs.set('errorType', errorType);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await fetch(`/api/v1/imports/${jobId}/errors/export.csv${suffix}`, {
      headers: { Authorization: token },
    });
    if (!res.ok) throw new ApiError(res.status, 'EXPORT_FAILED', 'Could not export error report CSV.');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `import-errors-${jobReference}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  },
};
