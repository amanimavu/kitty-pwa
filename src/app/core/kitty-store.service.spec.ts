import { KittyStoreService } from './kitty-store.service';

function deleteDatabase(name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => resolve();
  });
}

describe('KittyStoreService', () => {
  let store: KittyStoreService;

  beforeEach(async () => {
    await deleteDatabase('kitty-pwa');
    store = new KittyStoreService();
    await store.init();
    await store.setStartMonth('2026-01');
  });

  afterEach(async () => {
    const db = (store as unknown as { db: { close: () => void } }).db;
    db.close();
    await deleteDatabase('kitty-pwa');
  });

  it('records partial contributions and completes the oldest partial month first', async () => {
    const john = await store.addMember('John');
    await store.recordContribution({
      memberId: john.id,
      amountMinor: 15_000,
      receivedAt: '2026-01-05T10:00:00.000Z',
    });

    let status = store.monthlyStatuses('2026-01').find((item) => item.member.id === john.id);
    expect(status?.status).toBe('partial');
    expect(status?.creditedMinor).toBe(15_000);

    await store.recordContribution({
      memberId: john.id,
      amountMinor: 20_000,
      receivedAt: '2026-01-06T10:00:00.000Z',
    });

    status = store.monthlyStatuses('2026-01').find((item) => item.member.id === john.id);
    expect(status?.status).toBe('paid');
    expect(status?.creditedMinor).toBe(30_000);
    expect(store.existingAllocationsByMonth(john.id)).toEqual({
      '2026-01': 30_000,
      '2026-02': 5_000,
    });
  });

  it('allows placing more than the minimum on a target month without spilling to other months', async () => {
    const john = await store.addMember('John');
    await store.recordContribution({
      memberId: john.id,
      amountMinor: 50_000,
      receivedAt: '2026-01-10T10:00:00.000Z',
      targetMonth: '2026-03',
    });

    const march = store.monthlyStatuses('2026-03').find((item) => item.member.id === john.id);
    expect(march?.status).toBe('paid');
    expect(march?.creditedMinor).toBe(50_000);
    expect(store.monthlyStatuses('2026-01').find((item) => item.member.id === john.id)?.status).toBe('unpaid');
    expect(store.existingAllocationsByMonth(john.id)).toEqual({ '2026-03': 50_000 });
  });

  it('adds fixed interest to the total owed without changing the disbursed principal', async () => {
    const john = await store.addMember('John');
    await store.recordDisbursement({
      ownerMemberId: john.id,
      principalMinor: 50_000,
      fixedInterestMinor: 5_000,
      disbursedAt: '2026-01-15T10:00:00.000Z',
    });

    const debt = store.debtSummaries()[0];
    expect(debt.fixedInterestMinor).toBe(5_000);
    expect(debt.totalOwedMinor).toBe(55_000);
    expect(debt.outstandingMinor).toBe(55_000);
    expect(store.totalDisbursedMinor()).toBe(50_000);
  });

  it('credits debt payments to the owner when another member pays, and tracks overpayment credit', async () => {
    const john = await store.addMember('John');
    const jane = await store.addMember('Jane');

    await store.recordDisbursement({
      ownerMemberId: john.id,
      principalMinor: 50_000,
      disbursedAt: '2026-01-15T10:00:00.000Z',
      dueDate: '2026-01-20',
    });

    const debt = store.debtSummaries()[0];
    expect(debt.outstandingMinor).toBe(50_000);
    expect(debt.overdue).toBe(true);

    await store.recordDebtPayment({
      debtId: debt.debt.id,
      amountMinor: 20_000,
      paidAt: '2026-01-21T10:00:00.000Z',
      payerMemberId: jane.id,
      payerName: 'Jane',
    });

    expect(store.debtSummaries()[0].outstandingMinor).toBe(30_000);
    expect(store.debtSummaries()[0].debt.ownerMemberId).toBe(john.id);

    await store.recordDebtPayment({
      debtId: debt.debt.id,
      amountMinor: 40_000,
      paidAt: '2026-01-22T10:00:00.000Z',
      payerMemberId: jane.id,
      payerName: 'Jane',
    });

    expect(store.debtSummaries()[0].outstandingMinor).toBe(0);
    expect(store.memberCredits().get(john.id)).toBe(10_000);
    expect(store.memberCredits().get(jane.id) ?? 0).toBe(0);
    expect(store.balanceMinor()).toBe(10_000);

    await store.recordDisbursement({
      ownerMemberId: john.id,
      principalMinor: 30_000,
      disbursedAt: '2026-01-23T10:00:00.000Z',
      applyCredit: true,
    });

    const newDebt = store.debtSummaries().find((summary) => summary.debt.principalMinor === 30_000);
    expect(newDebt?.outstandingMinor).toBe(20_000);
    expect(newDebt?.appliedCreditMinor).toBe(10_000);
    expect(store.memberCredits().get(john.id)).toBe(0);
    expect(store.balanceMinor()).toBe(-20_000);
  });

  it('updates settings and applies the configured minimum and fixed interest percentage', async () => {
    const john = await store.addMember('John');
    await store.updateSettings({ monthlyMinimumMinor: 50_000, fixedInterestPercent: 10 });

    expect(store.settings().monthlyMinimumMinor).toBe(50_000);
    expect(store.settings().fixedInterestPercent).toBe(10);

    await store.recordContribution({
      memberId: john.id,
      amountMinor: 50_000,
      receivedAt: '2026-01-05T10:00:00.000Z',
    });
    const status = store.monthlyStatuses('2026-01').find((item) => item.member.id === john.id);
    expect(status?.status).toBe('paid');
    expect(status?.minimumMinor).toBe(50_000);

    await store.recordDisbursement({
      ownerMemberId: john.id,
      principalMinor: 50_000,
      disbursedAt: '2026-01-15T10:00:00.000Z',
    });
    const debt = store.debtSummaries()[0];
    expect(debt.fixedInterestMinor).toBe(5_000);
    expect(debt.totalOwedMinor).toBe(55_000);
  });

  it('enforces the earliest selectable month for targets and existing history', async () => {
    const john = await store.addMember('John');
    await expect(
      store.recordContribution({
        memberId: john.id,
        amountMinor: 30_000,
        receivedAt: '2026-01-05T10:00:00.000Z',
        targetMonth: '2025-12',
      }),
    ).rejects.toThrow('Target month cannot be earlier');
    expect(store.previewContribution(john.id, 30_000, '2025-12')).toEqual([]);

    await store.recordContribution({
      memberId: john.id,
      amountMinor: 30_000,
      receivedAt: '2026-01-05T10:00:00.000Z',
    });
    await store.setStartMonth('2026-04');

    expect(store.earliestSelectableMonth()).toBe('2026-01');
    await store.recordContribution({
      memberId: john.id,
      amountMinor: 30_000,
      receivedAt: '2026-01-06T10:00:00.000Z',
      targetMonth: '2026-01',
    });
    expect(store.existingAllocationsByMonth(john.id)['2026-01']).toBe(60_000);
  });

  it('exports and restores a backup', async () => {
    const john = await store.addMember('John');
    await store.recordContribution({
      memberId: john.id,
      amountMinor: 45_000,
      receivedAt: '2026-01-10T09:00:00.000Z',
      note: 'January and February',
    });

    const csv = await store.exportBackupCsv();
    const preview = store.parseBackup(csv);
    expect(preview.counts.members).toBe(1);
    expect(preview.counts.contributions).toBe(1);

    await store.addMember('Extra');
    expect(store.members()).toHaveLength(2);

    await store.importBackup(preview);
    expect(store.members().map((member) => member.name)).toEqual(['John']);
    expect(store.balanceMinor()).toBe(45_000);
  });
});
