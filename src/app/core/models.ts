export type ContributionStatus = 'paid' | 'partial' | 'unpaid';

export interface Member {
  id: string;
  name: string;
  active: boolean;
  createdAt: string;
}

export interface Contribution {
  id: string;
  memberId: string;
  amountMinor: number;
  receivedAt: string;
  targetMonth?: string;
  note?: string;
  createdAt: string;
}

export interface ContributionAllocation {
  id: string;
  contributionId: string;
  memberId: string;
  month: string;
  amountMinor: number;
}

export interface Debt {
  id: string;
  ownerMemberId: string;
  principalMinor: number;
  fixedInterestMinor?: number;
  disbursedAt: string;
  dueDate?: string;
  note?: string;
  createdAt: string;
}

export interface DebtPayment {
  id: string;
  debtId: string;
  ownerMemberId: string;
  amountMinor: number;
  appliedMinor: number;
  creditMinor: number;
  paidAt: string;
  payerMemberId?: string;
  payerName: string;
  note?: string;
  createdAt: string;
}

export interface CreditLedgerEntry {
  id: string;
  memberId: string;
  amountMinor: number;
  sourcePaymentId?: string;
  appliedDebtId?: string;
  createdAt: string;
  note?: string;
}

export interface AppSettings {
  id: 'settings';
  monthlyMinimumMinor: number;
  fixedInterestPercent: number;
  startMonth: string;
  schemaVersion: number;
}

export interface BiometricCredential {
  credentialId: string;
  publicKey: JsonWebKey;
  algorithm: number;
  transports?: AuthenticatorTransport[];
  signCount: number;
  createdAt: string;
}

export interface AuthConfig {
  id: 'auth';
  enabled: boolean;
  pinSalt: string;
  pinHash: string;
  pinIterations: number;
  biometric?: BiometricCredential;
}

export interface MonthlyMemberStatus {
  member: Member;
  month: string;
  creditedMinor: number;
  minimumMinor: number;
  status: ContributionStatus;
  lastContributionAt?: string;
}

export interface DebtSummary {
  debt: Debt;
  ownerName: string;
  fixedInterestMinor: number;
  totalOwedMinor: number;
  paidMinor: number;
  appliedCreditMinor: number;
  outstandingMinor: number;
  overdue: boolean;
}

export interface ContributionHistoryRow {
  contribution: Contribution;
  memberName: string;
  allocations: ContributionAllocation[];
}

export interface BackupData {
  settings: AppSettings;
  members: Member[];
  contributions: Contribution[];
  allocations: ContributionAllocation[];
  debts: Debt[];
  payments: DebtPayment[];
  credits: CreditLedgerEntry[];
}

export interface ImportPreview {
  data: BackupData;
  counts: {
    members: number;
    contributions: number;
    allocations: number;
    debts: number;
    payments: number;
    credits: number;
  };
}
