import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonButton, IonButtons, IonContent, IonHeader, IonModal, IonTitle, IonToolbar } from '@ionic/angular';

import { clearFlash, showFlash } from '../core/flash';
import { KittyStoreService } from '../core/kitty-store.service';
import type { MonthlyMemberStatus } from '../core/models';
import {
  currentMonthKey,
  errorMessage,
  formatDateTime,
  formatKes,
  formatMonthLabel,
  formatMonthShort,
  parseDateTimeInput,
  parseKesToMinor,
  toDateTimeLocalInput,
} from '../core/utils';

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

@Component({
  selector: 'app-contributions',
  templateUrl: 'contributions.page.html',
  styleUrls: ['contributions.page.scss'],
  imports: [IonHeader, IonToolbar, IonTitle, IonContent, IonModal, IonButtons, IonButton, FormsModule],
})
export class ContributionsPage {
  readonly store = inject(KittyStoreService);

  readonly selectedYear = signal(new Date().getFullYear());
  readonly selectedMonth = signal(currentMonthKey());
  readonly formOpen = signal(false);

  readonly memberId = signal('');
  readonly amountInput = signal('');
  readonly targetMonth = signal('');
  readonly receivedAtInput = signal(toDateTimeLocalInput(new Date()));
  readonly note = signal('');
  readonly error = signal<string | null>(null);
  readonly notice = signal<string | null>(null);

  readonly selectedMonthLabel = computed(() => formatMonthLabel(this.selectedMonth()));
  readonly earliestSelectableMonth = computed(() => this.store.earliestSelectableMonth());
  readonly earliestSelectableYear = computed(() => Number(this.earliestSelectableMonth().slice(0, 4)));
  readonly canGoPreviousYear = computed(() => this.selectedYear() > this.earliestSelectableYear());

  readonly monthTiles = computed(() => {
    const year = this.selectedYear();
    const earliestMonth = this.earliestSelectableMonth();
    const activeMemberIds = new Set(this.store.activeMembers().map((member) => member.id));
    const minimumMinor = this.store.settings().monthlyMinimumMinor;
    const totals = new Map<string, number>();

    for (const allocation of this.store.allocations()) {
      if (!activeMemberIds.has(allocation.memberId)) continue;
      totals.set(allocation.month, (totals.get(allocation.month) ?? 0) + allocation.amountMinor);
    }

    const expectedMinor = minimumMinor * activeMemberIds.size;

    return MONTH_LABELS.map((label, index) => {
      const month = `${year}-${String(index + 1).padStart(2, '0')}`;
      const totalMinor = totals.get(month) ?? 0;
      const disabled = month < earliestMonth;
      const status =
        activeMemberIds.size === 0 || totalMinor === 0 ? 'unpaid' : totalMinor >= expectedMinor ? 'paid' : 'partial';
      return {
        month,
        label,
        status,
        selected: month === this.selectedMonth(),
        disabled,
      };
    });
  });

  readonly statuses = computed(() => this.store.monthlyStatuses(this.selectedMonth()));

  constructor() {
    effect(() => {
      const earliest = this.earliestSelectableMonth();
      const earliestYear = this.earliestSelectableYear();
      if (this.selectedYear() < earliestYear) {
        this.selectedYear.set(earliestYear);
        const candidate = `${earliestYear}-${this.selectedMonth().slice(5)}`;
        this.selectedMonth.set(candidate < earliest ? earliest : candidate);
      } else if (this.selectedMonth() < earliest) {
        this.selectedMonth.set(earliest);
        this.selectedYear.set(earliestYear);
      }
    });
  }

  readonly amountMinor = computed(() => parseKesToMinor(this.amountInput()));
  readonly preview = computed(() => {
    const memberId = this.memberId();
    const amountMinor = this.amountMinor();
    if (!memberId || !amountMinor) return [];
    return this.store.previewContribution(memberId, amountMinor, this.targetMonth() || undefined);
  });

  readonly formatKes = formatKes;
  readonly formatDateTime = formatDateTime;
  readonly formatMonthShort = formatMonthShort;

  shiftYear(delta: number): void {
    if (delta < 0 && !this.canGoPreviousYear()) return;
    const nextYear = this.selectedYear() + delta;
    this.selectedYear.set(nextYear);
    const monthPart = this.selectedMonth().slice(5);
    const candidate = `${nextYear}-${monthPart}`;
    const earliest = this.earliestSelectableMonth();
    this.selectedMonth.set(candidate < earliest ? earliest : candidate);
  }

  selectMonth(month: string): void {
    if (month < this.earliestSelectableMonth()) return;
    this.selectedMonth.set(month);
  }

  statusHint(item: MonthlyMemberStatus): string {
    if (item.status === 'paid') {
      return item.lastContributionAt ? `Paid on ${formatDateTime(item.lastContributionAt)}` : 'Paid';
    }
    if (item.status === 'partial') {
      const base = `${formatKes(item.creditedMinor)} of ${formatKes(item.minimumMinor)} paid`;
      return item.lastContributionAt ? `${base} · ${formatDateTime(item.lastContributionAt)}` : base;
    }
    return `Not paid · Minimum ${formatKes(item.minimumMinor)}`;
  }

  openForm(): void {
    clearFlash(this.error);
    clearFlash(this.notice);
    this.memberId.set('');
    this.amountInput.set('');
    this.targetMonth.set('');
    this.receivedAtInput.set(toDateTimeLocalInput(new Date()));
    this.note.set('');
    this.formOpen.set(true);
  }

  closeForm(): void {
    this.formOpen.set(false);
  }

  onModalDismiss(): void {
    this.formOpen.set(false);
    clearFlash(this.error);
  }

  async recordContribution(): Promise<void> {
    clearFlash(this.error);
    const memberId = this.memberId();
    const amountMinor = this.amountMinor();
    const receivedAt = parseDateTimeInput(this.receivedAtInput());

    if (!memberId) {
      showFlash(this.error, 'Select a member.');
      return;
    }
    if (!amountMinor) {
      showFlash(this.error, 'Enter an amount greater than zero.');
      return;
    }
    if (!receivedAt) {
      showFlash(this.error, 'Enter a valid contribution date and time.');
      return;
    }

    try {
      await this.store.recordContribution({
        memberId,
        amountMinor,
        receivedAt,
        targetMonth: this.targetMonth() || undefined,
        note: this.note(),
      });
      this.amountInput.set('');
      this.targetMonth.set('');
      this.note.set('');
      this.receivedAtInput.set(toDateTimeLocalInput(new Date()));
      this.formOpen.set(false);
      clearFlash(this.error);
      showFlash(this.notice, 'Contribution recorded.');
    } catch (error) {
      showFlash(this.error, errorMessage(error, 'Could not record contribution.'));
    }
  }
}
