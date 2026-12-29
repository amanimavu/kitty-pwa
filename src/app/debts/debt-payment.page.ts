import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { IonButton, IonButtons, IonContent, IonHeader, IonTitle, IonToolbar, type ViewWillEnter } from '@ionic/angular';
import { map } from 'rxjs';

import { clearFlash, showFlash } from '../core/flash';
import { KittyStoreService } from '../core/kitty-store.service';
import {
  errorMessage,
  formatDateTime,
  formatKes,
  formatMinorAsInput,
  parseDateTimeInput,
  parseKesToMinor,
  toDateTimeLocalInput,
} from '../core/utils';

@Component({
  selector: 'app-debt-payment',
  templateUrl: 'debt-payment.page.html',
  styleUrls: ['debt-payment.page.scss'],
  imports: [IonHeader, IonToolbar, IonTitle, IonContent, IonButtons, IonButton, FormsModule, RouterLink],
})
export class DebtPaymentPage implements ViewWillEnter {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly store = inject(KittyStoreService);

  readonly debtId = toSignal(this.route.paramMap.pipe(map((params) => params.get('debtId') ?? '')), {
    initialValue: '',
  });
  readonly cameFromList = toSignal(this.route.queryParamMap.pipe(map((params) => params.get('from') === 'list')), {
    initialValue: false,
  });
  readonly selectedDebt = computed(
    () => this.store.debtSummaries().find((summary) => summary.debt.id === this.debtId()) ?? null,
  );

  readonly paymentAmountInput = signal('');
  readonly payerMemberId = signal('');
  readonly payerName = signal('');
  readonly paidAtInput = signal(toDateTimeLocalInput(new Date()));
  readonly paymentNote = signal('');
  readonly paymentError = signal<string | null>(null);

  private prefilledDebtId = '';

  readonly formatKes = formatKes;
  readonly formatDateTime = formatDateTime;

  constructor() {
    effect(() => {
      const summary = this.selectedDebt();
      if (!summary || this.prefilledDebtId === summary.debt.id) return;
      this.prefilledDebtId = summary.debt.id;
      this.paymentAmountInput.set(summary.outstandingMinor > 0 ? formatMinorAsInput(summary.outstandingMinor) : '');
    });
  }

  ionViewWillEnter(): void {
    this.resetForm();
  }

  private resetForm(): void {
    const summary = this.selectedDebt();
    this.paymentAmountInput.set(
      summary && summary.outstandingMinor > 0 ? formatMinorAsInput(summary.outstandingMinor) : '',
    );
    this.payerMemberId.set('');
    this.payerName.set('');
    this.paidAtInput.set(toDateTimeLocalInput(new Date()));
    this.paymentNote.set('');
    clearFlash(this.paymentError);
  }

  goBack(): void {
    clearFlash(this.paymentError);
    const debtId = this.debtId();
    if (!debtId || this.cameFromList()) {
      void this.router.navigateByUrl('/tabs/debts');
    } else {
      void this.router.navigate(['/tabs/debts', debtId]);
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
    const member = this.store.members().find((item) => item.id === memberId);
    this.payerName.set(member?.name ?? '');
  }

  clearPayerMember(): void {
    this.setPayerMember('');
  }

  async recordPayment(): Promise<void> {
    clearFlash(this.paymentError);
    const debtId = this.debtId();
    const amountMinor = parseKesToMinor(this.paymentAmountInput());
    const paidAt = parseDateTimeInput(this.paidAtInput());
    const payerName = this.payerName().trim();

    if (!debtId) {
      showFlash(this.paymentError, 'Select a debt to pay.');
      return;
    }
    if (!amountMinor) {
      showFlash(this.paymentError, 'Enter a valid payment amount.');
      return;
    }
    if (!payerName) {
      showFlash(this.paymentError, 'Enter the name of the person making the payment.');
      return;
    }
    if (!paidAt) {
      showFlash(this.paymentError, 'Enter a valid payment date and time.');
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
      clearFlash(this.paymentError);
      if (this.cameFromList()) {
        void this.router.navigate(['/tabs/debts'], {
          queryParams: { payment: 'recorded' },
        });
      } else {
        void this.router.navigate(['/tabs/debts', debtId], {
          queryParams: { payment: 'recorded' },
        });
      }
    } catch (error) {
      showFlash(this.paymentError, errorMessage(error, 'Could not record payment.'));
    }
  }
}
