import { parseBackupCsv, serializeBackup } from './backup';
import type { BackupData } from './models';

function sampleBackup(): BackupData {
  return {
    settings: {
      id: 'settings',
      monthlyMinimumMinor: 30_000,
      fixedInterestPercent: 10,
      startMonth: '2026-01',
      schemaVersion: 1,
    },
    members: [
      { id: 'mem_john', name: 'John', active: true, createdAt: '2026-01-01T08:00:00.000Z' },
      { id: 'mem_jane', name: 'Jane', active: true, createdAt: '2026-01-01T08:05:00.000Z' },
    ],
    contributions: [
      {
        id: 'con_1',
        memberId: 'mem_john',
        amountMinor: 45_000,
        receivedAt: '2026-01-10T09:00:00.000Z',
        targetMonth: undefined,
        note: 'M-Pesa, January',
        createdAt: '2026-01-10T09:00:01.000Z',
      },
    ],
    allocations: [
      {
        id: 'con_1_0',
        contributionId: 'con_1',
        memberId: 'mem_john',
        month: '2026-01',
        amountMinor: 30_000,
      },
      {
        id: 'con_1_1',
        contributionId: 'con_1',
        memberId: 'mem_john',
        month: '2026-02',
        amountMinor: 15_000,
      },
    ],
    debts: [
      {
        id: 'debt_1',
        ownerMemberId: 'mem_john',
        principalMinor: 50_000,
        fixedInterestMinor: 5_000,
        disbursedAt: '2026-01-15T10:00:00.000Z',
        dueDate: '2026-01-30',
        note: 'School fees',
        createdAt: '2026-01-15T10:00:01.000Z',
      },
    ],
    payments: [
      {
        id: 'pay_1',
        debtId: 'debt_1',
        ownerMemberId: 'mem_john',
        payerMemberId: 'mem_jane',
        payerName: 'Jane',
        amountMinor: 60_000,
        appliedMinor: 50_000,
        creditMinor: 10_000,
        paidAt: '2026-01-20T11:00:00.000Z',
        note: 'Cleared with extra',
        createdAt: '2026-01-20T11:00:01.000Z',
      },
    ],
    credits: [
      {
        id: 'cr_1',
        memberId: 'mem_john',
        amountMinor: 10_000,
        sourcePaymentId: 'pay_1',
        createdAt: '2026-01-20T11:00:01.000Z',
        note: 'Overpayment credit',
      },
    ],
  };
}

describe('CSV backup', () => {
  it('round-trips all records through CSV', () => {
    const original = sampleBackup();
    const csv = serializeBackup(original, '2026-01-21T12:00:00.000Z');
    const parsed = parseBackupCsv(csv);
    expect(parsed.data).toEqual(original);
    expect(parsed.counts).toEqual({
      members: 2,
      contributions: 1,
      allocations: 2,
      debts: 1,
      payments: 1,
      credits: 1,
    });
  });

  it('rejects a CSV with an unknown relationship', () => {
    const csv = serializeBackup(sampleBackup()).replace('mem_john', 'mem_missing');
    expect(() => parseBackupCsv(csv)).toThrow(/unknown/i);
  });

  it('rejects a CSV missing required columns', () => {
    expect(() => parseBackupCsv('record_type,id\nmeta,1\n')).toThrow(/missing columns/i);
  });

  it('defaults fixed interest to 0 for legacy backups without the column value', () => {
    const csv = serializeBackup(sampleBackup()).replace(/^settings,.*$/m, (line) => line.replace(/,10,/, ',,'));
    const parsed = parseBackupCsv(csv);
    expect(parsed.data.settings.fixedInterestPercent).toBe(0);
  });
});
