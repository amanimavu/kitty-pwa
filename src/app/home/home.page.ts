import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonContent, IonHeader, IonTitle, IonToolbar } from '@ionic/angular';

import { KittyStoreService } from '../core/kitty-store.service';
import { addMonths, currentMonthKey, formatDateOnly, formatKes, formatMonthLabel } from '../core/utils';

@Component({
  selector: 'app-home',
  templateUrl: 'home.page.html',
  styleUrls: ['home.page.scss'],
  imports: [IonHeader, IonToolbar, IonTitle, IonContent, RouterLink],
})
export class HomePage {
  readonly store = inject(KittyStoreService);

  readonly selectedMonth = signal(currentMonthKey());
  readonly metricIndex = signal(0);
  readonly monthLabel = computed(() => formatMonthLabel(this.selectedMonth()));
  readonly statuses = computed(() => this.store.monthlyStatuses(this.selectedMonth()));
  readonly overdue = this.store.overdueDebts;

  readonly metrics = computed(() => [
    { label: 'Kitty balance', value: formatKes(this.store.balanceMinor()) },
    { label: 'Outstanding debt', value: formatKes(this.store.totalOutstandingMinor()) },
    {
      label: 'Collected this month',
      value: formatKes(this.store.monthlyContributedMinor(this.selectedMonth())),
    },
  ]);

  readonly formatKes = formatKes;
  readonly formatDateOnly = formatDateOnly;

  selectMetric(index: number, carousel: HTMLElement): void {
    const bounded = Math.max(0, Math.min(this.metrics().length - 1, index));
    this.metricIndex.set(bounded);
    carousel.scrollTo({ left: carousel.clientWidth * bounded, behavior: 'smooth' });
  }

  onMetricScroll(event: Event): void {
    const carousel = event.target as HTMLElement;
    if (carousel.clientWidth === 0) return;
    const index = Math.round(carousel.scrollLeft / carousel.clientWidth);
    const bounded = Math.max(0, Math.min(this.metrics().length - 1, index));
    if (bounded !== this.metricIndex()) {
      this.metricIndex.set(bounded);
    }
  }

  shiftMonth(delta: number): void {
    this.selectedMonth.update((month) => addMonths(month, delta));
  }

  goToCurrentMonth(): void {
    this.selectedMonth.set(currentMonthKey());
  }

  statusHint(status: string, creditedMinor: number, minimumMinor: number): string {
    if (status === 'paid') return 'Minimum met';
    if (status === 'partial') return `${formatKes(creditedMinor)} of ${formatKes(minimumMinor)}`;
    return `Minimum ${formatKes(minimumMinor)}`;
  }
}
