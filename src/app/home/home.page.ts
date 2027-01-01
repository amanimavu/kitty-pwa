import { Component, computed, effect, inject, signal } from '@angular/core';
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
  readonly earliestSelectableMonth = computed(() => this.store.earliestSelectableMonth());
  readonly canGoPrevious = computed(() => this.selectedMonth() > this.earliestSelectableMonth());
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

  constructor() {
    effect(() => {
      const earliest = this.earliestSelectableMonth();
      if (this.selectedMonth() < earliest) {
        this.selectedMonth.set(earliest);
      }
    });
  }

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
    if (delta < 0 && !this.canGoPrevious()) return;
    this.selectedMonth.update((month) => addMonths(month, delta));
  }

  statusHint(status: string, creditedMinor: number, minimumMinor: number): string {
    if (status === 'paid') return 'Minimum met';
    if (status === 'partial') return `${formatKes(creditedMinor)} of ${formatKes(minimumMinor)}`;
    return `Minimum ${formatKes(minimumMinor)}`;
  }
}
