import { computed, Injectable, signal } from '@angular/core';

import { allocateContribution, type AllocationLine } from './allocation';
import { parseBackupCsv, serializeBackup } from './backup';
import { KittyDatabase } from './database';
import type {
  AppSettings,
  BackupData,
  Contribution,
  ContributionAllocation,
  ContributionHistoryRow,
  CreditLedgerEntry,
  Debt,
  DebtPayment,
  DebtSummary,
  ImportPreview,
  Member,
  MonthlyMemberStatus,
} from './models';
import { currentMonthKey, formatMonthLabel, generateId, isMonthKey, nowIso, todayDateKey } from './utils';

export const MONTHLY_MINIMUM_MINOR = 30_000;
export const SCHEMA_VERSION = 1;

export function defaultSettings(): AppSettings {
  return {
    id: 'settings',
    monthlyMinimumMinor: MONTHLY_MINIMUM_MINOR,
    fixedInterestPercent: 0,
    startMonth: currentMonthKey(),
    schemaVersion: SCHEMA_VERSION,
  };
}

function normalizeSettings(settings: AppSettings): AppSettings {
  const fixedInterestPercent =
    Number.isInteger(settings.fixedInterestPercent) && settings.fixedInterestPercent >= 0
      ? settings.fixedInterestPercent
      : 0;
  return { ...settings, fixedInterestPercent };
}

@Injectable({ providedIn: 'root' })
export class KittyStoreService {
  private readonly db = new KittyDatabase();
  private initPromise?: Promise<void>;

  readonly members = signal<Member[]>([]);
  readonly contributions = signal<Contribution[]>([]);
  readonly allocations = signal<ContributionAllocation[]>([]);
  readonly debts = signal<Debt[]>([]);
  readonly payments = signal<DebtPayment[]>([]);
  readonly credits = signal<CreditLedgerEntry[]>([]);
  readonly settings = signal<AppSettings>(defaultSettings());
  readonly loaded = signal(false);
  readonly loadError = signal<string | null>(null);

  readonly sortedMembers = computed(() =>
    [...this.members()].sort((a, b) => {
      if (a.active !== b.active) return a.active ? -1 : 1;
      return a.name.localeCompare(b.name);
    }),
  );

  readonly earliestAllocationMonth = computed(() => {
    let earliest: string | null = null;
    for (const allocation of this.allocations()) {
      if (isMonthKey(allocation.month) && (!earliest || allocation.month < earliest)) {
        earliest = allocation.month;
      }
    }
    return earliest;
  });

  readonly earliestSelectableMonth = computed(() => {
    const startMonth = this.settings().startMonth;
    const earliestAllocation = this.earliestAllocationMonth();
    return earliestAllocation && earliestAllocation < startMonth ? earliestAllocation : startMonth;
  });

  readonly activeMembers = computed(() =>
    this.members()
      .filter((member) => member.active)
      .sort((a, b) => a.name.localeCompare(b.name)),
  );

  readonly memberNameMap = computed(() => {
    const map = new Map<string, string>();
    for (const member of this.members()) map.set(member.id, member.name);
    return map;
  });

  readonly totalContributionsMinor = computed(() =>
    this.contributions().reduce((total, contribution) => total + contribution.amountMinor, 0),
  );

  readonly totalDebtPaymentsMinor = computed(() =>
    this.payments().reduce((total, payment) => total + payment.amountMinor, 0),
  );

  readonly totalDisbursedMinor = computed(() => this.debts().reduce((total, debt) => total + debt.principalMinor, 0));

  readonly balanceMinor = computed(
    () => this.totalContributionsMinor() + this.totalDebtPaymentsMinor() - this.totalDisbursedMinor(),
  );

  readonly memberCredits = computed(() => {
    const totals = new Map<string, number>();
    for (const entry of this.credits()) {
      totals.set(entry.memberId, (totals.get(entry.memberId) ?? 0) + entry.amountMinor);
    }
    return totals;
  });

