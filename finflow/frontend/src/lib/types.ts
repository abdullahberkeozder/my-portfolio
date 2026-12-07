export type Currency = 'USD' | 'TRY';

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  role: string;
  tier: string;
}

export interface AuthSession {
  user: AuthUser;
  basicToken: string;
}

export interface DemoUserSummary {
  id: string;
  fullName: string;
  email: string;
  tier: string;
}

export interface Account {
  id: string;
  customerId: string;
  name: string;
  accountNumber: string;
  currency: Currency;
  balance: number;
  status: 'ACTIVE' | 'FROZEN' | 'CLOSED';
  createdAt: string;
}

export interface Recipient {
  id: string;
  fullName: string;
  accountNumber: string;
  bankName: string;
  nickname: string | null;
  createdAt: string;
}

export interface Transaction {
  id: string;
  referenceCode: string;
  type: 'DEPOSIT' | 'WITHDRAWAL' | 'TRANSFER';
  direction: 'IN' | 'OUT';
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED';
  currency: Currency;
  amount: number;
  sourceAccountId: string | null;
  targetAccountId: string | null;
  category: string;
  counterpartyName: string;
  description: string | null;
  failureReason: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface TransactionPage {
  items: Transaction[];
  totalCount: number;
  page: number;
  size: number;
  periodSpending: number;
}

export interface DailySpendPoint {
  label: string;
  date: string;
  amount: number;
  peak: boolean;
}

export interface CategoryBreakdown {
  category: string;
  amount: number;
  count: number;
}

export interface PeriodBucket {
  period: string;
  inflow: number;
  outflow: number;
  net: number;
}

export interface AccountReport {
  accountId: string;
  currency: Currency;
  totalInflow: number;
  totalOutflow: number;
  netFlow: number;
  succeededCount: number;
  failedCount: number;
  pendingCount: number;
  successRate: number;
  weeklySpendingTotal: number;
  weeklySpending: DailySpendPoint[];
  categoryBreakdown: CategoryBreakdown[];
  buckets: PeriodBucket[];
}

export interface GoalActivity {
  id: string;
  description: string;
  activityType: 'RECURRING' | 'MILESTONE' | 'INTEREST' | 'AUTO_SAVE' | 'CONTRIBUTION';
  amount: number;
  createdAt: string;
}

export interface SavingsGoal {
  id: string;
  linkedAccountId: string | null;
  name: string;
  icon: string;
  currency: Currency;
  targetAmount: number;
  savedAmount: number;
  progressPercent: number;
  targetDate: string | null;
  roundUpsEnabled: boolean;
  monthlyRecurringEnabled: boolean;
  monthlyRecurringAmount: number;
  smartStashEnabled: boolean;
  createdAt: string;
}

export interface SavingsOverview {
  totalSavedUsd: number;
  totalSavedTry: number;
  estimatedMonthlyInterestUsd: number;
  goals: SavingsGoal[];
}

export interface SavingsGoalDetail {
  goal: SavingsGoal;
  activities: GoalActivity[];
}

export interface RecurringPayment {
  id: string;
  sourceAccountId: string;
  sourceAccountName: string;
  merchantName: string;
  subtitle: string | null;
  currency: Currency;
  amount: number;
  frequency: 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY';
  category: string;
  nextPaymentDate: string;
  endDate: string | null;
  status: 'ACTIVE' | 'PAUSED' | 'CANCELLED';
  pauseUntil: string | null;
  overdraftProtection: boolean;
  createdAt: string;
}

export interface RecurringOverview {
  monthlyTotalUsd: number;
  activeCount: number;
  nextPaymentDue: string | null;
  items: RecurringPayment[];
}

export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  tier: string;
  phone: string | null;
  streetAddress: string | null;
  city: string | null;
  stateRegion: string | null;
  zipCode: string | null;
  twoFactorEnabled: boolean;
  biometricEnabled: boolean;
  emailNotifications: boolean;
  smsAlerts: boolean;
  pushNotifications: boolean;
}

export interface BankCard {
  id: string;
  accountId: string;
  accountName: string;
  currency: Currency;
  label: string;
  cardType: 'PHYSICAL' | 'VIRTUAL';
  network: string;
  theme: 'OBSIDIAN' | 'INDIGO' | 'EMERALD' | string;
  holderName: string;
  last4: string;
  maskedNumber: string;
  expiryDate: string;
  cvvCode: string;
  billingAddress: string | null;
  frozen: boolean;
  internationalEnabled: boolean;
  contactlessEnabled: boolean;
  dailyAtmLimit: number;
  dailyAtmMax: number;
  dailyPurchaseLimit: number;
  dailyPurchaseMax: number;
  status: 'ACTIVE' | 'FROZEN' | 'REPLACED';
  createdAt: string;
}

export interface ImportJob {
  id: string;
  jobReference: string;
  fileName: string;
  fileSizeBytes: number;
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'PARTIALLY_COMPLETED' | 'FAILED';
  totalRows: number;
  processedRows: number;
  succeededRows: number;
  failedRows: number;
  duplicateRows: number;
  progressPercent: number;
  durationMs: number;
  rowsPerSecond: number;
  failureSummary: string | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
}

export interface ImportOverview {
  totalJobs: number;
  totalOnboardedCustomers: number;
  activeJobs: number;
  items: ImportJob[];
  page: number;
  size: number;
  hasNext: boolean;
}

export interface ImportErrorRow {
  id: number;
  rowNumber: number;
  errorType: 'VALIDATION' | 'DUPLICATE';
  externalCustomerId: string | null;
  errorMessage: string;
  rawRecord: string | null;
  createdAt: string;
}

export interface ImportErrorPage {
  items: ImportErrorRow[];
  totalCount: number;
  page: number;
  size: number;
  hasNext: boolean;
}

