import { addMonths, isMonthKey } from './utils';

export interface AllocationInput {
  amountMinor: number;
  minimumMinor: number;
  startMonth: string;
  existingByMonth: Record<string, number>;
  targetMonth?: string;
}

export interface AllocationLine {
  month: string;
  amountMinor: number;
}

/**
 * Allocate a contribution across monthly obligations.
 *
 * When an explicit target month is provided, the entire contribution is
 * credited to that month, even if it exceeds the monthly minimum.
 *
 * Otherwise:
 * 1. Oldest month with a partial balance (0 < credited < minimum).
 * 2. Oldest month from the configured start month with credited < minimum.
 *
 * Each untargeted month is capped at the minimum; surplus rolls chronologically forward.
 */
export function allocateContribution(input: AllocationInput): AllocationLine[] {
  const { amountMinor, minimumMinor, startMonth, existingByMonth } = input;

  if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
    throw new Error('Contribution amount must be greater than zero.');
  }
  if (!Number.isInteger(minimumMinor) || minimumMinor <= 0) {
    throw new Error('Monthly minimum must be greater than zero.');
  }
  if (!isMonthKey(startMonth)) {
    throw new Error(`Invalid start month: ${startMonth}`);
  }
  if (input.targetMonth !== undefined && !isMonthKey(input.targetMonth)) {
    throw new Error(`Invalid target month: ${input.targetMonth}`);
  }

  if (input.targetMonth) {
    return [{ month: input.targetMonth, amountMinor }];
  }

  const partialMonths = Object.keys(existingByMonth)
    .filter((month) => {
      const credited = existingByMonth[month] ?? 0;
      return credited > 0 && credited < minimumMinor;
    })
    .sort();

  let currentMonth: string;
  if (partialMonths.length > 0) {
    currentMonth = partialMonths[0];
  } else {
    currentMonth = startMonth;
    let guard = 0;
    while ((existingByMonth[currentMonth] ?? 0) >= minimumMinor && guard < 100000) {
      currentMonth = addMonths(currentMonth, 1);
      guard += 1;
    }
  }

  const result: AllocationLine[] = [];
  let remaining = amountMinor;
  let guard = 0;

  while (remaining > 0 && guard < 100000) {
    const credited = existingByMonth[currentMonth] ?? 0;
    const capacity = Math.max(0, minimumMinor - credited);
    if (capacity > 0) {
      const take = Math.min(remaining, capacity);
      result.push({ month: currentMonth, amountMinor: take });
      remaining -= take;
    }
    currentMonth = addMonths(currentMonth, 1);
    guard += 1;
  }

  if (remaining > 0) {
    throw new Error('Could not allocate contribution amount.');
  }

  return result;
}