  readonly debtSummaries = computed<DebtSummary[]>(() => {
    const paidByDebt = new Map<string, number>();
    for (const payment of this.payments()) {
      paidByDebt.set(payment.debtId, (paidByDebt.get(payment.debtId) ?? 0) + payment.appliedMinor);
    }

    const creditAppliedByDebt = new Map<string, number>();
    for (const credit of this.credits()) {
      if (credit.appliedDebtId && credit.amountMinor < 0) {
        creditAppliedByDebt.set(
          credit.appliedDebtId,
          (creditAppliedByDebt.get(credit.appliedDebtId) ?? 0) + Math.abs(credit.amountMinor),
        );
      }
    }

    const today = todayDateKey();
    const names = this.memberNameMap();

    return this.debts()
      .map((debt) => {
        const fixedInterestMinor = debt.fixedInterestMinor ?? 0;
        const totalOwedMinor = debt.principalMinor + fixedInterestMinor;
        const paidMinor = paidByDebt.get(debt.id) ?? 0;
        const appliedCreditMinor = creditAppliedByDebt.get(debt.id) ?? 0;
        const outstandingMinor = Math.max(0, totalOwedMinor - paidMinor - appliedCreditMinor);
        const overdue = outstandingMinor > 0 && !!debt.dueDate && debt.dueDate < today;
        return {
          debt,
          ownerName: names.get(debt.ownerMemberId) ?? 'Unknown member',
          fixedInterestMinor,
          totalOwedMinor,
          paidMinor,
          appliedCreditMinor,
          outstandingMinor,
          overdue,
        };
      })
      .sort((a, b) => b.debt.disbursedAt.localeCompare(a.debt.disbursedAt));
  });

  readonly totalOutstandingMinor = computed(() =>
    this.debtSummaries().reduce((total, summary) => total + summary.outstandingMinor, 0),
  );

  readonly overdueDebts = computed(() =>
    this.debtSummaries()
      .filter((summary) => summary.overdue)
      .sort((a, b) => (a.debt.dueDate ?? '').localeCompare(b.debt.dueDate ?? '')),
  );

  readonly contributionRows = computed<ContributionHistoryRow[]>(() => {
    const allocationsByContribution = new Map<string, ContributionAllocation[]>();
    for (const allocation of this.allocations()) {
      const list = allocationsByContribution.get(allocation.contributionId) ?? [];
      list.push(allocation);
      allocationsByContribution.set(allocation.contributionId, list);
    }

    const names = this.memberNameMap();
    return [...this.contributions()]
      .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
      .map((contribution) => ({
        contribution,
        memberName: names.get(contribution.memberId) ?? 'Unknown member',
        allocations: (allocationsByContribution.get(contribution.id) ?? []).sort((a, b) =>
          a.month.localeCompare(b.month),
        ),
      }));
  });

