import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { IonButton, IonButtons, IonContent, IonHeader, IonTitle, IonToolbar } from '@ionic/angular';
import { map } from 'rxjs';

import { clearFlash, showFlash } from '../core/flash';
import { KittyStoreService } from '../core/kitty-store.service';
import { formatDateOnly, formatDateTime, formatKes } from '../core/utils';

@Component({
  selector: 'app-debt-detail',
  templateUrl: 'debt-detail.page.html',
  styleUrls: ['debt-detail.page.scss'],
  imports: [IonHeader, IonToolbar, IonTitle, IonContent, IonButtons, IonButton, RouterLink],
})
export class DebtDetailPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly store = inject(KittyStoreService);

  readonly debtId = toSignal(this.route.paramMap.pipe(map((params) => params.get('debtId') ?? '')), {
    initialValue: '',
  });
  readonly paymentRecorded = toSignal(
    this.route.queryParamMap.pipe(map((params) => params.get('payment') === 'recorded')),
    { initialValue: false },
  );
  readonly notice = signal<string | null>(null);

  readonly selectedDebt = computed(
    () => this.store.debtSummaries().find((summary) => summary.debt.id === this.debtId()) ?? null,
  );
  readonly payments = computed(() =>
    this.store
      .payments()
      .filter((payment) => payment.debtId === this.debtId())
      .sort((a, b) => b.paidAt.localeCompare(a.paidAt)),
  );

  readonly formatKes = formatKes;
  readonly formatDateTime = formatDateTime;
  readonly formatDateOnly = formatDateOnly;

  constructor() {
    effect(() => {
      if (this.paymentRecorded()) {
        showFlash(this.notice, 'Payment recorded.');
      }
    });
  }

  goBack(): void {
    clearFlash(this.notice);
    void this.router.navigateByUrl('/tabs/debts');
  }
}
