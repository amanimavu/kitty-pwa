import { allocateContribution } from './allocation';

describe('allocateContribution', () => {
  const base = {
    minimumMinor: 30_000,
    startMonth: '2026-01',
    existingByMonth: {},
  };

  it('credits one full month for KES 300', () => {
    expect(allocateContribution({ ...base, amountMinor: 30_000 })).toEqual([{ month: '2026-01', amountMinor: 30_000 }]);
  });

  it('credits two full months for KES 600', () => {
    expect(allocateContribution({ ...base, amountMinor: 60_000 })).toEqual([
      { month: '2026-01', amountMinor: 30_000 },
      { month: '2026-02', amountMinor: 30_000 },
    ]);
  });

  it('credits one full month and a partial next month for KES 450', () => {
    expect(allocateContribution({ ...base, amountMinor: 45_000 })).toEqual([
      { month: '2026-01', amountMinor: 30_000 },
      { month: '2026-02', amountMinor: 15_000 },
    ]);
  });

  it('completes an older partial month before crediting later months', () => {
    const existingByMonth = { '2026-01': 10_000 };
    expect(allocateContribution({ ...base, existingByMonth, amountMinor: 20_000 })).toEqual([
      { month: '2026-01', amountMinor: 20_000 },
    ]);
    expect(allocateContribution({ ...base, existingByMonth, amountMinor: 50_000 })).toEqual([
      { month: '2026-01', amountMinor: 20_000 },
      { month: '2026-02', amountMinor: 30_000 },
    ]);
  });

  it('finds the oldest unpaid month after fully credited months', () => {
    const existingByMonth = { '2026-01': 30_000, '2026-02': 30_000 };
    expect(allocateContribution({ ...base, existingByMonth, amountMinor: 15_000 })).toEqual([
      { month: '2026-03', amountMinor: 15_000 },
    ]);
  });

  it('rejects non-positive amounts', () => {
    expect(() => allocateContribution({ ...base, amountMinor: 0 })).toThrow();
    expect(() => allocateContribution({ ...base, amountMinor: -100 })).toThrow();
  });

  it('credits the full amount to an explicit target month above the minimum', () => {
    expect(allocateContribution({ ...base, amountMinor: 50_000, targetMonth: '2026-01' })).toEqual([
      { month: '2026-01', amountMinor: 50_000 },
    ]);
  });

  it('credits an explicit target month instead of an older partial month', () => {
    const existingByMonth = { '2026-01': 10_000 };
    expect(
      allocateContribution({
        ...base,
        existingByMonth,
        amountMinor: 45_000,
        targetMonth: '2026-03',
      }),
    ).toEqual([{ month: '2026-03', amountMinor: 45_000 }]);
  });
});
