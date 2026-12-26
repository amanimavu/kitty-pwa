import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonContent, IonHeader, IonTitle, IonToolbar } from '@ionic/angular';

import { KittyStoreService } from '../core/kitty-store.service';
import {
  errorMessage,
  formatDateOnly,
  formatDateTime,
  formatKes,
  formatMinorAsInput,
  parseDateTimeInput,
  parseKesToMinor,
  toDateTimeLocalInput,
} from '../core/utils';

@Component({
  selector: 'app-debts',
  templateUrl: 'debts.page.html',
  styleUrls: ['debts.page.scss'],
  imports: [IonHeader, IonToolbar, IonTitle, IonContent, FormsModule],
})
export class DebtsPage {
  readonly store = inject(KittyStoreService);

  // Disbursement form
  readonly ownerMemberId = signal('');
  readonly principalInput = signal('');
  readonly disbursedAtInput = signal(toDateTimeLocalInput(new Date()));
  readonly dueDateInput = signal('');
  readonly disbursementNote = signal('');
  readonly applyCredit = signal(true);
  readonly disbursementError = signal<string | null>(null);
  readonly disbursementSuccess = signal<string | null>(null);

  readonly principalMinor = computed(() => parseKesToMinor(this.principalInput()));
  readonly ownerCredit = computed(() =>
    this.ownerMemberId() ? Math.max(0, this.store.memberCredits().get(this.ownerMemberId()) ?? 0) : 0,
  );
  readonly creditToApply = computed(() => {
    if (!this.applyCredit() || !this.ownerMemberId()) return 0;
    const principal = this.principalMinor();
    if (!principal) return 0;
    return Math.min(this.ownerCredit(), principal);
  });

  // Payment form
  readonly debtId = signal('');
  readonly paymentAmountInput = signal('');
  readonly payerMemberId = signal('');
  readonly payerName = signal('');
  readonly paidAtInput = signal(toDateTimeLocalInput(new Date()));
  readonly paymentNote = signal('');
  readonly paymentError = signal<string | null>(null);
  readonly paymentSuccess = signal<string | null>(null);

  readonly payableDebts = computed(() => this.store.debtSummaries().filter((summary) => summary.outstandingMinor > 0));
  readonly selectedDebt = computed(
    () => this.store.debtSummaries().find((summary) => summary.debt.id === this.debtId()) ?? null,
  );

  readonly creditRows = computed(() =>
    this.store
      .sortedMembers()
      .map((member) => ({
        member,
        creditMinor: this.store.memberCredits().get(member.id) ?? 0,
      }))
      .filter((row) => row.creditMinor !== 0),
  );

  readonly recentPayments = computed(() => {
    const summaryByDebt = new Map(this.store.debtSummaries().map((summary) => [summary.debt.id, summary]));
    return [...this.store.payments()]
      .sort((a, b) => b.paidAt.localeCompare(a.paidAt))
      .slice(0, 12)
      .map((payment) => ({
        payment,
        ownerName:
          summaryByDebt.get(payment.debtId)?.ownerName ??
          this.store.memberNameMap().get(payment.ownerMemberId) ??
          'Unknown member',
      }));
  });

  readonly formatKes = formatKes;
  readonly formatDateOnly = formatDateOnly;
  readonly formatDateTime = formatDateTime;

  async recordDisbursement(): Promise<void> {
    this.disbursementError.set(null);
    this.disbursementSuccess.set(null);
    const ownerMemberId = this.ownerMemberId();
    const principalMinor = this.principalMinor();
    const disbursedAt = parseDateTimeInput(this.disbursedAtInput());

    if (!ownerMemberId) {
      this.disbursementError.set('Select the member who owns this debt.');
      return;
    }
    if (!principalMinor) {
      this.disbursementError.set('Enter a valid disbursement amount.');
      return;
    }
    if (!disbursedAt) {
      this.disbursementError.set('Enter a valid disbursement date and time.');
      return;
    }

    try {
      await this.store.recordDisbursement({
        ownerMemberId,
        principalMinor,
        disbursedAt,
        dueDate: this.dueDateInput() || undefined,
        note: this.disbursementNote(),
        applyCredit: this.applyCredit(),
      });
      this.principalInput.set('');
      this.dueDateInput.set('');
      this.disbursementNote.set('');
      this.applyCredit.set(true);
      this.disbursedAtInput.set(toDateTimeLocalInput(new Date()));
      this.disbursementSuccess.set('Disbursement recorded.');
    } catch (error) {
      this.disbursementError.set(errorMessage(error, 'Could not record disbursement.'));
    }
  }

  selectDebtForPayment(debtId: string): void {
    this.debtId.set(debtId);
    this.paymentError.set(null);
    this.paymentSuccess.set(null);
    const summary = this.store.debtSummaries().find((item) => item.debt.id === debtId);
    if (summary && summary.outstandingMinor > 0) {
      this.paymentAmountInput.set(formatMinorAsInput(summary.outstandingMinor));
    } else {
      this.paymentAmountInput.set('');
    }
  }

  fillFullAmount(): void {
    const summary = this.selectedDebt();
    if (summary && summary.outstandingMinor > 0) {
      this.paymentAmountInput.set(formatMinorAsInput(summary.outstandingMinor));
    }
  }

  setPayerMember(memberId: string): void {
    this.payerMemberId.set(memberId);
    if (!memberId) return;
    const member = this.store.members().find((item) => item.id === memberId);
    if (member) this.payerName.set(member.name);
  }

  async recordPayment(): Promise<void> {
    this.paymentError.set(null);
    this.paymentSuccess.set(null);
    const debtId = this.debtId();
    const amountMinor = parseKesToMinor(this.paymentAmountInput());
    const paidAt = parseDateTimeInput(this.paidAtInput());
    const payerName = this.payerName().trim();

    if (!debtId) {
      this.paymentError.set('Select a debt to pay.');
      return;
    }
    if (!amountMinor) {
      this.paymentError.set('Enter a valid payment amount.');
      return;
    }
    if (!payerName) {
      this.paymentError.set('Enter the name of the person making the payment.');
      return;
    }
    if (!paidAt) {
      this.paymentError.set('Enter a valid payment date and time.');
      return;
    }

    try {
      await this.store.recordDebtPayment({
        debtId,
        amountMinor,
        paidAt,
        payerMemberId: this.payerMemberId() || undefined,
        payerName,
        note: this.paymentNote(),
      });
      this.paymentAmountInput.set('');
      this.paymentNote.set('');
      this.paidAtInput.set(toDateTimeLocalInput(new Date()));
      this.paymentSuccess.set('Payment recorded.');
      if (this.selectedDebt()?.outstandingMinor === 0) {
        this.debtId.set('');
      }
    } catch (error) {
      this.paymentError.set(errorMessage(error, 'Could not record payment.'));
    }
  }
}