  init(): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = this.initialize();
    }
    return this.initPromise;
  }

  private async initialize(): Promise<void> {
    try {
      await this.db.open();
      const existingSettings = await this.db.settings.get('settings');
      const settings = normalizeSettings(existingSettings ?? defaultSettings());
      if (
        !existingSettings ||
        normalizeSettings(existingSettings).fixedInterestPercent !== existingSettings.fixedInterestPercent
      ) {
        await this.db.settings.put(settings);
      }
      await this.reload();
      this.loaded.set(true);
      this.loadError.set(null);
    } catch (error) {
      this.loadError.set(error instanceof Error ? error.message : 'Could not open local database.');
      throw error;
    }
  }

  async reload(): Promise<void> {
    const [members, contributions, allocations, debts, payments, credits, settings] = await Promise.all([
      this.db.members.toArray(),
      this.db.contributions.toArray(),
      this.db.allocations.toArray(),
      this.db.debts.toArray(),
      this.db.payments.toArray(),
      this.db.credits.toArray(),
      this.db.settings.get('settings'),
    ]);
    this.members.set(members);
    this.contributions.set(contributions);
    this.allocations.set(allocations);
    this.debts.set(debts);
    this.payments.set(payments);
    this.credits.set(credits);
    this.settings.set(normalizeSettings(settings ?? defaultSettings()));
  }

  monthlyContributedMinor(month: string): number {
    return this.allocations()
      .filter((allocation) => allocation.month === month)
      .reduce((total, allocation) => total + allocation.amountMinor, 0);
  }

  monthlyStatuses(month: string): MonthlyMemberStatus[] {
    const minimumMinor = this.settings().monthlyMinimumMinor;
    const totals = new Map<string, number>();
    const latestContribution = new Map<string, string>();
    const receivedAtByContribution = new Map(
      this.contributions().map((contribution) => [contribution.id, contribution.receivedAt]),
    );

    for (const allocation of this.allocations()) {
      if (allocation.month !== month) continue;
      totals.set(allocation.memberId, (totals.get(allocation.memberId) ?? 0) + allocation.amountMinor);
      const receivedAt = receivedAtByContribution.get(allocation.contributionId);
      if (receivedAt) {
        const previous = latestContribution.get(allocation.memberId);
        if (!previous || receivedAt > previous) {
          latestContribution.set(allocation.memberId, receivedAt);
        }
      }
    }

    return this.activeMembers().map((member) => {
      const creditedMinor = totals.get(member.id) ?? 0;
      const status = creditedMinor >= minimumMinor ? 'paid' : creditedMinor > 0 ? 'partial' : 'unpaid';
      return {
        member,
        month,
        creditedMinor,
        minimumMinor,
        status,
        lastContributionAt: latestContribution.get(member.id),
      };
    });
  }

  existingAllocationsByMonth(memberId: string): Record<string, number> {
    const totals: Record<string, number> = {};
    for (const allocation of this.allocations()) {
      if (allocation.memberId !== memberId) continue;
      totals[allocation.month] = (totals[allocation.month] ?? 0) + allocation.amountMinor;
    }
    return totals;
  }

  previewContribution(memberId: string, amountMinor: number, targetMonth?: string): AllocationLine[] {
    if (!memberId || !Number.isInteger(amountMinor) || amountMinor <= 0) return [];
    if (targetMonth && isMonthKey(targetMonth) && targetMonth < this.earliestSelectableMonth()) return [];
    const settings = this.settings();
    try {
      return allocateContribution({
        amountMinor,
        minimumMinor: settings.monthlyMinimumMinor,
        startMonth: settings.startMonth,
        existingByMonth: this.existingAllocationsByMonth(memberId),
        targetMonth: targetMonth || undefined,
      });
    } catch {
      return [];
    }
  }

  async addMember(name: string): Promise<Member> {
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Member name is required.');
    const duplicate = this.members().some(
      (member) => member.active && member.name.trim().toLowerCase() === trimmed.toLowerCase(),
    );
    if (duplicate) throw new Error(`An active member named "${trimmed}" already exists.`);

    const member: Member = {
      id: generateId('mem'),
      name: trimmed,
      active: true,
      createdAt: nowIso(),
    };
    await this.db.members.add(member);
    await this.reload();
    return member;
  }

  async renameMember(memberId: string, name: string): Promise<void> {
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Member name is required.');
    const duplicate = this.members().some(
      (member) => member.id !== memberId && member.active && member.name.trim().toLowerCase() === trimmed.toLowerCase(),
    );
    if (duplicate) throw new Error(`An active member named "${trimmed}" already exists.`);
    await this.db.members.update(memberId, { name: trimmed });
    await this.reload();
  }

  async setMemberActive(memberId: string, active: boolean): Promise<void> {
    await this.db.members.update(memberId, { active });
    await this.reload();
  }

  async recordContribution(input: {
    memberId: string;
    amountMinor: number;
    receivedAt: string;
    targetMonth?: string;
    note?: string;
  }): Promise<void> {
    const member = this.members().find((item) => item.id === input.memberId);
    if (!member) throw new Error('Select a member.');
    if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) {
      throw new Error('Enter a valid contribution amount.');
    }
    const settings = this.settings();
    const targetMonth = input.targetMonth || undefined;
    if (targetMonth) {
      if (!isMonthKey(targetMonth)) throw new Error('Select a valid target month.');
      const earliestMonth = this.earliestSelectableMonth();
      if (targetMonth < earliestMonth) {
        throw new Error(`Target month cannot be earlier than ${formatMonthLabel(earliestMonth)}.`);
      }
    }
    const allocations = allocateContribution({
      amountMinor: input.amountMinor,
      minimumMinor: settings.monthlyMinimumMinor,
      startMonth: settings.startMonth,
      existingByMonth: this.existingAllocationsByMonth(input.memberId),
      targetMonth,
    });

    const contributionId = generateId('con');
    const createdAt = nowIso();
    const contribution: Contribution = {
      id: contributionId,
      memberId: input.memberId,
      amountMinor: input.amountMinor,
      receivedAt: input.receivedAt,
      targetMonth,
      note: input.note?.trim() || undefined,
      createdAt,
    };
    const allocationRows: ContributionAllocation[] = allocations.map((line, index) => ({
      id: `${contributionId}_${index}`,
      contributionId,
      memberId: input.memberId,
      month: line.month,
      amountMinor: line.amountMinor,
    }));

    await this.db.transaction('rw', this.db.contributions, this.db.allocations, async () => {
      await this.db.contributions.add(contribution);
      if (allocationRows.length > 0) await this.db.allocations.bulkAdd(allocationRows);
    });
    await this.reload();
  }

  async recordDisbursement(input: {
    ownerMemberId: string;
    principalMinor: number;
    fixedInterestMinor?: number;
    disbursedAt: string;
    dueDate?: string;
    note?: string;
    applyCredit?: boolean;
  }): Promise<void> {
    const owner = this.members().find((item) => item.id === input.ownerMemberId);
    if (!owner) throw new Error('Select the member who owns this debt.');
    if (!Number.isInteger(input.principalMinor) || input.principalMinor <= 0) {
      throw new Error('Enter a valid disbursement amount.');
    }
    const appliedInterestPercent = this.settings().fixedInterestPercent ?? 0;
    const fixedInterestMinor =
      input.fixedInterestMinor ?? Math.round((input.principalMinor * appliedInterestPercent) / 100);
    if (!Number.isInteger(fixedInterestMinor) || fixedInterestMinor < 0) {
      throw new Error('Enter a valid fixed interest amount.');
    }

    const debtId = generateId('debt');
    const createdAt = nowIso();
    const debt: Debt = {
      id: debtId,
      ownerMemberId: input.ownerMemberId,
      principalMinor: input.principalMinor,
      fixedInterestMinor: fixedInterestMinor > 0 ? fixedInterestMinor : undefined,
      disbursedAt: input.disbursedAt,
      dueDate: input.dueDate || undefined,
      note: input.note?.trim() || undefined,
      createdAt,
    };

    const availableCredit = Math.max(0, this.memberCredits().get(input.ownerMemberId) ?? 0);
    const totalOwedMinor = input.principalMinor + fixedInterestMinor;
    const applyCreditMinor = input.applyCredit === false ? 0 : Math.min(availableCredit, totalOwedMinor);

    const creditEntry: CreditLedgerEntry | null =
      applyCreditMinor > 0
        ? {
            id: generateId('cr'),
            memberId: input.ownerMemberId,
            amountMinor: -applyCreditMinor,
            appliedDebtId: debtId,
            createdAt,
            note: 'Credit applied to disbursement',
          }
        : null;

    await this.db.transaction('rw', this.db.debts, this.db.credits, async () => {
      await this.db.debts.add(debt);
      if (creditEntry) await this.db.credits.add(creditEntry);
    });
    await this.reload();
  }

  async recordDebtPayment(input: {
    debtId: string;
    amountMinor: number;
    paidAt: string;
    payerMemberId?: string;
    payerName: string;
    note?: string;
  }): Promise<void> {
    const summary = this.debtSummaries().find((item) => item.debt.id === input.debtId);
    if (!summary) throw new Error('Select a debt.');
    if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) {
      throw new Error('Enter a valid payment amount.');
    }
    const payerName = input.payerName.trim();
    if (!payerName) throw new Error('Payer name is required.');

    const appliedMinor = Math.min(input.amountMinor, summary.outstandingMinor);
    const creditMinor = input.amountMinor - appliedMinor;
    const paymentId = generateId('pay');
    const createdAt = nowIso();

    const payment: DebtPayment = {
      id: paymentId,
      debtId: summary.debt.id,
      ownerMemberId: summary.debt.ownerMemberId,
      amountMinor: input.amountMinor,
      appliedMinor,
      creditMinor,
      paidAt: input.paidAt,
      payerMemberId: input.payerMemberId || undefined,
      payerName,
      note: input.note?.trim() || undefined,
      createdAt,
    };

    const creditEntry: CreditLedgerEntry | null =
      creditMinor > 0
        ? {
            id: generateId('cr'),
            memberId: summary.debt.ownerMemberId,
            amountMinor: creditMinor,
            sourcePaymentId: paymentId,
            createdAt,
            note: 'Overpayment credit',
          }
        : null;

    await this.db.transaction('rw', this.db.payments, this.db.credits, async () => {
      await this.db.payments.add(payment);
      if (creditEntry) await this.db.credits.add(creditEntry);
    });
    await this.reload();
  }

  async updateSettings(input: { monthlyMinimumMinor: number; fixedInterestPercent: number }): Promise<void> {
    if (!Number.isInteger(input.monthlyMinimumMinor) || input.monthlyMinimumMinor <= 0) {
      throw new Error('Enter a valid monthly minimum.');
    }
    if (!Number.isInteger(input.fixedInterestPercent) || input.fixedInterestPercent < 0) {
      throw new Error('Enter a whole number for fixed interest.');
    }
    const current = normalizeSettings(this.settings());
    await this.db.settings.put({
      ...current,
      monthlyMinimumMinor: input.monthlyMinimumMinor,
      fixedInterestPercent: input.fixedInterestPercent,
    });
    await this.reload();
  }

  async setStartMonth(month: string): Promise<void> {
    if (!isMonthKey(month)) throw new Error('Select a valid start month.');
    const current = normalizeSettings(this.settings());
    await this.db.settings.put({ ...current, startMonth: month });
    await this.reload();
  }

  async exportBackupCsv(): Promise<string> {
    const data: BackupData = {
      settings: this.settings(),
      members: this.members(),
      contributions: this.contributions(),
      allocations: this.allocations(),
      debts: this.debts(),
      payments: this.payments(),
      credits: this.credits(),
    };
    return serializeBackup(data);
  }

  parseBackup(content: string): ImportPreview {
    return parseBackupCsv(content);
  }

  async importBackup(preview: ImportPreview): Promise<void> {
    const data = preview.data;
    await this.db.transaction(
      'rw',
      [
        this.db.members,
        this.db.contributions,
        this.db.allocations,
        this.db.debts,
        this.db.payments,
        this.db.credits,
        this.db.settings,
      ],
      async () => {
        await this.db.members.clear();
        await this.db.contributions.clear();
        await this.db.allocations.clear();
        await this.db.debts.clear();
        await this.db.payments.clear();
        await this.db.credits.clear();
        await this.db.settings.clear();

        await this.db.settings.put(data.settings);
        if (data.members.length > 0) await this.db.members.bulkAdd(data.members);
        if (data.contributions.length > 0) await this.db.contributions.bulkAdd(data.contributions);
        if (data.allocations.length > 0) await this.db.allocations.bulkAdd(data.allocations);
        if (data.debts.length > 0) await this.db.debts.bulkAdd(data.debts);
        if (data.payments.length > 0) await this.db.payments.bulkAdd(data.payments);
        if (data.credits.length > 0) await this.db.credits.bulkAdd(data.credits);
      },
    );
    await this.reload();
  }
}
