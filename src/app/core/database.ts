import Dexie, { type Table } from 'dexie';

import type {
  AppSettings,
  AuthConfig,
  Contribution,
  ContributionAllocation,
  CreditLedgerEntry,
  Debt,
  DebtPayment,
  Member,
} from './models';

export class KittyDatabase extends Dexie {
  members!: Table<Member, string>;
  contributions!: Table<Contribution, string>;
  allocations!: Table<ContributionAllocation, string>;
  debts!: Table<Debt, string>;
  payments!: Table<DebtPayment, string>;
  credits!: Table<CreditLedgerEntry, string>;
  settings!: Table<AppSettings, string>;
  auth!: Table<AuthConfig, string>;

  constructor(name = 'kitty-pwa') {
    super(name);
    this.version(1).stores({
      members: 'id, name, active',
      contributions: 'id, memberId, receivedAt',
      allocations: 'id, contributionId, memberId, month',
      debts: 'id, ownerMemberId, dueDate',
      payments: 'id, debtId, ownerMemberId, payerMemberId, paidAt',
      credits: 'id, memberId, sourcePaymentId, appliedDebtId',
      settings: 'id',
    });
    this.version(2).stores({
      members: 'id, name, active',
      contributions: 'id, memberId, receivedAt',
      allocations: 'id, contributionId, memberId, month',
      debts: 'id, ownerMemberId, dueDate',
      payments: 'id, debtId, ownerMemberId, payerMemberId, paidAt',
      credits: 'id, memberId, sourcePaymentId, appliedDebtId',
      settings: 'id',
      auth: 'id',
    });
  }
}
