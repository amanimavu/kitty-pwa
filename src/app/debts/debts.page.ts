import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { IonButton, IonButtons, IonContent, IonHeader, IonModal, IonTitle, IonToolbar } from '@ionic/angular';
import { map } from 'rxjs';

import { clearFlash, showFlash } from '../core/flash';
import { KittyStoreService } from '../core/kitty-store.service';
import {
  errorMessage,
  formatKes,
  formatShortDate,
  parseDateTimeInput,
  parseKesToMinor,
  toDateTimeLocalInput,
} from '../core/utils';

@Component({
  selector: 'app-debts',
  templateUrl: 'debts.page.html',
  styleUrls: ['debts.page.scss'],
  imports: [IonHeader, IonToolbar, IonTitle, IonContent, IonModal, IonButtons, IonButton, FormsModule],
})
export class DebtsPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly store = inject(KittyStoreService);

  readonly paymentRecorded = toSignal(
    this.route.queryParamMap.pipe(map((params) => params.get('payment') === 'recorded')),
    { initialValue: false },
  );

  readonly formOpen = signal(false);
  readonly ownerMemberId = signal('');
  readonly principalInput = signal('');
  readonly disbursedAtInput = signal(toDateTimeLocalInput(new Date()));
  readonly dueDateInput = signal('');
  readonly disbursementNote = signal('');
  readonly applyCredit = signal(true);
  readonly error = signal<string | null>(null);
  readonly notice = signal<string | null>(null);

  readonly principalMinor = computed(() => parseKesToMinor(this.principalInput()));
  readonly interestPercent = computed(() => this.store.settings().fixedInterestPercent ?? 0);
  readonly fixedInterestMinor = computed(() => {
    const principal = this.principalMinor();
    if (!principal) return 0;
    return Math.round((principal * this.interestPercent()) / 100);
  });
  readonly totalOwedMinor = computed(() => (this.principalMinor() ?? 0) + this.fixedInterestMinor());
  readonly ownerCredit = computed(() =>
    this.ownerMemberId() ? Math.max(0, this.store.memberCredits().get(this.ownerMemberId()) ?? 0) : 0,
  );
  readonly creditToApply = computed(() => {
    if (!this.applyCredit() || !this.ownerMemberId()) return 0;
    return Math.min(this.ownerCredit(), this.totalOwedMinor());
  });

  readonly creditRows = computed(() =>
    this.store
      .sortedMembers()
      .map((member) => ({
        member,
        creditMinor: this.store.memberCredits().get(member.id) ?? 0,
      }))
      .filter((row) => row.creditMinor !== 0),
  );

  readonly formatKes = formatKes;
  readonly formatShortDate = formatShortDate;

  constructor() {
    effect(() => {
      if (this.paymentRecorded()) {
        showFlash(this.notice, 'Payment recorded.');
      }
    });
  }

  openForm(): void {
    clearFlash(this.error);
    clearFlash(this.notice);
    this.ownerMemberId.set('');
    this.principalInput.set('');
    this.disbursedAtInput.set(toDateTimeLocalInput(new Date()));
    this.dueDateInput.set('');
    this.disbursementNote.set('');
    this.applyCredit.set(true);
    this.formOpen.set(true);
  }

  closeForm(): void {
    this.formOpen.set(false);
  }

  onModalDismiss(): void {
    this.formOpen.set(false);
    clearFlash(this.error);
  }

  openDebt(debtId: string): void {
    void this.router.navigate(['/tabs/debts', debtId]);
  }

  onDebtKeydown(event: KeyboardEvent, debtId: string): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.openDebt(debtId);
    }
  }

  openPayment(debtId: string): void {
    void this.router.navigate(['/tabs/debts', debtId, 'pay'], {
      queryParams: { from: 'list' },
    });
  }

  async recordDisbursement(): Promise<void> {
    clearFlash(this.error);
    const ownerMemberId = this.ownerMemberId();
    const principalMinor = this.principalMinor();
    const disbursedAt = parseDateTimeInput(this.disbursedAtInput());

    if (!ownerMemberId) {
      showFlash(this.error, 'Select the member who owns this debt.');
      return;
    }
    if (!principalMinor) {
      showFlash(this.error, 'Enter a valid disbursement amount.');
      return;
    }
    if (!disbursedAt) {
      showFlash(this.error, 'Enter a valid disbursement date and time.');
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
      this.formOpen.set(false);
      showFlash(this.notice, 'Disbursement recorded.');
    } catch (error) {
      showFlash(this.error, errorMessage(error, 'Could not record disbursement.'));
    }
  }
}
