import type {
  AppSettings,
  BackupData,
  Contribution,
  ContributionAllocation,
  CreditLedgerEntry,
  Debt,
  DebtPayment,
  ImportPreview,
  Member,
} from './models';
import { isMonthKey, nowIso } from './utils';

export const BACKUP_SCHEMA_VERSION = 1;

const BACKUP_COLUMNS = [
  'record_type',
  'schema_version',
  'id',
  'member_id',
  'contribution_id',
  'debt_id',
  'owner_member_id',
  'payer_member_id',
  'payer_name',
  'name',
  'active',
  'amount_minor',
  'interest_minor',
  'interest_percent',
  'applied_minor',
  'credit_minor',
  'month',
  'timestamp',
  'due_date',
  'note',
  'source_payment_id',
  'applied_debt_id',
  'created_at',
] as const;

type BackupColumn = (typeof BACKUP_COLUMNS)[number];
type BackupRow = Partial<Record<BackupColumn, unknown>>;

const OPTIONAL_BACKUP_COLUMNS = new Set<BackupColumn>(['interest_minor', 'interest_percent']);

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

function csvRow(row: BackupRow): string {
  return BACKUP_COLUMNS.map((column) => csvCell(row[column])).join(',');
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (inQuotes) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (char === '\r') {
      if (text[index + 1] === '\n') index += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((value) => value.some((entry) => entry.trim() !== ''));
}

export function serializeBackup(data: BackupData, exportedAt = nowIso()): string {
  const rows: BackupRow[] = [];

  rows.push({
    record_type: 'meta',
    schema_version: BACKUP_SCHEMA_VERSION,
    timestamp: exportedAt,
  });

  rows.push({
    record_type: 'settings',
    schema_version: data.settings.schemaVersion,
    id: data.settings.id,
    amount_minor: data.settings.monthlyMinimumMinor,
    interest_percent: data.settings.fixedInterestPercent,
    month: data.settings.startMonth,
  });

  for (const member of data.members) {
    rows.push({
      record_type: 'member',
      id: member.id,
      name: member.name,
      active: member.active,
      created_at: member.createdAt,
    });
  }

  for (const contribution of data.contributions) {
    rows.push({
      record_type: 'contribution',
      id: contribution.id,
      member_id: contribution.memberId,
      amount_minor: contribution.amountMinor,
      month: contribution.targetMonth,
      timestamp: contribution.receivedAt,
      note: contribution.note,
      created_at: contribution.createdAt,
    });
  }

  for (const allocation of data.allocations) {
    rows.push({
      record_type: 'allocation',
      id: allocation.id,
      contribution_id: allocation.contributionId,
      member_id: allocation.memberId,
      amount_minor: allocation.amountMinor,
      month: allocation.month,
    });
  }

  for (const debt of data.debts) {
    rows.push({
      record_type: 'debt',
      id: debt.id,
      owner_member_id: debt.ownerMemberId,
      amount_minor: debt.principalMinor,
      interest_minor: debt.fixedInterestMinor,
      timestamp: debt.disbursedAt,
      due_date: debt.dueDate,
      note: debt.note,
      created_at: debt.createdAt,
    });
  }

  for (const payment of data.payments) {
    rows.push({
      record_type: 'payment',
      id: payment.id,
      debt_id: payment.debtId,
      owner_member_id: payment.ownerMemberId,
      payer_member_id: payment.payerMemberId,
      payer_name: payment.payerName,
      amount_minor: payment.amountMinor,
      applied_minor: payment.appliedMinor,
      credit_minor: payment.creditMinor,
      timestamp: payment.paidAt,
      note: payment.note,
      created_at: payment.createdAt,
    });
  }

  for (const credit of data.credits) {
    rows.push({
      record_type: 'credit',
      id: credit.id,
      member_id: credit.memberId,
      amount_minor: credit.amountMinor,
      source_payment_id: credit.sourcePaymentId,
      applied_debt_id: credit.appliedDebtId,
      timestamp: credit.createdAt,
      note: credit.note,
    });
  }

  return `${[BACKUP_COLUMNS.join(','), ...rows.map(csvRow)].join('\n')}\n`;
}

function parseBoolean(value: string): boolean {
  return value.trim().toLowerCase() === 'true';
}

function parseInteger(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : null;
}

function isValidTimestamp(value: string): boolean {
  return value.trim() !== '' && !Number.isNaN(new Date(value).getTime());
}

export function parseBackupCsv(text: string): ImportPreview {
  const rawRows = parseCsv(text);
  if (rawRows.length === 0) {
    throw new Error('The backup file is empty.');
  }

  const header = rawRows[0].map((cell) => cell.trim());
  const missing = BACKUP_COLUMNS.filter((column) => !OPTIONAL_BACKUP_COLUMNS.has(column) && !header.includes(column));
  if (missing.length > 0) {
    throw new Error(`Backup file is missing columns: ${missing.join(', ')}`);
  }

  const indexOf = new Map(header.map((name, index) => [name, index]));
  const get = (row: string[], column: BackupColumn): string => {
    const index = indexOf.get(column);
    return index === undefined ? '' : (row[index] ?? '').trim();
  };

  const errors: string[] = [];
  let metaSeen = false;
  let schemaVersion: number | null = null;
  let settings: AppSettings | undefined;
  const members: Member[] = [];
  const contributions: Contribution[] = [];
  const allocations: ContributionAllocation[] = [];
  const debts: Debt[] = [];
  const payments: DebtPayment[] = [];
  const credits: CreditLedgerEntry[] = [];

  for (let rowIndex = 1; rowIndex < rawRows.length; rowIndex += 1) {
    const row = rawRows[rowIndex];
    const line = rowIndex + 1;
    const type = get(row, 'record_type');

    switch (type) {
      case 'meta': {
        metaSeen = true;
        schemaVersion = parseInteger(get(row, 'schema_version'));
        if (schemaVersion !== BACKUP_SCHEMA_VERSION) {
          errors.push(`Row ${line}: unsupported backup schema version "${get(row, 'schema_version')}".`);
        }
        break;
      }
      case 'settings': {
        const minimum = parseInteger(get(row, 'amount_minor'));
        const interestPercent = parseInteger(get(row, 'interest_percent'));
        const startMonth = get(row, 'month');
        const version = parseInteger(get(row, 'schema_version')) ?? BACKUP_SCHEMA_VERSION;
        if (minimum === null || minimum <= 0) {
          errors.push(`Row ${line}: settings minimum must be a positive integer.`);
          break;
        }
        if (interestPercent !== null && interestPercent < 0) {
          errors.push(`Row ${line}: settings fixed interest must be a non-negative integer.`);
          break;
        }
        if (!isMonthKey(startMonth)) {
          errors.push(`Row ${line}: settings start month is invalid.`);
          break;
        }
        settings = {
          id: 'settings',
          monthlyMinimumMinor: minimum,
          fixedInterestPercent: interestPercent ?? 0,
          startMonth,
          schemaVersion: version,
        };
        break;
      }
      case 'member': {
        const id = get(row, 'id');
        const name = get(row, 'name');
        const createdAt = get(row, 'created_at');
        if (!id || !name) {
          errors.push(`Row ${line}: member requires id and name.`);
          break;
        }
        if (!isValidTimestamp(createdAt)) {
          errors.push(`Row ${line}: member has an invalid created_at.`);
          break;
        }
        members.push({ id, name, active: parseBoolean(get(row, 'active')), createdAt });
        break;
      }
      case 'contribution': {
        const id = get(row, 'id');
        const memberId = get(row, 'member_id');
        const amount = parseInteger(get(row, 'amount_minor'));
        const receivedAt = get(row, 'timestamp');
        const createdAt = get(row, 'created_at');
        const targetMonth = get(row, 'month') || undefined;
        if (!id || !memberId || amount === null || amount <= 0) {
          errors.push(`Row ${line}: contribution requires id, member, and positive amount.`);
          break;
        }
        if (!isValidTimestamp(receivedAt) || !isValidTimestamp(createdAt)) {
          errors.push(`Row ${line}: contribution has an invalid timestamp.`);
          break;
        }
        if (targetMonth !== undefined && !isMonthKey(targetMonth)) {
          errors.push(`Row ${line}: contribution target month is invalid.`);
          break;
        }
        contributions.push({
          id,
          memberId,
          amountMinor: amount,
          receivedAt,
          targetMonth,
          note: get(row, 'note') || undefined,
          createdAt,
        });
        break;
      }
      case 'allocation': {
        const id = get(row, 'id');
        const contributionId = get(row, 'contribution_id');
        const memberId = get(row, 'member_id');
        const amount = parseInteger(get(row, 'amount_minor'));
        const month = get(row, 'month');
        if (!id || !contributionId || !memberId || amount === null || amount <= 0 || !isMonthKey(month)) {
          errors.push(`Row ${line}: allocation is invalid.`);
          break;
        }
        allocations.push({ id, contributionId, memberId, month, amountMinor: amount });
        break;
      }
      case 'debt': {
        const id = get(row, 'id');
        const ownerMemberId = get(row, 'owner_member_id');
        const amount = parseInteger(get(row, 'amount_minor'));
        const interest = parseInteger(get(row, 'interest_minor'));
        const disbursedAt = get(row, 'timestamp');
        const createdAt = get(row, 'created_at');
        const dueDate = get(row, 'due_date') || undefined;
        if (!id || !ownerMemberId || amount === null || amount <= 0) {
          errors.push(`Row ${line}: debt requires id, owner, and positive amount.`);
          break;
        }
        if (interest !== null && interest < 0) {
          errors.push(`Row ${line}: debt fixed interest cannot be negative.`);
          break;
        }
        if (!isValidTimestamp(disbursedAt) || !isValidTimestamp(createdAt)) {
          errors.push(`Row ${line}: debt has an invalid timestamp.`);
          break;
        }
        if (dueDate !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
          errors.push(`Row ${line}: debt due date is invalid.`);
          break;
        }
        debts.push({
          id,
          ownerMemberId,
          principalMinor: amount,
          fixedInterestMinor: interest !== null && interest > 0 ? interest : undefined,
          disbursedAt,
          dueDate,
          note: get(row, 'note') || undefined,
          createdAt,
        });
        break;
      }
      case 'payment': {
        const id = get(row, 'id');
        const debtId = get(row, 'debt_id');
        const ownerMemberId = get(row, 'owner_member_id');
        const amount = parseInteger(get(row, 'amount_minor'));
        const applied = parseInteger(get(row, 'applied_minor'));
        const credit = parseInteger(get(row, 'credit_minor'));
        const paidAt = get(row, 'timestamp');
        const payerName = get(row, 'payer_name');
        const createdAt = get(row, 'created_at');
        if (
          !id ||
          !debtId ||
          !ownerMemberId ||
          amount === null ||
          amount <= 0 ||
          applied === null ||
          credit === null ||
          applied < 0 ||
          credit < 0 ||
          applied + credit !== amount ||
          !payerName
        ) {
          errors.push(`Row ${line}: payment is invalid.`);
          break;
        }
        if (!isValidTimestamp(paidAt) || !isValidTimestamp(createdAt)) {
          errors.push(`Row ${line}: payment has an invalid timestamp.`);
          break;
        }
        payments.push({
          id,
          debtId,
          ownerMemberId,
          amountMinor: amount,
          appliedMinor: applied,
          creditMinor: credit,
          paidAt,
          payerMemberId: get(row, 'payer_member_id') || undefined,
          payerName,
          note: get(row, 'note') || undefined,
          createdAt,
        });
        break;
      }
      case 'credit': {
        const id = get(row, 'id');
        const memberId = get(row, 'member_id');
        const amount = parseInteger(get(row, 'amount_minor'));
        const createdAt = get(row, 'timestamp');
        if (!id || !memberId || amount === null || amount === 0) {
          errors.push(`Row ${line}: credit entry is invalid.`);
          break;
        }
        if (!isValidTimestamp(createdAt)) {
          errors.push(`Row ${line}: credit entry has an invalid timestamp.`);
          break;
        }
        credits.push({
          id,
          memberId,
          amountMinor: amount,
          sourcePaymentId: get(row, 'source_payment_id') || undefined,
          appliedDebtId: get(row, 'applied_debt_id') || undefined,
          createdAt,
          note: get(row, 'note') || undefined,
        });
        break;
      }
      default:
        errors.push(`Row ${line}: unknown record_type "${type}".`);
    }
  }

  if (!metaSeen) errors.push('Backup file is missing its meta record.');
  if (!settings) errors.push('Backup file is missing settings.');

  const memberIds = new Set(members.map((member) => member.id));
  const contributionIds = new Set(contributions.map((contribution) => contribution.id));
  const debtIds = new Set(debts.map((debt) => debt.id));

  for (const contribution of contributions) {
    if (!memberIds.has(contribution.memberId)) {
      errors.push(`Contribution ${contribution.id}: unknown member ${contribution.memberId}.`);
    }
  }
  for (const allocation of allocations) {
    if (!contributionIds.has(allocation.contributionId)) {
      errors.push(`Allocation ${allocation.id}: unknown contribution ${allocation.contributionId}.`);
    }
    if (!memberIds.has(allocation.memberId)) {
      errors.push(`Allocation ${allocation.id}: unknown member ${allocation.memberId}.`);
    }
  }
  for (const debt of debts) {
    if (!memberIds.has(debt.ownerMemberId)) {
      errors.push(`Debt ${debt.id}: unknown owner member ${debt.ownerMemberId}.`);
    }
  }
  for (const payment of payments) {
    if (!debtIds.has(payment.debtId)) {
      errors.push(`Payment ${payment.id}: unknown debt ${payment.debtId}.`);
    }
    if (!memberIds.has(payment.ownerMemberId)) {
      errors.push(`Payment ${payment.id}: unknown owner member ${payment.ownerMemberId}.`);
    }
    if (payment.payerMemberId && !memberIds.has(payment.payerMemberId)) {
      errors.push(`Payment ${payment.id}: unknown payer member ${payment.payerMemberId}.`);
    }
  }
  for (const credit of credits) {
    if (!memberIds.has(credit.memberId)) {
      errors.push(`Credit ${credit.id}: unknown member ${credit.memberId}.`);
    }
    if (credit.appliedDebtId && !debtIds.has(credit.appliedDebtId)) {
      errors.push(`Credit ${credit.id}: unknown debt ${credit.appliedDebtId}.`);
    }
  }

  if (errors.length > 0 || !settings || schemaVersion !== BACKUP_SCHEMA_VERSION) {
    throw new Error(errors.slice(0, 8).join(' '));
  }

  const data: BackupData = {
    settings,
    members,
    contributions,
    allocations,
    debts,
    payments,
    credits,
  };

  return {
    data,
    counts: {
      members: members.length,
      contributions: contributions.length,
      allocations: allocations.length,
      debts: debts.length,
      payments: payments.length,
      credits: credits.length,
    },
  };
}
